"""Versioned, process-local list projection. Project history remains authoritative."""

import secrets
from datetime import timedelta

from . import attribution, decision, insights, projects, settings
from .model import CAT, DEFAULT, now, require, stamp, timestamp
from .store import check_version

LIMIT = 80
FIELDS = {
    "row": "id v title source created published verifiedAt stage next loss".split(),
    "analysis": "name role service niche lane confirmed score rank reviewable quoteStatus robust skip ready ambiguous stale why".split(),
    "budget": "kind low high strict period unit amount unpriced".split(),
    "calc": "over".split(),
    "conservative": "robust balanceSeconds safe".split(),
    "ceiling": "robust balanceSeconds".split(),
    "realized": "met hourly".split(),
    "sale": "amount".split(),
    "last": "price".split(),
}


def project(row, profile, hist):
    a = decision.evaluate(row, profile, hist, brief=True)
    c = a["calc"]
    # A manually entered buyer rationale belongs only in the full project.
    if row["facts"].get("role", "自动") != "自动":
        a["why"] = "人工复核"
    last = row["quotes"][-1]["plan"] if row["quotes"] else None
    parts = [
        row,
        a,
        a["budget"],
        c,
        c.get("conservative"),
        c.get("ceiling"),
        insights.realized(row),
        row.get("sale"),
        last,
    ]
    cells = [
        None if d is None else [d.get(k) for k in keys]
        for d, keys in zip(parts, FIELDS.values(), strict=True)
    ]
    from .localization import SERVICE_NAMES

    alias = SERVICE_NAMES.get(a["name"], "") if a["service"] in CAT else ""
    search = " ".join(
        (alias, row["text"], row["title"], row["source"], row["note"], a["name"])
    ).lower()
    totals = {
        k: row[k]
        for k in ("id", "stage", "source", "contacted", "replied", "paid", "loss")
        if k in row
    }
    if row.get("sale"):
        totals["sale"] = {k: row["sale"][k] for k in ("service", "quote", "amount")}
    if row.get("extras"):
        totals["extras"] = [{k: e[k] for k in ("hours", "cost")} for e in row["extras"]]
    totals["quotes"] = (
        [{"plan": q["plan"]} for q in row["quotes"]] if row.get("paid") else bool(last)
    )
    totals["analysis"] = {
        k: a[k] for k in ("role", "service", "skip", "lane", "stale", "ready", "niche")
    }
    totals["analysis"]["budget"] = {"low": a["budget"]["low"]}
    return cells, search, totals


def expires(row, at):
    pub = row.get("published")
    anchor = row.get("verifiedAt") or pub or row["created"]
    dates = [timestamp(anchor) + timedelta(days=1)]
    if pub:
        dates.extend([timestamp(pub), timestamp(pub) + timedelta(days=1)])
    return min((d for d in dates if d > at), default=None)


def build(tx):
    # BEGIN read transaction + per-store lock. A transaction that started earlier
    # must never inherit data from a later history marker.
    cache = tx.store.index
    at = now()
    marker = tx.con.execute("SELECT coalesce(max(rowid),0) FROM history").fetchone()[0]
    discoveries = tx.con.execute("SELECT coalesce(max(seq),0) FROM discoveries").fetchone()[0]
    cfg = tx.meta("profile", DEFAULT)
    catalog = settings.catalog(settings.read(tx))
    profile = dict(cfg, _services=catalog)
    extra = tx.meta("ev", 0)
    full = (
        not cache
        or cache["profile"] != profile
        or marker < cache["marker"]
        or (cache["expiry"] and at >= cache["expiry"])
    )
    if (
        not full
        and marker == cache["marker"]
        and cache["extra"] == extra
        and cache["discoveries"] == discoveries
        and cache["day"] == at.date()
    ):
        return cache
    hist = insights.learn(tx.paid())
    full = full or cache["hist"] != hist
    if full:
        rows = tx.all()
        table = {}
        expiry = None
    else:
        # Keep insertion order stable across a batch of inserts and edits.
        ids = tx.con.execute(
            "SELECT id FROM leads WHERE id IN (SELECT id FROM history WHERE rowid>?) ORDER BY rowid DESC",
            (cache["marker"],),
        )
        rows = [tx.one(key) for (key,) in ids]
        previous = cache["table"]
        table = {r["id"]: None for r in rows if r["id"] not in previous}
        table.update(previous)
        expiry = cache["expiry"]
    for row in rows:
        table[row["id"]] = project(row, profile, hist)
        d = expires(row, at)
        if d and (not expiry or d < expiry):
            expiry = d
    totals = [t[2] for t in table.values()]
    stats = insights.stats(totals, tx.meta("extra", {}), catalog, cfg["target"], today=at.date())
    stats["attribution"] = attribution.report(tx, totals)
    abilities = insights.capability_map(totals, cfg, catalog)
    for g in stats["products"] + abilities:
        g["count"] = len(g.pop("ids"))
    state = dict(profile=cfg, calibration=hist, stats=stats, abilities=abilities, extras=extra)
    result = dict(
        marker=marker,
        discoveries=discoveries,
        day=at.date(),
        expiry=expiry,
        profile=profile,
        hist=hist,
        table=table,
        extra=extra,
        revision=secrets.token_hex(12),
        previous="" if full else cache["revision"],
        changed=[r["id"] for r in rows] if not full else [],
        state=state,
    )
    tx.store.index = result
    return result


def snapshot(tx, revision="", focus=""):
    if tx.con.execute("SELECT count(*) FROM leads").fetchone()[0] <= LIMIT:
        return projects.dashboard(tx)
    with tx.store.index_lock:
        c = build(tx)
    table = c["table"]
    same = revision == c["revision"]
    delta = bool(revision and (same or revision == c["previous"]))
    keys = [] if same else c["changed"] if delta else table
    selected = (
        projects.enriched(tx.one(focus), c["profile"], c["hist"]) if focus in table else None
    )
    return dict(
        c["state"],
        revision=c["revision"],
        delta=delta,
        columns=FIELDS,
        items=[table[k][0] for k in keys],
        focus=selected,
        pulls=tx.pulls(),
        today=now().date().isoformat(),
        asOf=stamp(),
        paired=bool(tx.meta("clip")),
    )


def search(tx, x):
    q = x.get("query")
    require(isinstance(q, str) and len(q) <= 9000, "请缩短搜索内容")
    with tx.store.index_lock:
        c = build(tx)
    term = q.strip().lower()
    ids = [key for key, t in c["table"].items() if term in t[1]]
    # A unique match can be opened without a second round trip.
    first = (
        projects.enriched(tx.one(ids[0]), c["profile"], c["hist"])
        if len(ids) == 1 and x.get("revision") == c["revision"]
        else None
    )
    return dict(ids=ids, first=first)


def detail(tx, x):
    row = tx.one(x.get("id"))
    check_version(row["v"], x.get("v"))
    with tx.store.index_lock:
        c = build(tx)
    return projects.enriched(row, c["profile"], c["hist"])
