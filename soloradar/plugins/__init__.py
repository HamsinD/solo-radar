"""Channel registry, windowed filters, atomic deduplication and coverage accounting."""

import csv
import io
import json
import re
import threading
import uuid
from datetime import timedelta

from .. import attribution, settings
from ..model import clean, default_port_urls, link, mapping, now, require, timestamp
from ..projects import add, fingerprints
from ..store import check_version
from . import feeds
from .contract import validate_registry
from .health import revision
from .sources import SOURCES
from .types import problem, transport

# Explicit registration avoids running code from a dropped-in file.
REGISTRY = validate_registry(SOURCES)
LOCK = threading.Lock()


def describe(opts=None):
    if opts is None:
        return [dict(key=s.key, name=s.name, note=s.note, host=s.host) for s in REGISTRY.values()]
    selected = settings.plans(opts)[opts["selected"]]
    sources = [
        *REGISTRY.values(),
        *(feeds.from_config(x, selected) for x in opts["channels"].values()),
    ]
    return [
        dict(
            key=s.key,
            name=s.name,
            note=s.note,
            host=s.host,
            enabled=s.key not in opts["disabled"],
            custom=s.key in opts["channels"],
            revision=revision(opts, s.key),
            search=opts["channels"].get(s.key, {}).get("search", False),
        )
        for s in sources
    ]


def collect(s, cutoff, fetch, plan=None, search=False):
    plan = plan or settings.PRESETS["recent"]
    since = cutoff - timedelta(hours=plan["hours"])
    batch = []
    detail = dict(
        cutoff=cutoff.isoformat(),
        read=0,
        hours=plan["hours"],
        strategy=plan["name"],
        filtered=0,
        filters={},
        remote=bool(search and plan["query"]),
        invalid=0,
        outside=0,
        found=0,
        added=0,
        duplicates=0,
        status="已读当前页",
        message=s.note,
    )
    oldest = None
    try:
        for entry in s.read(fetch):
            detail["read"] += 1
            if detail["read"] > 200:
                detail["read"] = 200
                detail.update(status="部分", message="单次上限 200 条")
                break
            try:
                url = link(entry.get("url"))
                require(re.fullmatch(s.pattern, url), "原帖地址不符")
                posted = timestamp(entry.get("published"))
                title = clean(entry.get("title"), 2400, True)[:160]
                raw = entry.get("text", "")
                require(isinstance(raw, str), "正文格式无效")
                text = clean(raw[:3800])
                # Feed metadata survives in sourceFields for later offline replay.
                # Apply the same privacy checks as user-supplied preferences.
                fields = {
                    "region": settings.text(entry.get("region", ""), 120, False),
                    "language": settings.text(entry.get("language", ""), 80, False),
                }
            except (ValueError, TypeError, AttributeError, KeyError):
                detail["invalid"] += 1
                continue
            oldest = min(oldest, posted) if oldest else posted
            if not since < posted <= cutoff:
                detail["outside"] += 1
                continue
            body = title + ("\n" + text if text else "")
            why = feeds.match(fields, body, plan)
            if why:
                detail["filtered"] += 1
                detail["filters"][why] = detail["filters"].get(why, 0) + 1
                continue
            batch.append(
                dict(
                    text=body,
                    title=title,
                    source=s.name,
                    url=url,
                    published=posted.isoformat(),
                    sourceFields=fields,
                )
            )
        if detail["invalid"] or (oldest and oldest > since):
            detail.update(status="部分", message="存在缺失字段，或当前页未覆盖完整时间窗")
        if detail["invalid"] and detail["invalid"] == detail["read"]:
            detail.update(status="未覆盖", message="没有可核对的时间与原帖")
        if not detail["read"]:
            detail.update(status="当前页为空", message="已读取当前页，没有条目，无法据此判断全站")
    except Exception as exc:
        detail.update(status="部分" if batch else "未覆盖", message=problem(exc))
    detail["found"] = len(batch)
    return detail, batch


