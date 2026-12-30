"""Local preferences, delivery templates and named search plans.

Only ordinary values are persisted. Never load executable plugins or patterns
from a preference, and never rewrite a project when its templates change.
"""

import re
import uuid

from .model import CAT, DEFAULT, clean, mapping, number, require
from .network import SECRET_VALUE, endpoint, host_name


def text(value, size=80, needed=True):
    out = clean(value, size, needed)
    require(
        "[已隐藏]" not in out and not SECRET_VALUE.search(out), "请移除联系方式、令牌或私密信息"
    )
    return out


def words(value, limit=24):
    if isinstance(value, str):
        value = re.split(r"[,，、\n;；]+", value)
    require(isinstance(value, list) and len(value) <= limit + 1, f"每组最多 {limit} 个词")
    terms = list(dict.fromkeys(x for word in value if (x := text(word, 40, False))))
    require(len(terms) <= limit, f"每组最多 {limit} 个词")
    return terms


def service(raw, key):
    data = mapping(raw)
    name = text(data.get("name"), 32)
    terms = words(data.get("words", []))
    require(terms, "请至少填写一个能识别交付物的词")
    pattern = "|".join(
        re.escape(re.sub(r"\s+", "", s)) for s in sorted(terms, key=len, reverse=True)
    )
    return dict(
        id=key,
        custom=True,
        name=name,
        words=terms,
        priority=number(data.get("priority", 0), -50, 50, 0),
        support=words(data.get("support", [])),
        exclusions=words(data.get("exclusions", [])),
        match=pattern,
        niches=pattern,
        tools=text(data.get("tools") or "待核对工具", 180),
        question=text(data.get("question") or "有没有可以参考的交付示例？", 170),
        accept=text(data.get("accept") or "按双方确认的样件与清单逐项核对。", 180),
        production=number(data.get("production", 4), 0.01, 5000),
        rework=number(data.get("rework", 1), 0, 10000),
        cost=number(data.get("cost", 0)),
    )


def strategy(raw, key):
    data = mapping(raw)
    mode = data.get("mode", "any")
    lang = data.get("language", "any")
    hours = data.get("hours", 24)
    low = number(data.get("minimum", 0))
    high = number(data.get("maximum", 0))
    require(not high or high >= low, "预算上界不能低于下界")
    require(mode in ("any", "all") and lang in ("any", "zh", "en"), "请选择可用的匹配方式和语言")
    require(type(hours) == int and 1 <= hours <= 720, "时间范围应为 1 至 720 个整小时")
    require(type(data.get("priced", False)) == bool, "预算选项无效")
    return dict(
        id=key,
        name=text(data.get("name"), 32),
        hours=hours,
        include=words(data.get("include", [])),
        exclude=words(data.get("exclude", [])),
        regions=words(data.get("regions", []), 12),
        mode=mode,
        language=lang,
        minimum=low,
        maximum=high,
        priced=data.get("priced", False),
        query=text(data.get("query", ""), 64, False),
    )


PRESETS = {
    "recent": strategy(dict(name="最新委托"), "recent"),
    "priced": strategy(
        dict(name="明确整单预算", priced=True, exclude=["全职", "求职", "已结单"]), "priced"
    ),
    "remote": strategy(
        dict(
            name="远程合作",
            include=["远程", "线上", "居家", "remote"],
            exclude=["到岗", "驻场"],
            hours=72,
        ),
        "remote",
    ),
}

FIELDS = {
    "items": "items",
    "title": "title",
    "url": "url",
    "published": "published",
    "text": "text",
    "region": "",
    "language": "",
    "budget": "",
}


def channel(raw, key):
    data = mapping(raw)
    url = data.get("url")
    origin = endpoint(url, feed=True)
    post_host = data.get("postHost") or origin.hostname
    require(isinstance(post_host, str), "请核对原帖域名")
    host = host_name(post_host.strip().lower())
    kind = data.get("kind", "feed")
    require(kind in ("feed", "json"), "支持 RSS、Atom 和 JSON")
    fields = {}
    if kind == "json":
        paths = mapping(data.get("fields", {}))
        for k, default in FIELDS.items():
            name = paths.get(k, default)
            require(
                isinstance(name, str)
                and len(name) <= 120
                and not SECRET_VALUE.search(name)
                and (not name or re.fullmatch(r"[\w-]{1,48}(?:\.[\w-]{1,48}){0,7}", name)),
                "字段路径示例为 data.items 或 author.name，最多 8 层",
            )
            require(name or k not in ("title", "url", "published"), "请映射标题、原帖和首发时间")
            fields[k] = name
    return dict(
        key=key,
        name=text(data.get("name") or origin.hostname.removeprefix("www."), 40),
        kind=kind,
        url=url,
        host=origin.hostname,
        postHost=host,
        fields=fields,
        search="{query}" in url,
    )


