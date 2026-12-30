"""Channel report from persisted acquisition receipts and unique first touches only."""

import json
from datetime import timedelta

from .. import decision, pricing
from ..model import digest, money, now, timestamp


def revision(opts, key):
    channel = opts["channels"].get(key)
    # A rename keeps history; changing the feed or parser starts a new reading.
    if not channel:
        return key
    address = {k: channel[k] for k in ("kind", "url", "postHost", "fields")}
    return digest(json.dumps(address, sort_keys=True))[:24]


def suggestion(g):
    if not g["enabled"]:
        return "已停用。核对入口并测试后，按需恢复。"
    if not g["latest"]:
        return "新入口或旧记录缺少来源依据。可先测试一页。"
    if g["latest"]["status"] == "未覆盖":
        return "本次未覆盖。核对原因，遇登录或验证请停止。"
    if g["latest"]["status"] == "当前页为空":
        return "仅本页为空。可核对发布时间及订阅范围。"
    if not g["recent"]:
        return "近 30 天没有确认读取。先核对当前入口。"
    if g["latest"]["status"] == "部分":
        return "仅部分覆盖。检查首发时间、映射和当前页范围。"
    if g["new"] < 3:
        return "新增样本少于 3 项，继续观察。"
    if not g["priced"]:
        return "尚无整单下界。核对计价单位与预算映射。"
    if g["priced"] < 3:
        return "可试算样本少于 3 项，先确认预算。"
    if not g["meets"]:
        return "按下界试算均未达标。先核对范围和工时。"
    return "逐项核实预算、样件和验收条件，再决定是否报价。"


def report(tx, opts):
    from . import describe

    today = now().date()
    start = today - timedelta(days=29)
    start_iso, end_iso = start.isoformat(), today.isoformat()
    groups = {
        s["key"]: dict(
            key=s["key"],
            name=s["name"],
            enabled=s["enabled"],
            latest=None,
            lastRead=None,
            recent=False,
            legacy=0,
            previous=0,
            new=0,
            priced=0,
            meets=0,
            sales=0,
            agreed=0,
            paid=0,
            received=0,
        )
        for s in describe(opts)
    }
    versions = {key: revision(opts, key) for key in groups}
    batches = set()
    ignored = 0
    for at, raw in tx.con.execute("SELECT at,detail FROM pulls ORDER BY id DESC"):
        data = json.loads(raw)
        key = data.get("sourceKey")
        if (
            key not in groups
            or data.get("dry")
            or data.get("sample")
            or data.get("origin") == "simulated"
        ):
            ignored += 1
            continue
        g = groups[key]
        # The source key can identify a channel across a rename, but cannot
        # verify a historical endpoint. Report those receipts separately.
        if data.get("origin") not in ("public", "skipped") or not data.get("sourceRevision"):
            ignored += 1
            g["legacy"] += 1
            continue
        if data["sourceRevision"] != versions[key]:
            ignored += 1
            g["previous"] += 1
            continue
        observed = data["origin"] == "public" and data["status"] in (
            "部分",
            "当前页为空",
            "已读当前页",
        )
        if not g["latest"]:
            g["latest"] = dict(
                at=at,
                status=data["status"],
                message=data.get("message", ""),
                hours=data.get("hours"),
                read=data.get("read") if observed else None,
            )
        if observed:
            if not g["lastRead"]:
                g["lastRead"] = dict(at=at, read=data.get("read"))
            if start <= timestamp(at).date() <= today:
                g["recent"] = True
            if data.get("batch"):
                batches.add((key, data["batch"]))

    # No name fallback. Manual imports and later duplicate hits must never
    # receive a second credit, even after a channel is deleted and recreated.
    if batches:
        profile, history = tx.context()
        rows = tx.con.execute(
            "SELECT d.batch,d.at,d.evidence,l.doc FROM discoveries d "
            "JOIN leads l ON d.project=l.id WHERE d.first_hit=1 AND d.batch<>''"
        )
        for batch, at, raw, doc in rows:
            key = json.loads(raw).get("sourceKey")
            if (key, batch) not in batches:
                continue
            row = json.loads(doc)
            g = groups[key]
            if start <= timestamp(at).date() <= today:
                g["new"] += 1
                a = decision.evaluate(row, profile, history, brief=True)
                if a["budget"]["low"]:
                    g["priced"] += 1
                    g["meets"] += a["calc"]["conservative"]["robust"]
            sale, paid = row.get("sale"), row.get("paid")
            if sale and sale.get("at") and start <= timestamp(sale["at"]).date() <= today:
                g["sales"] += 1
                g["agreed"] += pricing.dec(sale["amount"])
            if paid and start_iso <= (paid.get("on") or "") <= end_iso:
                g["paid"] += 1
                g["received"] += pricing.dec(paid["amount"])

    for g in groups.values():
        g["advice"] = suggestion(g)
        g["budgetShare"] = money(100 * g["priced"] / g["new"]) if g["new"] else None
        g["targetShare"] = money(100 * g["meets"] / g["priced"]) if g["priced"] else None
        for name, count in (("received", "paid"), ("agreed", "sales")):
            if g[count] or g["lastRead"]:
                g[name] = money(g[name])
            else:
                g[name] = g[count] = None
        if not (g["recent"] or g["new"]):
            g["new"] = g["priced"] = g["meets"] = None
    return dict(start=start_iso, end=end_iso, ignored=ignored, rows=list(groups.values()))
