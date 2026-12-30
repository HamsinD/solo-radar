"""Scope changes and client-facing text. Never serialize a project into a document."""

import re
import unicodedata
from decimal import ROUND_CEILING

from .english_amounts import foreign_amount
from .model import clean, mapping, money, number, require, stamp
from .pricing import dec, hours
from .store import check_version

CUSTOMERS = ("未区分", "个人", "企业", "机构", "中介")
TAX = ("税费另议", "含税", "未含税")
INTERNAL = re.compile(
    r"时薪|小时成本|内部|利润|扣费|预留|毛利|净收|保底|底价|底线|备忘|佣金|抽成|获客|成本|费率|"
    r"\b(?:hourly|commission|internal|margin|profits?|costs?|reserve|fees?|buffer|net (?:income|rate|earnings)|"
    r"acquisition|personal notes?|private|target rate|price floor|minimum rate|budget|rework time|sourcing time)\b|"
    r"\[hidden\]|[已]隐藏|"
    r"净额|净利|个人目标|[/／]\s*(?:小时|时|h(?:our)?\b)|预算|微信号|电话|联系人|(?:https?:|www\.)|@|[<>\x60]",
    re.I,
)


def public_text(value, limit=180):
    from .assistant import redact

    value = redact(clean(value, limit, True))
    require(not foreign_amount(value), "对外报价仅支持人民币，请去除外币金额")
    require(
        not INTERNAL.search(value), "对外内容含联系信息、内部数据或链接，请改用简短的交付描述"
    )
    return " ".join(value.split())


def amendment(row, x):
    require(row["stage"] == "won", "仅未结算的成交项目可以增项")
    sale = row["sale"]
    matched = sale["quote"]
    plan = row["quotes"][matched - 1]["plan"] if matched else None
    duration = number(x.get("hours"), 0.01, 10000)
    reserve = number(x.get("reserve", 0), 0, 10000)
    cost = number(x.get("cost"))
    prior_cost = dec(plan["cost"] if plan else 0) + sum(
        dec(e["cost"]) for e in row.get("extras", [])
    )
    require(prior_cost + dec(cost) <= 10_000_000, "变更后的直接成本合计超出结算范围")
    target = plan["target"] if plan else number(x.get("target"), 1, 100000)
    fee = plan["fee"] if plan else number(x.get("fee"), 0, 99.99)
    keep = 1 - dec(fee) / 100
    added = (dec(duration) + dec(reserve)) * dec(target) + dec(cost)

    def ceiling(need):
        return max(0, int((need / keep).to_integral_value(rounding=ROUND_CEILING)))

    minimum = ceiling(added)
    whole = None
    if plan:
        # All confirmed extra work is additive. Preserve the original buffer once.
        previous = (
            hours(plan)
            + dec(plan["reserve"])
            + sum(dec(e["hours"]) + dec(e.get("reserve", 0)) for e in row.get("extras", []))
        )
        whole = ceiling(previous * dec(target) + prior_cost + added - dec(sale["amount"]) * keep)
    price = x.get("amount")
    proposed = price if price is not None else max(minimum, whole or 0)
    number(proposed, 0, 10_000_000)
    total = money(dec(sale["amount"]) + dec(proposed))
    require(total <= 10_000_000, "变更后的约定总额超出范围")
    return dict(
        hours=duration,
        reserve=reserve,
        cost=cost,
        fee=fee,
        target=target,
        minimum=minimum,
        whole=whole,
        amount=proposed,
        total=total,
        risk=proposed < max(minimum, whole or 0),
    )


def change(tx, row, x):
    require(x.get("confirmed") is True, "登记前请先确认买方已同意增项")
    number(x.get("amount"))
    data = amendment(row, x)
    require(not data["risk"] or x.get("acceptRisk") is True, "增项低于测算底线，请明确确认风险")
    sale = row["sale"]
    sale.setdefault("originalAmount", sale["amount"])
    sale["amount"] = data["total"]
    row.setdefault("extras", []).append(
        dict(
            **data,
            scope=public_text(x.get("scope")),
            reason=clean(x.get("reason"), 300, True),
            at=stamp(),
            extraId=row["v"] + 1,
        )
    )
    return tx.save(row, "确认增项")


