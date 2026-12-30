"""Local, append-only discovery evidence and first-touch accounting.

An assist can explain how a project resurfaced, never claim money a second
time. Legacy projects are never backfilled from a later duplicate.
"""

import json
from collections import Counter, defaultdict
from decimal import ROUND_FLOOR
from decimal import Decimal as D

from .model import DEFAULT, digest, money, require, stamp
from .pricing import dec, hours, net
from .store import dump

PAGE = 20
UNKNOWN = "未知（旧记录）"


def record(
    tx, pid, created, channel, *, source_key="", plan=None, remote=False, body="", batch=""
):
    """Write in the same transaction as ingestion. Never persist the matched text here."""
    folded = body.casefold()
    hits = {}
    if plan:
        for word in plan["include"]:
            if word.casefold() in folded:
                hits.setdefault(word.casefold(), word)
    evidence = dict(
        sourceKey=source_key,
        strategy=plan["name"] if plan else "",
        planKey=plan["id"] if plan else "",
        version=digest(json.dumps(plan, sort_keys=True))[:12] if plan else "",
        words=list(hits.values()),
        query=plan["query"] if remote and plan else "",
    )
    tx.con.execute(
        "INSERT INTO discoveries(project,first_hit,at,batch,channel,evidence) VALUES (?,?,?,?,?,?)",
        (pid, created, stamp(), batch, channel, dump(evidence)),
    )


def trace(tx, x):
    """Return the pinned first discovery plus pages of assists, newest first."""
    row = tx.one(x.get("id"))
    offset = x.get("offset", 0)
    require(type(offset) is int and 0 <= offset <= 10**9, "命中记录页码无效")
    key = (row["id"],)
    cols = "SELECT at,batch,channel,evidence FROM discoveries WHERE project=? AND first_hit="

    def event(data):
        at, batch, channel, raw = data
        return dict(at=at, batch=batch, channel=channel, **json.loads(raw))

    first = tx.con.execute(cols + "1", key).fetchone()
    total = tx.con.execute(
        "SELECT count(*) FROM discoveries WHERE project=? AND first_hit=0", key
    ).fetchone()[0]
    rows = tx.con.execute(cols + "0 ORDER BY seq DESC LIMIT ? OFFSET ?", (*key, PAGE, offset))
    return dict(
        source=row["source"],
        created=row["created"],
        first=event(first) if first else None,
        assists=[event(r) for r in rows],
        offset=offset,
        total=total,
        pageSize=PAGE,
    )


def group(name, version=""):
    return dict(
        name=name,
        version=version,
        count=0,
        hits=0,
        assists=0,
        won=0,
        agreed=D(0),
        settled=0,
        gross=D(0),
        net=D(0),
        hours=D(0),
        extra=D(0),
    )


def add(g, sale, paid, income, duration):
    g["count"] += 1
    if sale:
        g["won"] += 1
        g["agreed"] += dec(sale["amount"])
    if paid:
        g["settled"] += 1
        g["gross"] += dec(paid["amount"])
        g["net"] += income
        g["hours"] += duration


def reconcile(groups, field):
    # Sub-cent fees and fractional shares must sum to the rounded ledger
    # even for losses. Largest remainder, with a stable tie break.
    scaled = [g[field] * 100 for g in groups]
    floor = [x.to_integral_value(rounding=ROUND_FLOOR) for x in scaled]
    remainder = int(sum(scaled).quantize(D(1), rounding="ROUND_HALF_UP") - sum(floor))
    order = sorted(
        range(len(groups)),
        key=lambda i: (floor[i] - scaled[i], groups[i]["name"], groups[i]["version"]),
    )
    for i in order[:remainder]:
        floor[i] += 1
    for g, value in zip(groups, floor, strict=True):
        g[field] = value / 100


def term_hits(evidence):
    hits = {word.casefold(): word for word in evidence["words"]}
    if evidence["query"]:
        hits.setdefault(evidence["query"].casefold(), evidence["query"])
    return hits or {None: "未使用关键词"}


def reference(dimension, key):
    # Opaque, stable across page/sort changes; identical display names are not identifiers.
    return digest(dump([dimension, key]))[:24]


