"""Opt-in literal hints for future projects. Published evidence never changes."""

import re
import uuid

from . import decision, intent, pricing, settings
from .model import require, stamp
from .packs import signature
from .store import check_version

LIMIT = 200


def entries(tx):
    return tx.meta("hints", dict(v=0, rules=[]))


def body(row):
    return (
        row["text"]
        if row["title"].casefold() in row["text"].casefold()
        else row["title"] + "\n" + row["text"]
    )


def budget_hint(detected, value, text):
    # A user may recognize a unit, never a transferable amount. Drop a false floor.
    if detected["kind"] != "定额" or re.search(
        r"整单|打包|总价|总额|全包|包干|合计|总计|总(?:预算|费用|金额|报酬|成本|酬劳|款项)", text
    ):
        return detected
    if value == "未知":
        return dict(pricing.UNKNOWN, proof=detected["proof"])
    if value == "单价":
        return dict(
            pricing.UNKNOWN,
            kind="单价",
            proof=detected["proof"],
            amount=detected["low"] or detected["high"],
        )
    if value == "上限":
        return dict(detected, kind="上限", low=None)
    return detected


def resolve(row, services, rules):
    text = body(row)
    route = intent.route(text, services)
    hints = {}
    # Longest literal wins per field, then most recently created.
    winners = {}
    for rule in rules:
        field, word, value = rule["field"], rule["word"], rule["value"]
        if not rule["enabled"] or word.casefold() not in text.casefold():
            continue
        if field == "service" and (value not in services or value in route["background"]):
            continue
        if field in ("role", "service", "budget"):
            probe = dict(match=re.escape(word.replace(" ", "")), production=0, rework=0)
            if not intent.route(text, {"probe": probe})["service"]:
                continue
        if field not in winners or len(word) >= len(winners[field]["word"]):
            winners[field] = rule
    for field, r in winners.items():
        word, value = r["word"], r["value"]
        hint = dict(word=word, value=value, key=r["key"])
        if field == "service":
            previous = route["service"]
            original = route["matches"]
            newer = {value: [word], **original}
            if previous and value != previous:
                route["ambiguous"] = True

                def cost(s):
                    return services[s]["production"] + services[s]["rework"]

                if cost(previous) >= cost(value):
                    newer = {**original, value: [word]}
            route["matches"] = newer
            route["service"] = next(iter(newer))
        elif field == "role":
            status, why = decision.classify(text)
            if status == "排除" or (value == "买方" and "并存" in why):
                continue
            hint["asRole"] = "意向" if value == "买方" else value
        elif field == "budget":
            hint["inferred"] = budget_hint(pricing.detect(text), value, text)
            if hint["inferred"]["kind"] != value:
                continue
        hints[field] = hint
    route["spec"] = (
        services.get(route["service"])
        if services.get(route["service"], {}).get("custom")
        else None
    )
    return route, hints


def outcomes(row, services, rules):
    route, hints = resolve(row, services, rules)
    role = hints.get("role", {}).get("asRole") or decision.classify(body(row))[0]
    b = hints.get("budget", {}).get("inferred") or pricing.detect(body(row))
    name = services.get(route["service"], {}).get("name", "方向待核")
    return dict(
        service=name + ("（多方向）" if route.get("ambiguous") else ""),
        role=role,
        budget=b["kind"],
    )


def preview(tx, x):
    state = entries(tx)
    opts = settings.read(tx)
    services = settings.active(opts)
    original = state["rules"]
    if x.get("key"):
        rule = next((r for r in original if r["key"] == x["key"]), None)
        require(rule and not rule["enabled"], "请选一个已停用的规则")
        candidate = dict(rule, enabled=True)
        rules = [candidate if r == rule else r for r in original]
    else:
        source = tx.one(x.get("id"))
        check_version(source["v"], x.get("projectV"))
        field = x.get("field")
        require(field in ("role", "service", "budget"), "请选择纠错字段")
        word = settings.text(x.get("word"), 30)
        require(
            re.fullmatch(r"[a-zA-Z\u4e00-\u9fff ]{2,30}", word)
            and len(word.strip()) >= 2
            and word.casefold() in body(source).casefold(),
            "请从原委托选 2–30 个中英文字，避开姓名、地址或金额",
        )
        from .assistant import redact

        require(
            word.casefold() in redact(source["text"]).casefold()
            or word.casefold() in redact(source["title"]).casefold(),
            "请选择脱敏后仍可见的业务短语",
        )
        require(
            not re.search("路$|街道|小区|单元(?!测试)|门牌|收件人|姓名|联系人|手机号|邮箱", word),
            "请避免用个人地址或联系方式建立规则",
        )
        facts = source["facts"]
        value = facts.get(field)
        if field == "budget":
            value = (value or {}).get("kind")
            require(value in ("单价", "上限", "未知"), "只能复用单价、上限或未知的保守处理")
        require(value and value not in ("自动", "已结束"), "请先保存该项目的人工复核结果")
        require(len(original) < 50, "最多保存 50 条，请先撤销不再需要的规则")
        require(
            not any(
                r["field"] == field and r["word"].casefold() == word.casefold() for r in original
            ),
            "同字段已有该短语，请查看原规则",
        )
        candidate = dict(
            key="",
            word=word,
            field=field,
            value=value,
            source=source["id"],
            sourceV=source["v"],
            enabled=True,
        )
        rules = [*original, candidate]
    require(candidate["field"] != "service" or candidate["value"] in services, "请先启用该方向")
    sample = tx.latest(LIMIT)
    examples = []
    count = changed = 0
    for row in sample:
        if candidate["word"].casefold() not in body(row).casefold():
            continue
        count += 1
        before = outcomes(row, services, original)
        after = outcomes(row, services, rules)
        delta = [
            dict(field=k, before=v, after=after[k], changed=v != after[k])
            for k, v in before.items()
        ]
        changed += int(before != after)
        # All literal hits are auditable. Preserve the plain summaries for the CLI.
        examples.append(
            dict(
                title=row["title"],
                before=" · ".join(before.values()),
                after=" · ".join(after.values()),
                fields=delta,
                changed=before != after,
            )
        )
    data = dict(
        v=state["v"],
        settingsV=opts["v"],
        rule=candidate,
        examples=examples,
        read=len(sample),
        hits=count,
        changed=changed,
        unchanged=count - changed,
    )
    watermark = [(r["id"], r["v"]) for r in sample]
    return dict(data, token=signature([data, watermark]))


def change(tx, x):
    state = entries(tx)
    check_version(state["v"], x.get("v"))
    key = x.get("key", "")
    rule = next((r for r in state["rules"] if r["key"] == key), None)
    if x.get("op") == "enable":
        report = preview(tx, x)
        require(report["token"] == x.get("token"), "规则或回放内容已变化，请重新预览")
        if rule:
            rule["enabled"] = True
        else:
            key = uuid.uuid4().hex[:16]
            state["rules"].append(dict(report["rule"], key=key, created=stamp()))
    elif x.get("op") in ("disable", "revoke"):
        require(rule, "找不到该规则")
        if x["op"] == "disable":
            rule["enabled"] = False
        else:
            state["rules"].remove(rule)
    else:
        raise ValueError("请选择启用、停用或撤销")
    state["v"] += 1
    tx.put("hints", state)
    return dict(v=state["v"], id=key)
