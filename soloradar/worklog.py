"""Project time is actual work, distinct from estimates and cash receipts.

Use the existing project version, replay receipt and immutable snapshots. Timers
retain microseconds until stopped. Entries are seconds, settlements use 0.01 h.
"""

from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal

from .model import CN, clean, money, require
from .pricing import dec, net

KINDS = ("production", "rework", "meeting", "acquisition")
ACTIONS = {
    "add": "记录工时",
    "edit": "修改工时",
    "undo": "撤销工时",
    "start": "开始计时",
    "pause": "暂停计时",
    "resume": "继续计时",
    "stop": "结束计时",
    "cancel": "放弃计时",
}
ACTIVE = "runningProject"
MAX_SECONDS = 10_000 * 3600


def now():
    """Keep the precision that the general project timestamp intentionally omits."""
    return datetime.now(CN)


def _kind(x):
    kind = x.get("workKind")
    require(kind in KINDS, "请选择制作、返工、沟通或获客")
    return kind


def _actual(row):
    totals = dict.fromkeys(KINDS, 0)
    for line in row.get("worklog", ()):
        totals[line["workKind"]] += line["seconds"]
    return totals


def _elapsed(timer, when):
    """Return completed seconds, retained microseconds and any clock rollback."""
    seconds = timer["seconds"]
    micros = timer.get("micros", 0)  # Old timers recorded only whole seconds.
    if not timer["started"]:
        return seconds, micros, False
    delta = when - datetime.fromisoformat(timer["started"])
    if delta.days < 0:
        return seconds, micros, True
    carry, remainder = divmod(micros + delta.microseconds, 1_000_000)
    return seconds + delta.days * 86400 + delta.seconds + carry, remainder, False


def _line(x, today, work_id, via):
    seconds = x.get("seconds")
    require(type(seconds) is int and 0 < seconds <= MAX_SECONDS, "请填写有效工时，最少 1 秒")
    on = x.get("workDate", today.isoformat())
    try:
        d = date.fromisoformat(on)
    except (ValueError, TypeError):
        raise ValueError("请填写有效工作日期") from None
    require(d.isoformat() == on and d <= today, "工作日期应为今天或过去的日期")
    return dict(
        workId=work_id,
        via=via,
        workDate=on,
        workKind=_kind(x),
        seconds=seconds,
        note=clean(x.get("note", ""), 120),
    )


def check_settlement(row):
    require(not row.get("workTimer"), "请先结束或放弃计时，暂停中的计时也尚未入账")


def change(tx, row, x):
    """Called by projects.change after its standard project/version check."""
    require(row["stage"] == "won" and row.get("sale"), "只有已成交且未结算的项目可记录工时")
    action = x.get("action")
    require(isinstance(action, str) and action in ACTIONS, "请选择工时操作")
    when = now()
    today = when.date()
    lines = list(row.get("worklog", ()))
    timer = row.get("workTimer")
    label = ACTIONS[action]
    next_id = row["v"] + 1
    if action == "add":
        lines.append(_line(x, today, next_id, "手记"))
    elif action in ("edit", "undo"):
        key = x.get("workId")
        i = next((n for n, line in enumerate(lines) if line["workId"] == key), None)
        require(type(key) is int and i is not None, "这笔工时已撤销或不存在")
        if action == "undo":
            lines.pop(i)
        else:
            replacement = _line(x, today, key, lines[i]["via"])
            require(replacement != lines[i], "没有修改工时")
            lines[i] = replacement
    elif action in ("start", "resume"):
        if action == "start":
            require(not timer, "已有计时，请先结束或继续")
            timer = dict(workDate=today.isoformat(), workKind=_kind(x), seconds=0)
        else:
            require(timer and not timer["started"], "没有可以继续的暂停计时")
        current = tx.meta(ACTIVE)
        if current:
            title = tx.one(current)["title"]
            raise ValueError(f"请先暂停或结束「{title}」的计时")
        timer["started"] = when.isoformat()
        tx.put(ACTIVE, row["id"])
    else:
        require(timer, "没有进行中的计时")
        if action != "cancel":
            elapsed, micros, skew = _elapsed(timer, when)
            require(not skew, "本机时间已回退，请核对系统时间或放弃后补记")
            if action == "pause":
                require(timer["started"], "计时已暂停")
                timer = dict(timer, started=None, seconds=elapsed, micros=micros)
            else:
                if elapsed:
                    lines.append(_line(dict(timer, seconds=elapsed), today, next_id, "计时"))
                else:
                    label = "结束计时（不足 1 秒，未入账）"
                timer = None
        else:
            timer = None
        if tx.meta(ACTIVE) == row["id"]:
            tx.put(ACTIVE, None)

    row["worklog"] = lines
    require(
        max(_actual(row).values()) <= MAX_SECONDS,
        "该类工时合计超过 10000 小时，请核对记录或放弃本次计时后补记",
    )
    if timer:
        row["workTimer"] = timer
    else:
        row.pop("workTimer", None)
    return tx.save(row, label)


def summary(row, profile):
    """Read-only snapshot. Confirmed extras already contribute to sale.amount."""
    sale = row.get("sale")
    if not sale:
        return None
    sequence = sale.get("quote")
    plan = row["quotes"][sequence - 1]["plan"] if sequence else None
    extras = row.get("extras", ())
    added = int(sum(dec(x["hours"]) for x in extras) * 3600)
    added_cost = sum(dec(x["cost"]) for x in extras)
    target = plan["target"] if plan else profile["target"]
    planned = {k: int(dec(plan[k]) * 3600) for k in KINDS} if plan else None
    actual = _actual(row)
    # Never use the expected duration as a substitute for missing time.
    settlement = {
        k: float((Decimal(v) / 3600).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
        for k, v in actual.items()
    }
    timer = row.get("workTimer")
    when = now()
    elapsed, micros, skew = _elapsed(timer, when) if timer else (0, 0, False)
    total = sum(actual.values()) + elapsed
    cost = money(dec(plan["cost"]) + added_cost) if plan else None
    expected = net(sale["amount"], dict(fee=plan["fee"], cost=cost)) if plan else None

    def rate(seconds):
        if expected is None or not seconds or skew:
            return None
        exact = expected * 3600 / seconds
        return dict(hourly=money(exact), meets=exact >= dec(target))

    return dict(
        actual=actual,
        seconds=total,
        elapsed=elapsed,
        clockSkew=skew,
        # The browser parses asOf to whole seconds. Align its next tick to the
        # elapsed duration, not to the next wall-clock second.
        asOf=when.isoformat(timespec="seconds"),
        tickOffsetMicros=micros - when.microsecond if timer and timer["started"] else 0,
        planned=planned,
        plannedSeconds=sum(planned.values()) + added if planned else None,
        extraSeconds=added,
        extraCost=money(added_cost),
        target=target,
        cost=cost,
        fee=plan["fee"] if plan else None,
        net=money(expected) if expected is not None else None,
        # Exact integer for live tick updates, including sub-cent fee arithmetic.
        netMicros=str(int(expected * 1_000_000)) if expected is not None else None,
        current=rate(total),
        plusOne=rate(total + 3600),
        settlement=settlement,
    )
