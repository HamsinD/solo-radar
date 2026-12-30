"""Actuals are recomputed from the latest version of every project."""

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal as D
from statistics import median

from . import settings
from .model import CAT, DEFAULT, money, now, require
from .pricing import dec, hours, net

MIN_PAIRS = 3


def pair(item):
    sale = item.get("sale")
    if not sale or not item.get("paid") or not sale["quote"]:
        return None
    quote = item["quotes"][sale["quote"] - 1]
    if not item.get("extras"):
        return quote
    # Build a comparison-only baseline. Never overwrite the original accepted offer.
    p = quote["plan"]
    more = item["extras"]
    return dict(
        quote,
        plan=dict(
            p,
            price=sale["amount"],
            production=float(dec(p["production"]) + sum(dec(e["hours"]) for e in more)),
            cost=money(dec(p["cost"]) + sum(dec(e["cost"]) for e in more)),
        ),
    )


def learn(items):
    groups = defaultdict(list)
    for row in items:
        q = pair(row)
        if q and not row.get("extras"):
            groups[q["service"]].append((row["paid"], q["plan"]))
    result = {}
    for sid, rows in groups.items():
        # Compare to the original template, not the previous correction.
        # Manually edited production times have their own scale, so use
        # the ratio vs. the raw duration that was actually accepted.
        ratios = [dec(a["production"]) / dec(b["origin"]) for a, b in rows]
        intended = sum(hours(b) for a, b in rows)
        actual = sum(hours(a) for a, b in rows)
        mid = median(ratios)
        result[sid] = dict(
            n=len(rows),
            estimated=float(intended),
            actual=float(actual),
            bias=money(100 * (actual / intended - 1)),
            median=money(mid),
            factor=float(round(min(D(2), max(D("0.7"), mid)), 4))
            if len(rows) >= MIN_PAIRS
            else None,
        )
    return result


def realized(item):
    """Return the accepted estimate and actuals separately. Never use unaccepted drafts."""
    paid = item.get("paid")
    if not paid:
        return None
    t = hours(paid)
    n = net(paid["amount"], paid)
    q = pair(item)
    origin = q["plan"] if q else None
    goal = dec(origin["target"]) if origin else None
    return dict(
        net=money(n),
        hourly=money(n / t),
        hours=float(t),
        expected=float(hours(origin)) if origin else None,
        expected_hourly=money(net(origin["price"], origin) / hours(origin)) if origin else None,
        met=n >= goal * t if origin else None,
        target=float(goal) if origin else None,
    )


def capability_map(items, profile, services=CAT):
    result = []
    for sid, spec in services.items():
        rows = [r for r in items if r["analysis"]["service"] == sid and not r["analysis"]["skip"]]
        live = [
            r
            for r in rows
            if r["stage"] == "open"
            and r["analysis"]["role"] in ("意向", "买方")
            and not r["analysis"]["stale"]
        ]
        budgets = [r["analysis"]["budget"]["low"] for r in live if r["analysis"]["budget"]["low"]]
        paid = [r["paid"] for r in rows if r.get("paid")]
        # An undated receipt contributes to lifetime results only. Without a
        # timestamp the same-day order is unknown, so show one stable example.
        dated = [r for r in rows if (r.get("paid") or {}).get("on")]
        latest = max(dated, key=lambda r: (r["paid"]["on"], r["id"]), default=None)
        sample = None
        if latest:
            on = latest["paid"]["on"]
            sample = dict(
                id=latest["id"],
                on=on,
                hours=float(hours(latest["paid"])),
                sameDay=sum(r["paid"]["on"] == on for r in dated),
            )
        rate = (
            sum(net(p["amount"], p) for p in paid) / sum(hours(p) for p in paid) if paid else None
        )
        ask = sum(r["analysis"]["lane"] == "优先询问" for r in live)
        skill = profile["skills"].get(sid)
        if not rows and not skill:
            continue
        if not skill:
            advice = "评估是否匹配个人技能" if live else "核对服务归类"
        elif skill["status"] != "已实测":
            advice = "先验证样件"
        elif rate is not None and rate < dec(profile["target"]):
            advice = "复核返工与定价"
        elif ask:
            advice = "核实在手需求"
        elif any(r["analysis"]["ready"] for r in live):
            advice = "准备报价"
        elif live:
            advice = "减范围或调整预算"
        else:
            advice = "补充候选项目"
        result.append(
            dict(
                service=sid,
                name=spec["name"],
                verified=bool(skill and skill["status"] == "已实测"),
                active=len(live),
                priced=len(budgets),
                median=money(median(budgets)) if budgets else None,
                ask=ask,
                settled=len(paid),
                latestPaid=sample,
                hourly=money(rate) if rate is not None else None,
                advice=advice,
                ids=[r["id"] for r in rows],
            )
        )
    return sorted(result, key=lambda v: (-v["ask"], -v["active"], -v["settled"]))


