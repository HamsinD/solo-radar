"""Single project aggregate used by web, CLI, feeds and the extension."""

import re
import uuid
from datetime import date
from urllib.parse import urlsplit

from . import attribution, insights, intake, offers, pricing, settings, worklog
from . import decision as rule
from .model import (
    DEFAULT,
    clean,
    default_port_urls,
    digest,
    legacy_clean,
    link,
    mapping,
    now,
    number,
    previous_clean,
    require,
    stamp,
    untrusted_date,
)
from .store import check_version

SITES = {
    "v2ex.com": "V2EX",
    "eleduck.com": "电鸭",
    "zbj.com": "猪八戒",
    "xiaohongshu.com": "小红书",
    "github.com": "GitHub",
}
STAGES = dict(
    open="未联系",
    contacted="已联系",
    replied="已回复",
    quoted="已报价",
    won="已成交",
    settled="已结算",
    lost="未成交",
)
LOSSES = [
    "价格不合",
    "交付超范围",
    "买方未回复",
    "已有其他人承接",
    "需求暂停",
    "主动放弃",
    "原因未知",
]
ALLOWED = {
    "contacted": {"open"},
    "replied": {"open", "contacted", "quoted"},
    "quoted": {"open", "contacted", "replied", "quoted"},
    "won": {"open", "contacted", "replied", "quoted"},
    "settled": {"won", "settled"},
    "lost": {"open", "contacted", "replied", "quoted"},
}


def site(url):
    host = urlsplit(url).hostname or ""
    return next((v for k, v in SITES.items() if host == k or host.endswith("." + k)), None)


def new(x):
    text = clean(mapping(x).get("text"), 8000, True)
    title = clean(x.get("title", ""), 180)
    if not title.replace(intake.MASK, "").strip():
        title = intake.headline(text)
    url = link(x.get("url", ""))
    source = site(url) or clean(x.get("source", "手动录入"), 45, True)
    return dict(
        id=uuid.uuid4().hex[:16],
        text=text,
        title=title,
        url=url,
        source=source,
        created=stamp(),
        v=0,
        published=untrusted_date(x.get("published", "")),
        stage="open",
        facts=rule.evidence({}),
        quotes=[],
        note="",
        next="",
        plan=None,
    )


def identity(row):
    url = row["url"]
    # Use an exact canonical project link, never a fuzzy title match.
    if (
        url
        and site(url)
        and re.search(r"/(?:t|posts|xq|explore|discovery/item|issues)/[\w-]+(?:\.html)?$", url)
    ):
        key = url
    elif url:
        key = url + "\n" + row["title"] + "\n" + row["text"]
    else:
        key = row["source"] + "\n" + row["text"]
    return digest(key)


EN_SAMPLE = "I need someone to reconcile 15 Excel sheets for my stores each week. Project budget CNY 1,500. Delivery within three days."
SAMPLE = "想找人做门店 Excel 对账，每周合并 15 份表格，整单预算 1500 元，三天内交付。"


def sample_like(row):
    return row["text"].strip() in (SAMPLE, EN_SAMPLE) or row["source"] == "示例"


def quote_basis(facts):
    """One comparison for invalidation, duplicate versions and acceptance.

    Normalize v0.1's absent review keys without modifying a historical snapshot.
    Only the user's organizational tag is deliberately outside this comparison.
    """
    fields = {k: v for k, v in facts.items() if k != "niche"}
    fields["verdicts"] = rule.verdicts(fields.get("verdicts", {}))
    return fields


def prepared(tx, x):
    row = new(x)
    opts = settings.read(tx)
    services = settings.active(opts)
    from . import corrections

    row["route"], hints = corrections.resolve(row, services, corrections.entries(tx)["rules"])
    if hints:
        row["personal"] = hints
    return row


def apply_facts(tx, row, raw):
    opts = settings.read(tx)
    services = settings.active(opts)
    previous = row["facts"].get("service")
    current = previous or rule.evaluate(row, *tx.context())["service"]
    if current:
        services[current] = settings.catalog(opts)[current]
    facts = rule.evidence(raw, services)
    key = facts["service"]
    if previous != key:
        row.pop("manualSpec", None)
        if key in opts["services"] and key != row.get("route", {}).get("service"):
            row["manualSpec"] = services[key]
    return facts


def fingerprints(row):
    # Match old explicit default ports with the same project identity rule.
    # Ordinary links still require matching title and text.
    key = identity(row)
    _, explicit = default_port_urls(row["url"])
    legacy = identity(dict(row, url=explicit)) if explicit != row["url"] else key
    # Both localized defaults represent the same manual intake source.
    if not row["url"] and row["source"] in ("手动录入", "Manual entry"):
        legacy = identity(
            dict(row, source="手动录入" if row["source"] == "Manual entry" else "Manual entry")
        )
    return key, legacy