def read(tx):
    return tx.meta(
        "radar",
        dict(
            v=0,
            channels={},
            disabled=[],
            plans={},
            selected="recent",
            services={},
            paused=[],
            welcome=True,
        ),
    )


def plans(opts):
    return {**PRESETS, **opts["plans"]}


def catalog(opts):
    return {**CAT, **opts["services"]}


def active(opts):
    return {k: v for k, v in catalog(opts).items() if k not in opts["paused"]}


def public(opts):
    return dict(opts, plans=plans(opts), fields=FIELDS)


def change(tx, x, builtins):
    from .store import check_version

    opts = read(tx)
    check_version(opts["v"], x.get("v"))
    op, key = x.get("op"), x.get("key", "")
    require(isinstance(key, str), "项目编号无效")
    raw = x.get("value", {})
    importing = op == "import-channel"
    if importing:
        require(not key and x.get("confirm") is True, "模板只能另存为停用的新渠道")
        require(
            set(mapping(raw)) <= {"name", "url", "kind", "postHost", "fields"},
            "只允许公开渠道字段",
        )
        require(set(mapping(raw.get("fields", {}))) <= set(FIELDS), "不允许额外字段")
        op = "channel"
    if op in ("channel", "service", "plan"):
        target = opts[op + "s"]
        require(
            (not key or key in target) and (key or len(target) < 40),
            "请选择已有配置或先清理不再使用的配置",
        )
        key = key or op + "_" + uuid.uuid4().hex[:12]
        item = dict(channel=channel, service=service, plan=strategy)[op](raw, key)
        names = {
            "channel": {i: s.name for i, s in builtins.items()},
            "service": {i: s["name"] for i, s in CAT.items()},
            "plan": {i: s["name"] for i, s in PRESETS.items()},
        }[op]
        names.update({i: d["name"] for i, d in target.items()})
        require(
            all(
                i == key or item["name"].casefold() != name.casefold()
                for i, name in names.items()
            ),
            "名称已存在，请使用不同的名称",
        )
        target[key] = item
        if importing:
            opts["disabled"].append(key)
        if op == "plan":
            opts["selected"] = key
    elif op in ("switch-channel", "switch-service"):
        ids = {**builtins, **opts["channels"]} if op == "switch-channel" else catalog(opts)
        group = opts["disabled" if op == "switch-channel" else "paused"]
        require(key in ids and type(x.get("enabled")) == bool, "请选择可切换的项目")
        if x["enabled"] and key in group:
            group.remove(key)
        if not x["enabled"] and key not in group:
            group.append(key)
    elif op in ("remove-channel", "remove-service", "remove-plan"):
        target = opts[op.split("-")[1] + "s"]
        require(key in target, "内置项目可停用，不能删除")
        if op == "remove-service":
            referenced = (
                any(
                    r["field"] == "service" and r["value"] == key
                    for r in tx.meta("hints", {}).get("rules", [])
                )
                or key in tx.meta("profile", DEFAULT)["skills"]
                or any(
                    key
                    in (
                        row.get("facts", {}).get("service"),
                        row.get("route", {}).get("service"),
                        row.get("sale", {}).get("service"),
                    )
                    or key in row.get("route", {}).get("matches", {})
                    or any(q["service"] == key for q in row["quotes"])
                    for row in tx.all()
                )
            )
            if (
                referenced
                or tx.con.execute(
                    "select 1 from history where instr(doc,?)>0 limit 1", (key,)
                ).fetchone()
            ):
                require(False, "技能或历史仍引用此方向，请停用以保留原记录")
        del target[key]
        for part in ("disabled", "paused"):
            if key in opts[part]:
                opts[part].remove(key)
        if opts["selected"] == key:
            opts["selected"] = "recent"
    elif op == "select":
        require(key in plans(opts), "未找到该策略")
        opts["selected"] = key
    elif op == "finish":
        opts["welcome"] = False
    else:
        raise ValueError("未知的配置操作")
    opts["v"] += 1
    tx.put("radar", opts)
    return dict(v=opts["v"], id=key)