WINDOWS = (7, 30, 90)
RECEIPTS_PER_PAGE = 6


def interval(day, start, end, period):
    if period == "day":
        return day, day
    first = day - timedelta(days=day.weekday())
    return max(start, first), min(end, first + timedelta(days=6))


def sale_service(row):
    return (row.get("sale") or {}).get("service", row.get("analysis", {}).get("service"))


def rolling(payments, catalog, target, today, *, days=30, period="day"):
    """Date paid, inclusive Beijing civil days. Undated lifetime extras stay separate."""
    require(type(days) is int and days in WINDOWS, "请选择近 7、30 或 90 天")
    require(period in ("day", "week"), "请选择日或周")
    start = today - timedelta(days=days - 1)
    earlier = (start - timedelta(days=days)).isoformat()
    start_day, end_day = start.isoformat(), today.isoformat()

    def bucket(name=""):
        return dict(
            name=name,
            settled=0,
            gross=D(0),
            net=D(0),
            hours=D(0),
            rework=D(0),
            acquisition=D(0),
            quotesCompared=0,
            underestimated=0,
            expected=D(0),
            actual=D(0),
        )

    current, previous = bucket(), bucket()
    daily, sources, services = {}, {}, {}
    for row in payments:
        pay = row["paid"]
        day = pay.get("on") or ""
        if not earlier <= day <= end_day:
            continue
        if day < start_day:
            groups = [previous]
        else:
            source = row["source"]
            sid = sale_service(row)
            if sid not in services:
                services[sid] = dict(
                    bucket(catalog.get(sid, {}).get("name", "未识别方向")), service=sid
                )
            if source not in sources:
                sources[source] = bucket(source)
            if period == "week":
                day = interval(date.fromisoformat(day), start, today, period)[0].isoformat()
            if day not in daily:
                daily[day] = bucket(day)
            groups = [current, sources[source], services[sid], daily[day]]
        duration = hours(pay)
        income = net(pay["amount"], pay)
        quote = pair(row)
        estimate = hours(quote["plan"]) if quote else None
        for g in groups:
            g["settled"] += 1
            g["gross"] += dec(pay["amount"])
            g["net"] += income
            g["hours"] += duration
            g["rework"] += dec(pay["rework"])
            g["acquisition"] += dec(pay["acquisition"])
            if quote:
                g["quotesCompared"] += 1
                g["underestimated"] += int(duration > estimate)
                g["expected"] += estimate
                g["actual"] += duration

    def summarize(g):
        t = g["hours"]
        return dict(
            {k: money(v) if isinstance(v, D) else v for k, v in g.items()},
            hourly=money(g["net"] / t) if t else None,
            met=g["net"] >= dec(target) * t if t else None,
            hourlyGap=money(g["net"] / t - dec(target)) if t else None,
            targetGap=money(g["net"] - dec(target) * t) if t else None,
            reworkShare=money(100 * g["rework"] / t) if t else None,
            bias=money(100 * (g["actual"] / g["expected"] - 1)) if g["expected"] else None,
        )

    def groups_for(rows):
        return [summarize(g) for g in sorted(rows.values(), key=lambda g: (-g["net"], g["name"]))]

    can_compare = min(current["settled"], previous["settled"]) >= MIN_PAIRS
    return dict(
        span=days,
        period=period,
        target=target,
        start=start_day,
        end=end_day,
        previousStart=earlier,
        previousEnd=(start - timedelta(days=1)).isoformat(),
        current=summarize(current),
        previous=summarize(previous),
        hourlyChange=money(
            current["net"] / current["hours"] - previous["net"] / previous["hours"]
        )
        if can_compare
        else None,
        days=[
            dict(
                on=day,
                until=interval(date.fromisoformat(day), start, today, period)[1].isoformat(),
                index=(date.fromisoformat(day) - start).days,
                gross=money(g["gross"]),
                hourly=money(g["net"] / g["hours"]) if g["hours"] else None,
                met=g["net"] >= dec(target) * g["hours"] if g["hours"] else None,
                settled=g["settled"],
                net=money(g["net"]),
                hours=money(g["hours"]),
                rework=money(g["rework"]),
            )
            for day, g in sorted(daily.items())
        ],
        channels=groups_for(sources),
        services=groups_for(services),
        minSample=MIN_PAIRS,
        advice=guidance(current, target),
    )