def source_for(opts, key, plan):
    if key in REGISTRY:
        return REGISTRY[key], False
    require(key in opts["channels"], "请选择已登记的公开渠道")
    item = opts["channels"][key]
    return feeds.from_config(item, plan), item["search"]


def preview_plan(store, raw):
    """An offline explanation, never an estimate of total addressable demand."""
    plan = settings.strategy(dict(mapping(raw), name="本机预演"), "preview")
    with store.session() as tx:
        rows = tx.latest(200)
    end = now()
    start = end - timedelta(hours=plan["hours"])
    info = dict(
        read=len(rows),
        hours=plan["hours"],
        found=0,
        outside=0,
        invalid=0,
        filters={},
        examples=[],
        sample=True,
    )
    for row in rows:
        if not row.get("published"):
            info["invalid"] += 1
            continue
        if not start < timestamp(row["published"]) <= end:
            info["outside"] += 1
            continue
        body = row["text"]
        if row["title"] not in body:
            body = row["title"] + "\n" + body
        why = feeds.match(row.get("sourceFields", {"legacy": True}), body, plan)
        if why:
            info["filters"][why] = info["filters"].get(why, 0) + 1
            continue
        info["found"] += 1
        if info["found"] <= 3:
            info["examples"].append(row["title"])
    return info


def check_source(store, x, provider=None):
    """Explicit read-only probe. Offline sample tests never create network calls."""
    with store.session() as tx:
        opts = settings.read(tx)
    check_version(opts["v"], x.get("v"))
    plan = settings.plans(opts)[opts["selected"]]
    key = x.get("key", "")
    config = None
    if "value" in x:
        config = settings.channel(x["value"], "test")
        src, search = feeds.from_config(config, plan), config["search"]
    else:
        require(isinstance(key, str), "渠道无效")
        src, search = source_for(opts, key, plan)
        config = opts["channels"].get(key)
    offline = "sample" in x
    if offline:
        raw = x["sample"]
        require(isinstance(raw, str) and 0 < len(raw) <= 150000, "请粘贴 15 万字以内的脱敏响应")
    else:
        require(not store.demo and x.get("consent") is True, "需要主动测试，演示会话不联网")
        if search:
            require(plan["query"], "请先为当前策略填写源端搜索词")
        raw = None

    def probe(path):
        nonlocal raw
        if raw is None:
            raw = (provider or transport)(src.host)(path)
        return raw

    cutoff = now()
    info, batch = collect(src, cutoff, probe, plan, search and not offline)
    suggestions = {}
    if config and config["kind"] == "json" and raw and info["read"] == info["invalid"]:
        # Confirm at least one usable link and date before suggesting a correction.
        # Reuse this response locally. Never make a second network call for hints.
        candidate = feeds.suggest(raw)
        if candidate and candidate != config["fields"]:
            for k in ("text", "region", "language", "budget"):
                if config["fields"][k] and config["fields"][k] != settings.FIELDS[k]:
                    candidate[k] = config["fields"][k]
            trial = feeds.from_config(dict(config, fields=candidate), plan)
            check, _ = collect(trial, cutoff, lambda _: raw, plan)
            if check["read"] > check["invalid"]:
                suggestions = candidate
    return dict(
        info,
        source=src.name,
        sample=offline,
        suggestions=suggestions,
        examples=[{"title": r["title"], "published": r["published"]} for r in batch[:3]],
    )


def _mapped_urls(tx):
    # A manually entered generic URL may be shared by different briefs.
    # Never assign an assist arbitrarily to one of them.
    urls = {}
    for row in tx.all():
        if url := row.get("url"):
            url, _ = default_port_urls(url)
            urls[url] = row["id"] if url not in urls else None
    return urls


