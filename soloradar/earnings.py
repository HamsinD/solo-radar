"""Local-only postmortems and a strictly projected, anonymous accounting ledger."""

import csv
import io
from collections import defaultdict
from decimal import Decimal as D

from . import insights, settings
from .model import CAT, DEFAULT, money, require
from .offers import CUSTOMERS
from .pricing import dec, hours, net


def amount(v):
    return format(dec(money(v)), ".2f")


def spreadsheet(rows):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(
        [
            "序号",
            "回款日期",
            "渠道代号",
            "交付方向",
            "客户类型",
            "约定金额",
            "其中增项",
            "扣费前实收",
            "扣费率(%)",
            "直接成本",
            "制作(h)",
            "返工(h)",
            "沟通(h)",
            "获客(h)",
            "项目工时(h)",
            "净收入",
            "实际净时薪",
            "分位调差",
        ]
    )
    names = {}
    balance = D(0)
    for i, r in enumerate(sorted(rows, key=lambda a: (a["paid"].get("on", ""), a["id"])), 1):
        sale = r["sale"]
        pay = r["paid"]
        customer = pay.get("customer", "未区分")
        # Never pass editable labels, notes or imported free text to a spreadsheet.
        import re

        day = pay.get("on", "")
        service = CAT.get(sale["service"], {}).get("name", "自定义方向")
        channel = names.setdefault(r["source"], "渠道" + str(len(names) + 1))
        t = hours(pay)
        n = net(pay["amount"], pay)
        cents = dec(money(balance + n)) - dec(money(balance))
        balance += n
        writer.writerow(
            [
                i,
                day if re.fullmatch(r"\d{4}-\d\d-\d\d", day) else "",
                channel,
                service,
                customer if customer in CUSTOMERS else "未区分",
                amount(sale["amount"]),
                amount(sum(dec(e["amount"]) for e in r.get("extras", []))),
                *[
                    amount(pay[k])
                    for k in (
                        "amount",
                        "fee",
                        "cost",
                        "production",
                        "rework",
                        "meeting",
                        "acquisition",
                    )
                ],
                amount(t),
                amount(cents),
                amount(n / t),
                amount(cents - dec(money(n))),
            ]
        )
    return dict(csv="\ufeff" + output.getvalue(), count=len(rows), net=money(balance))


def compare(rows, target, extra=0):
    """Actual and planned net use the same linked projects for rate differences."""
    t = n = rework = planned = expected = actual = receipts = D(0)
    count = amended = late = 0
    for r in rows:
        p = r["paid"]
        duration = hours(p)
        income = net(p["amount"], p)
        t += duration
        n += income
        rework += dec(p["rework"])
        offer = insights.pair(r)
        amended += bool(r.get("extras"))
        if not offer:
            continue
        plan = offer["plan"]
        count += 1
        planned += hours(plan)
        expected += net(plan["price"], plan)
        late += duration > hours(plan)
        actual += duration
        receipts += income
    enough = len(rows) >= insights.MIN_PAIRS
    compare_ok = count >= insights.MIN_PAIRS
    rate = n / t if t else None
    all_rate = n / (t + dec(extra)) if t else None
    if not enough:
        cue = "样本不足，仅列实绩"
    elif rework * 5 >= t:
        cue = "返工占比高，先限定修改轮次"
    elif compare_ok and late * 2 > count and actual > planned:
        cue = "多数超时，复核工时与价格"
    elif all_rate < target:
        cue = "检查找单投入" if rate >= target else "复核成本或调高报价"
    elif compare_ok:
        cue = "整体达标，可评估复用模板"
    else:
        cue = "可比报价不足，先补齐关联"
    return dict(
        n=len(rows),
        paired=count,
        amended=amended,
        late=late,
        rework=money(rework),
        share=money(100 * rework / t) if t else None,
        actual=money(rate) if t else None,
        allRate=money(all_rate) if t else None,
        delta=money(receipts / actual - expected / planned) if count else None,
        hoursDelta=money(actual - planned) if count else None,
        gap=money(receipts - expected) if count else None,
        cue=cue,
    )


def report(tx, x):
    rows = tx.paid()
    if x.get("mode") == "csv":
        return spreadsheet(rows)
    require(x.get("mode") == "compare", "请选择结算对照或导出")
    target = dec(tx.meta("profile", DEFAULT)["target"])
    catalog = settings.catalog(settings.read(tx))
    extra = tx.meta("extra", {})
    groups = defaultdict(list)
    for r in rows:
        groups["方向", r["sale"]["service"]].append(r)
        groups["客户", r["paid"].get("customer", "未区分")].append(r)
        groups["渠道", r["source"]].append(r)
        if niche := r.get("facts", {}).get("niche"):
            groups["场景", niche].append(r)
    items = []
    for (group, key), rs in groups.items():
        name = catalog.get(key, {}).get("name", "未知方向") if group == "方向" else key
        items.append(
            dict(
                group=group,
                name=name,
                **compare(rs, target, extra.get(key, 0) if group == "渠道" else 0),
            )
        )
    return dict(
        target=float(target),
        totals=compare(rows, target, sum(dec(e) for e in extra.values())),
        items=sorted(items, key=lambda a: (-a["n"], a["name"])),
    )