def add(tx, x, *, source_fields=None):
    row = prepared(tx, x)
    if source_fields is not None:
        row["sourceFields"] = source_fields
        # An explicitly selected aggregator can link to another known site.
        # Keep the actual acquisition channel consistent with its time ledger.
        row["source"] = clean(x["source"], 45, True)
    require(
        not x.get("sample") and row["text"] not in (SAMPLE, EN_SAMPLE),
        "内置示例仅用于预览，请填写自己的委托",
    )
    # The same paste may have used a 45-character headline and narrower
    # masking in 0.6. Match that exact former fingerprint without rewriting
    # the project, or storing either the previous title or private text.
    old_text = legacy_clean(x["text"], 8000)
    old_title = legacy_clean(x.get("title", ""), 180) or old_text.splitlines()[0][:45]
    old_source = row["source"]
    if source_fields is not None or not site(row["url"]):
        old_source = legacy_clean(x.get("source", "手动录入"), 45)
    # English redaction and sentence-aware titles changed in 0.9. Query the
    # earlier identity as well, never regenerate or alter an existing title.
    prior = ()
    if any(
        re.search("[a-zA-Z]", v)
        for v in (x["text"], x.get("title", ""), x.get("source", ""))
        if isinstance(v, str)
    ):
        previous_text = previous_clean(x["text"], 8000)
        previous_title = previous_clean(x.get("title", ""), 180) or intake.previous_headline(
            previous_text
        )
        previous_source = (
            previous_clean(x.get("source", "手动录入"), 45)
            if source_fields is not None or not site(row["url"])
            else row["source"]
        )
        prior = fingerprints(
            dict(row, text=previous_text, title=previous_title, source=previous_source)
        )
    keys = dict.fromkeys(
        (
            *fingerprints(row),
            *prior,
            *fingerprints(dict(row, text=old_text, title=old_title, source=old_source)),
        )
    )
    key = next(iter(keys))
    if len(keys) > 1:
        markers = ",".join("?" for _ in keys)
        found = tx.con.execute(
            f"SELECT fingerprint FROM leads WHERE fingerprint IN ({markers}) ORDER BY rowid LIMIT 1",
            tuple(keys),
        ).fetchone()
        if found:
            key = found[0]
    project, created = tx.add(row, key)
    if source_fields is None:
        attribution.record(tx, project["id"], created, row["source"])
    return project, created


def enriched(row, p, hist):
    return dict(
        row,
        analysis=rule.evaluate(row, p, hist),
        realized=insights.realized(row),
        workSummary=worklog.summary(row, p),
        possibleSample=sample_like(row),
    )


def dashboard(tx):
    items = tx.all()
    profile = tx.meta("profile", DEFAULT)
    hist = insights.learn(items)
    catalog = settings.catalog(settings.read(tx))
    full_profile = dict(profile, _services=catalog)
    items = [enriched(r, full_profile, hist) for r in items]
    stats = insights.stats(items, tx.meta("extra", {}), catalog, profile["target"])
    stats["attribution"] = attribution.report(tx, items)
    return dict(
        items=items,
        profile=profile,
        calibration=hist,
        stats=stats,
        abilities=insights.capability_map(items, profile, catalog),
        extras=tx.meta("ev", 0),
        pulls=tx.pulls(),
        today=now().date().isoformat(),
        asOf=stamp(),
        paired=bool(tx.meta("clip")),
    )


def preview(tx, x):
    p, hist = tx.context()
    row = tx.one(x["id"]) if x.get("id") else prepared(tx, x)
    if x.get("id") and "v" in x:
        check_version(row["v"], x["v"])
    if "facts" in x:
        row["facts"] = apply_facts(tx, row, x["facts"])
    return rule.evaluate(row, p, hist, pricing.plan(x["plan"]) if "plan" in x else None)


def valid_date(s, past=False):
    require(isinstance(s, str) and re.fullmatch(r"\d{4}-\d\d-\d\d", s), "请填写日期")
    try:
        d = date.fromisoformat(s)
    except ValueError:
        raise ValueError("日期无效") from None
    require(not past or d <= now().date(), "收款日期不能是未来")
    return s


def freeze_plan(row, x, p, hist):
    a = rule.evaluate(row, p, hist)
    before = a["plan"]
    plan = pricing.plan(x)
    for key in ("origin", "factor", "n"):
        plan[key] = before.get(key, 0)
    if plan["production"] != before["production"]:
        plan.update(origin=plan["production"], factor=1, n=0)
    return plan