def pull(store, keys, dry=False, provider=None, version=None):
    with store.session() as tx:
        opts = settings.read(tx)
    if version is not None:
        check_version(opts["v"], version)
    plan = settings.plans(opts)[opts["selected"]]
    require(
        isinstance(keys, list)
        and 1 <= len(keys) <= 50
        and all(
            isinstance(k, str)
            and k not in opts["disabled"]
            and (k in REGISTRY or k in opts["channels"])
            for k in keys
        ),
        "请选择已启用的公开渠道",
    )
    require(not store.demo or provider, "演示会话不联网")
    require(LOCK.acquire(blocking=False), "已有拉取任务，请稍后再试")
    try:
        end = now()
        batch_id = uuid.uuid4().hex[:16]
        out = []
        for key in dict.fromkeys(keys):
            with store.session() as tx:
                check_version(settings.read(tx)["v"], opts["v"])
            s, search = source_for(opts, key, plan)
            if search and not plan["query"]:
                info, batch = collect(s, end, lambda path: "", plan, False)  # no external fetch
                info.update(status="未覆盖", message="当前策略未填写源端搜索词，未发起请求")
            else:
                info, batch = collect(s, end, (provider or transport)(s.host), plan, search)
            info.update(
                sourceKey=key,
                planKey=plan["id"],
                batch=batch_id,
                sourceRevision=revision(opts, key),
                origin="simulated"
                if provider is not None or store.demo
                else "skipped"
                if search and not plan["query"]
                else "public",
            )
            if not dry:
                with store.session(True) as tx:
                    check_version(settings.read(tx)["v"], opts["v"])
                    # For an explicitly mapped canonical link, changing just
                    # the headline must not create a new project on every run.
                    urls = _mapped_urls(tx) if key in opts["channels"] else None
                    info["ids"] = []
                    for row in batch:
                        if urls is not None and row["url"] in urls:
                            pid, created = urls[row["url"]], False
                            if pid is None:
                                exact = tx.con.execute(
                                    "SELECT id FROM leads WHERE fingerprint IN (?,?)",
                                    fingerprints(row),
                                ).fetchall()
                                if len(exact) != 1:
                                    info["duplicates"] += 1
                                    info["unresolved"] = info.get("unresolved", 0) + 1
                                    continue
                                pid = exact[0][0]
                        else:
                            project, created = add(tx, row, source_fields=row["sourceFields"])
                            pid = project["id"]
                            if urls is not None:
                                urls[row["url"]] = pid
                        if created:
                            info["ids"].append(pid)
                        info["added" if created else "duplicates"] += 1
                        attribution.record(
                            tx,
                            pid,
                            created,
                            s.name,
                            source_key=key,
                            plan=plan,
                            remote=info["remote"],
                            body=row["text"],
                            batch=batch_id,
                        )
                    tx.record(s.name, info)
            out.append(dict(info, source=s.name, dry=dry))
        return out
    finally:
        LOCK.release()


def ingest(tx, content, fmt):
    require(isinstance(content, str) and fmt in ("json", "csv"), "请选择 CSV 或 JSON")
    raw = content.lstrip("\ufeff")
    if fmt == "json":
        rows = json.loads(raw)
    else:
        reader = csv.DictReader(io.StringIO(raw))
        require(reader.fieldnames and "text" in reader.fieldnames, "CSV 缺少 text 列")
        rows = list(reader)
    require(isinstance(rows, list) and 0 < len(rows) <= 200, "每次导入 1 至 200 行")
    ids = []
    for i, row in enumerate(rows, 1):
        try:
            fields = {
                k: v
                for k, v in mapping(row).items()
                if k in ("source", "text", "url", "published", "title") and v
            }
            project, created = add(tx, dict({"source": "文件导入"}, **fields))
            if created:
                ids.append(project["id"])
        except (TypeError, AttributeError, ValueError) as exc:
            raise ValueError(f"第 {i} 条内容或日期不正确，未导入") from exc
    return dict(added=len(ids), duplicates=len(rows) - len(ids), ids=ids)