def offer(tx, x):
    row = tx.one(x.get("id"))
    check_version(row["v"], x.get("v"))
    mode = x.get("mode")
    if mode == "estimate":
        return amendment(row, x)
    require(mode in ("offer", "change"), "请选择报价类型")
    is_change = mode == "change"
    if is_change:
        number(x.get("amount"))
        delta = amendment(row, x)
    title = public_text(x.get("title"), 50)
    lines = []
    options = x.get("options")
    require(isinstance(options, list) and 1 <= len(options) <= 3, "请保留一至三个报价方案")
    require(not is_change or len(options) == 1, "一次核对一个增项")
    for i, o in enumerate(options):
        part = mapping(o)
        price = delta["amount"] if is_change else number(part.get("price"), 0.01)
        lines.append(
            dict(
                name="增项" if is_change else "方案 " + "ABC"[i],
                scope=public_text(x.get("scope") if is_change else part.get("scope")),
                price=price,
            )
        )
    tax = x.get("tax")
    require(tax in TAX, "请选择税费口径")
    return dict(
        title=title,
        date=stamp()[:10],
        options=lines,
        tax=tax,
        term=public_text(x.get("term"), 60),
        acceptance=public_text(x.get("acceptance"), 140),
        revisions=public_text(x.get("revisions"), 60),
        payment=public_text(x.get("payment"), 100),
        total=delta["total"] if is_change else None,
    )


# Only compare explicit durations. Relative dates, ranges, incomplete terms and
# milestones are left for the author to review. Never modify the client copy.
_DAY = r"(?P<n>\d{1,3}|[一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])(?:个)?(?P<unit>工作日|自然日|天)(?:内|后)?"
_DELIVER = r"(?:交付|交稿|完成)"
_SCOPE = re.compile(r"(?<![\d.一二三四五六七八九十至到～~—–-])" + _DAY + _DELIVER)
_TERM = re.compile(r"(?:预计|约|确认后|确认需求后)?" + _DAY + _DELIVER + r"?[。.]?")


def _period(value, *, scope):
    value = unicodedata.normalize("NFKC", value)
    if re.search(r"\bdays?\b", value, re.I):
        if re.search(
            r"\b(?:first|draft|sample|not|no|previous|initial|milestone|stage|estimate|instead)\b|\d\s*(?:-|to|–)\s*\d",
            value,
            re.I,
        ):
            return None
        prefix = r"\b(?:deliver(?:ed|y)?|complete(?:d)?|ready)(?:\s+(?:with)?in)?\s+"
        unit = r"(?P<n>\d{1,3})\s*(?P<work>(?:business|working)\s+|calendar\s+)?days?\b"
        hours = (
            list(re.finditer(prefix + unit, value, re.I))
            if scope
            else [
                re.fullmatch(
                    r"(?:"
                    + prefix
                    + r"|(?:with)?in\s+)?"
                    + unit
                    + r"(?: after confirmation)?\.?",
                    value.strip(),
                    re.I,
                )
            ]
        )
        if len(hours) != 1 or not hours[0] or not int(hours[0]["n"]):
            return None
        return (
            int(hours[0]["n"]),
            (hours[0]["work"] or "").lower().startswith(("business", "working")),
        )
    value = re.sub(r"\s+", "", value).replace("两", "二")
    if scope:
        if re.search(r"不含|不用|无需|不是|非承诺|原定|初稿|样稿|分阶段|首版|改为|改成", value):
            return None
        matches = list(_SCOPE.finditer(value))
        if len(matches) != 1:
            return None
        match = matches[0]
    else:
        match = _TERM.fullmatch(value)
        if not match:
            return None
    digits = match["n"].translate(str.maketrans("一二三四五六七八九", "123456789"))
    tens, sep, ones = digits.partition("十")
    count = int(tens or 1) * 10 + int(ones or 0) if sep else int(digits)
    return (count, match["unit"] == "工作日") if count else None


def reviewed_offer(tx, x):
    """Return a separate internal assessment. The regular offer API stays public-fields-only."""
    require(x.get("mode") in ("offer", "change"), "交期核对只适用于客户稿")
    document = offer(tx, x)
    term = _period(document["term"], scope=False)
    conflicts = []
    if term:
        for option in document["options"]:
            delivery = _period(option["scope"], scope=True)
            if delivery and delivery != term:
                conflicts.append(option["name"])
    return dict(document=document, conflictingOptions=conflicts)