def window(tx, x):
    """Read-only, local projection. Send individual receipts only on explicit drill-in."""
    cfg = tx.meta("profile", DEFAULT)
    target = cfg["target"]
    paid = [row for row in tx.paid() if row.get("paid")]
    day = x.get("on")
    if "dimension" in x:
        from .attribution import payments_for

        require(
            day is None and not {"days", "period", "service"}.intersection(x),
            "累计归因不能混入期间筛选",
        )
        rows = payments_for(tx, paid, x.get("dimension"), x.get("ref"))
    else:
        span, period = x.get("days", 30), x.get("period", "day")
        require(type(span) is int and span in WINDOWS, "请选择近 7、30 或 90 天")
        require(period in ("day", "week"), "请选择日或周")
        today = now().date()
        start = today - timedelta(days=span - 1)
        if "service" in x:
            sid = x["service"]
            require(
                "on" not in x
                and isinstance(sid, str)
                and sid in settings.catalog(settings.read(tx)),
                "请选择有效交付方向，不能与单日筛选混用",
            )
            begin, end = start.isoformat(), today.isoformat()
            rows = [
                r
                for r in paid
                if begin <= (r["paid"].get("on") or "") <= end
                and sale_service(r) == sid
                and pair(r)
            ]
        elif day is None:
            catalog = settings.catalog(settings.read(tx))
            return rolling(paid, catalog, target, today, days=span, period=period)
        else:
            require(
                isinstance(day, str)
                and len(day) == 10
                and start.isoformat() <= day <= today.isoformat(),
                "日期已超出所选时段，请刷新",
            )
            first, last = interval(date.fromisoformat(day), start, today, period)
            require(day == first.isoformat(), "请选择图中的起始日期")
            until = last.isoformat()
            rows = [r for r in paid if day <= (r["paid"].get("on") or "") <= until]
    offset = x.get("offset", 0)
    require(type(offset) is int and 0 <= offset <= 10**9, "明细页码无效")
    rows.sort(key=lambda r: (r["paid"].get("on", ""), r["id"]), reverse=True)
    page = []
    for row in rows[offset : offset + RECEIPTS_PER_PAGE]:
        payment = row["paid"]
        duration = hours(payment)
        amount = net(payment["amount"], payment)
        page.append(
            dict(
                id=row["id"],
                title=row["title"],
                source=row["source"],
                on=payment.get("on", ""),
                gross=payment["amount"],
                net=money(amount),
                hours=money(duration),
                hourly=money(amount / duration) if duration else None,
                met=amount >= dec(target) * duration if duration else None,
                **({"expected": float(hours(pair(row)["plan"]))} if "service" in x else {}),
            )
        )
    return dict(
        items=page, offset=offset, total=len(rows), pageSize=RECEIPTS_PER_PAGE, target=target
    )


def guidance(g, target):
    if g["settled"] < MIN_PAIRS:
        return f"本期不足 {MIN_PAIRS} 单，先记录回款、实际工时和返工，暂不调整定价。"
    if g["net"] < 0:
        return "本期净收入为负，先核对工具成本、平台扣费与实收差额。"
    if g["rework"] * 5 >= g["hours"]:
        return "返工占总工时至少 20%，下次报价前先约定样稿、修改轮次与超出范围的费用。"
    if g["quotesCompared"] >= MIN_PAIRS and g["actual"] > g["expected"]:
        return (
            f"已关联的 {g['quotesCompared']} 单实际总工时超出预估，核对制作与沟通耗时后再定预留。"
        )
    if g["net"] < dec(target) * g["hours"]:
        return "项目内净时薪低于当前目标。按交付方向核对成本和范围，再试算下次报价。"
    if g["quotesCompared"] < MIN_PAIRS:
        return f"本期可比报价不足 {MIN_PAIRS} 单，先关联实际接受的版本，暂不判断估时趋势。"
    return "项目内净时薪达到当前目标。再用下方累计口径检查额外找单耗时。"