def payments_for(tx, payments, dimension, ref):
    """Use the same first hit as the totals. Assists never receive a second credit."""
    require(
        dimension in ("channels", "plans", "terms") and isinstance(ref, str) and len(ref) == 24,
        "请选择归因组",
    )
    keys = {}
    if dimension != "channels":
        ids = {r["id"] for r in payments}
        for pid, raw in tx.con.execute(
            "SELECT project,evidence FROM discoveries WHERE first_hit=1"
        ):
            if pid in ids:
                hit = json.loads(raw)
                keys[pid] = (
                    (hit["planKey"], hit["version"])
                    if dimension == "plans"
                    else next(iter(term_hits(hit)))
                )
    selected = []
    for row in payments:
        if dimension == "channels":
            key = row["source"]
        else:
            key = keys.get(row["id"], None if dimension == "plans" else ())
        if reference(dimension, key) == ref:
            selected.append(row)
    return selected


def finish(buckets, dimension, target):
    groups = list(buckets.values())
    if not groups:
        return []
    for key, g in buckets.items():
        g["ref"] = reference(dimension, key)
        # Rates use the exact share. The reconciled hundredths below are additive only.
        g["extraSeconds"] = float(g["extra"] * 3600)
        total = g["hours"] + g["extra"]
        g["hourly"] = money(g["net"] / g["hours"]) if g["hours"] else None
        g["met"] = g["net"] >= target * g["hours"] if g["hours"] else None
        g["allMet"] = g["net"] >= target * total if g["hours"] else None
        g["allGap"] = money(g["net"] / total - target) if g["hours"] else None
        g["allHourly"] = money(g["net"] / total) if g["hours"] else None
    for field in ("net", "extra"):
        reconcile(groups, field)
    groups.sort(key=lambda g: (-g["net"], -g["count"], -g["hits"], g["name"]))
    return [{k: float(v) if isinstance(v, D) else v for k, v in g.items()} for g in groups]


def report(tx, items):
    """Three parallel views of one ledger. A known source can have unknown strategy."""
    channels, plans, terms, first = {}, {}, {}, {}
    extras = tx.meta("extra", {})
    shares = defaultdict(Counter)
    events = 0
    unknown = 0

    def bucket(table, key, label, version=""):
        if key not in table:
            table[key] = group(label, version)
        return table[key]

    # Compact repeated assists before crossing the SQLite/Python boundary.
    rows = tx.con.execute(
        """SELECT project,channel,evidence,1 FROM discoveries WHERE first_hit=1
           UNION ALL
           SELECT NULL,channel,evidence,count(*) FROM discoveries WHERE first_hit=0
           GROUP BY channel,evidence"""
    )
    for pid, channel, raw, n in rows:
        events += n
        evidence = json.loads(raw)
        version = evidence["version"]
        label = evidence["strategy"] or "未使用策略"
        plan_id = (evidence["planKey"], version)
        channel_group = bucket(channels, channel, channel)
        plan_group = bucket(plans, plan_id, label, version)
        hits = term_hits(evidence)
        primary = next(iter(hits))
        for g in (channel_group, plan_group):
            g["hits"] += n
            if not pid:
                g["assists"] += n
        for key, word in hits.items():
            g = bucket(terms, key, word)
            g["hits"] += n
            if not pid or key != primary:
                g["assists"] += n
        if pid:
            first[pid] = plan_id, primary

    for row in items:
        source = row["source"]
        channel_group = bucket(channels, source, source)
        if row["id"] in first:
            plan_id, primary = first[row["id"]]
        else:
            # A sentinel distinct from a real user-defined label and from manual entry.
            unknown += 1
            plan_id, primary = None, ()
            bucket(plans, plan_id, UNKNOWN)
            bucket(terms, primary, UNKNOWN)
        sale, paid = row.get("sale"), row.get("paid")
        income = net(paid["amount"], paid) if paid else None
        duration = hours(paid) if paid else None
        for g in (channel_group, plans[plan_id], terms[primary]):
            add(g, sale, paid, income, duration)
        if source in extras:
            shares[source][plan_id, primary] += 1

    # The user registers undated search time by channel. Split that ledger
    # over all distinct first projects, including unpaid and unknown ones.
    for source, amount in extras.items():
        extra = dec(amount)
        g = bucket(channels, source, source)
        g["extra"] = extra
        if not g["count"]:
            bucket(plans, None, UNKNOWN)["extra"] += extra
            bucket(terms, (), UNKNOWN)["extra"] += extra
            continue
        for (plan_id, primary), count in shares[source].items():
            fraction = extra * count / g["count"]
            plans[plan_id]["extra"] += fraction
            terms[primary]["extra"] += fraction
    target = dec(tx.meta("profile", DEFAULT)["target"])
    return dict(
        events=events,
        unknown=unknown,
        channels=finish(channels, "channels", target),
        plans=finish(plans, "plans", target),
        terms=finish(terms, "terms", target),
    )