def change(tx, x):
    row = tx.one(x.get("id"))
    check_version(row["v"], x.get("v"))
    actual = row["stage"]
    op = x.get("op")
    if op == "amend":
        return offers.change(tx, row, x)
    if op == "work":
        return worklog.change(tx, row, x)
    if op == "memo":
        row["note"] = clean(x.get("note", ""), 800)
        row["next"] = valid_date(x["next"]) if x.get("next") else ""
        return tx.save(row, "跟进备忘")
    p, hist = tx.context()
    if op in ("facts", "plan"):
        require(actual not in ("won", "settled", "lost"), "已结束，不能改写成交前证据")
        if op == "facts":
            facts = apply_facts(tx, row, x.get("facts"))
            if quote_basis(row["facts"]) != quote_basis(facts):
                row["plan"] = None
            row["facts"] = facts
            require(isinstance(x.get("confirmActive", False), bool), "请确认需求是否仍有效")
            if x.get("confirmActive"):
                reason = clean(x.get("confirmReason", ""), 300, True)
                require(
                    rule.usable(reason)
                    and not re.search(r"失效|已结束|已关闭|已结单|不再需要", reason),
                    "请记录本次核实需求仍有效的依据",
                )
                require(facts["role"] not in ("已结束", "排除"), "已结束的需求不能标记仍有效")
                row.update(verifiedAt=stamp(), verifiedWhy=reason)
        else:
            row["plan"] = freeze_plan(row, x.get("plan"), p, hist)
        return tx.save(row, "补充复核" if op == "facts" else "保存试算")
    require(
        isinstance(op, str) and op in ALLOWED and actual in ALLOWED[op],
        "当前阶段不能这样变更",
    )
    reason = clean(x.get("reason", ""), 450, op in ("won", "settled"))
    a = rule.evaluate(row, p, hist)
    require(not a["skip"] or op in ("lost", "settled"), "已排除或结束，请先复核")
    at = stamp()
    if op == "quoted":
        require(
            row["plan"] and row["plan"]["price"] and a["service"],
            "请先保存有金额的报价和服务方向",
        )
        require(
            a["ready"] or reason.replace("[已隐藏]", "").strip(),
            "未达到正式报价条件，补登实际已发报价请说明原因",
        )
        require(
            not row["quotes"]
            or row["quotes"][-1]["plan"] != row["plan"]
            or quote_basis(row["quotes"][-1]["facts"]) != quote_basis(row["facts"]),
            "相同版本已登记",
        )
        row["quotes"].append(
            dict(
                at=at,
                plan=row["plan"],
                service=a["service"],
                facts=row["facts"],
                reason=reason,
                ready=a["ready"],
            )
        )
    elif op == "won":
        i = x.get("quote", 0)
        require(
            type(i) == int and 0 <= i <= len(row["quotes"]),
            "选择实际接受的已发报价版本",
        )
        amt = number(x.get("amount"), 0.01)
        direct = clean(x.get("direct", ""), 300, not i)
        if i:
            ref = row["quotes"][i - 1]
            require(ref["service"] == a["service"], "报价方向与当前不一致，请核对范围")
            require(
                ref["plan"]["price"] == amt,
                "成交金额不同，请登记最终报价或按未关联成交说明原因",
            )
            require(
                quote_basis(ref["facts"]) == quote_basis(row["facts"]),
                "范围变更，请登记新报价或说明未关联原因",
            )
        row["sale"] = dict(
            quote=i,
            amount=amt,
            service=a["service"],
            reason=reason,
            direct=direct,
            at=at,
        )
    elif op == "settled":
        worklog.check_settlement(row)
        paid = pricing.validate_time(x)
        amt = number(x.get("amount"), 0.01)
        delta = clean(x.get("difference", ""), 300, amt != row["sale"]["amount"])
        paid.update(
            amount=amt,
            on=valid_date(x.get("on"), True),
            reason=reason,
            difference=delta,
            at=at,
        )
        client = x.get("customer", row.get("paid", {}).get("customer", "未区分"))
        require(client in offers.CUSTOMERS, "请选择客户类别")
        if client != "未区分":
            paid["customer"] = client
        row["paid"] = paid
    elif op == "lost":
        require(x.get("loss") in LOSSES, "请选择未成交原因")
        row["loss"] = x["loss"]
    if op in ("contacted", "replied", "quoted", "won"):
        row.setdefault("contacted", at)
    if op == "replied":
        require(reason.replace("[已隐藏]", "").strip(), "请填写脱敏回复摘要")
        row["replied"] = at
        row["reply"] = reason
    if op == "replied" and actual == "quoted":
        op = "quoted"
    row["stage"] = op
    if op in ("lost", "settled"):
        row["next"] = ""
    return tx.save(row, STAGES[x["op"]])