def stats(items, extras, catalog=CAT, target=200, *, today=None):
    def group(name):
        return dict(
            name=name,
            count=0,
            valid=0,
            contacted=0,
            replies=0,
            quoted=0,
            won=0,
            accepted=0,
            direct=0,
            settled=0,
            lost=0,
            gross=D(0),
            net=D(0),
            hours=D(0),
            extra=D(0),
            quotesCompared=0,
            expected=D(0),
            actual=D(0),
        )

    payments = []
    total = group("全部")
    sources = {}
    services = {}
    repeated = defaultdict(list)
    losses = defaultdict(int)
    for row in items:
        a = row["analysis"]
        sid = row.get("sale", {}).get("service", a["service"])
        name = catalog.get(sid, {}).get("name", "未识别方向")
        channel = row["source"]
        payment = row.get("paid")
        if payment:
            payments.append(row)
        q = pair(row)
        if row["stage"] == "lost":
            losses[row["loss"]] += 1
        if a["niche"] and sid and not a["skip"] and a["role"] in ("买方", "意向"):
            repeated[(sid, a["niche"].casefold())].append(row)
        if channel not in sources:
            sources[channel] = group(channel)
        if sid not in services:
            services[sid] = group(name)
        for g in (total, sources[channel], services[sid]):
            g["count"] += 1
            g["valid"] += int(a["role"] == "买方")
            g["contacted"] += bool(row.get("contacted"))
            g["replies"] += bool(row.get("replied"))
            g["quoted"] += bool(row["quotes"])
            if row.get("sale"):
                g["won"] += 1
                g["direct"] += not row["sale"]["quote"]
                g["accepted"] += bool(row["sale"]["quote"])
            g["lost"] += row["stage"] == "lost"
            if payment:
                g["settled"] += 1
                g["gross"] += dec(payment["amount"])
                g["net"] += net(payment["amount"], payment)
                g["hours"] += hours(payment)
                if q:
                    g["quotesCompared"] += 1
                    g["expected"] += hours(q["plan"])
                    g["actual"] += hours(payment)
    for source, h in extras.items():
        sources.setdefault(source, group(source))["extra"] = dec(h)
        total["extra"] += dec(h)

    def finish(g):
        # Compare before rounding. A displayed 200.00 may still be below target.
        g["meetsTarget"] = g["net"] >= dec(target) * g["hours"] if g["hours"] else None
        g["allMeetsTarget"] = (
            g["net"] >= dec(target) * (g["hours"] + g["extra"]) if g["hours"] else None
        )
        g["hourlyDifference"] = (
            money(abs(g["net"] / g["hours"] - g["net"] / (g["hours"] + g["extra"])))
            if g["hours"]
            else None
        )
        g["hourly"] = money(g["net"] / g["hours"]) if g["hours"] else None
        g["allHourly"] = money(g["net"] / (g["hours"] + g["extra"])) if g["hours"] else None
        g["bias"] = money(100 * (g["actual"] / g["expected"] - 1)) if g["expected"] else None
        return {k: money(v) if isinstance(v, D) else v for k, v in g.items()}

    products = []
    for (sid, niche), rows in repeated.items():
        if len(rows) < 2:
            continue
        prices = [r["analysis"]["budget"]["low"] for r in rows if r["analysis"]["budget"]["low"]]
        products.append(
            dict(
                service=sid,
                niche=niche,
                n=len(rows),
                confirmed=sum(r["analysis"]["role"] == "买方" for r in rows),
                prices=len(prices),
                median=money(median(prices)) if prices else None,
                ids=[x["id"] for x in rows],
            )
        )
    return dict(
        trends=rolling(payments, catalog, target, today or now().date()),
        total=finish(total),
        channels=list(map(finish, sources.values())),
        services=list(map(finish, services.values())),
        losses=losses,
        products=sorted(products, key=lambda g: -g["n"]),
    )
