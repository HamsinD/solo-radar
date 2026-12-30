"""English presentation projections shared by HTTP and the CLI.

Do not walk arbitrary payloads replacing string matches. User data, keys, enums,
evidence, model requests, and stored snapshots are not a translation catalog.
Every view below is a copy: state can be cached and shared by two languages.
"""

import csv
import io
import json
import re

from .model import CAT, ROOT

WORDS = json.loads((ROOT / "en.json").read_text(encoding="utf-8"))
SERVICE_NAMES = {v["name"]: WORDS[v["name"]] for v in CAT.values()}


def label(key):
    return WORDS.get(key, key) if isinstance(key, str) else key


def message(value):
    if not value or not isinstance(value, str) or not re.search(r"[\u3400-\u9fff]", value):
        return value
    if value in WORDS:
        return label(value)
    for pattern, template in (
        (
            r"请填写 (.+?) 至 (.+?) 的数字，最多 (\d+) 位小数",
            "Enter a number from {} to {} with up to {} decimal places.",
        ),
        (r"文本应在 (\d+) 字以内", "Use at most {} characters."),
        (r"每组最多 (\d+) 个词", "Use at most {} terms per group."),
        (
            r"第\s*(\d+)\s*条内容或日期不正确，未导入",
            "Check row {} and its date. No records imported.",
        ),
        (
            r"已关联的 (\d+) 单实际总工时超出预估，核对制作与沟通耗时后再定预留。",
            "Actual hours exceeded estimates across {} linked projects. Check production and communication before choosing a buffer.",
        ),
        (
            r"本期不足 (\d+) 单，先记录回款、实际工时和返工，暂不调整定价。",
            "Fewer than {} payments. Record actual time and rework before changing your prices.",
        ),
        (
            r"本期可比报价不足 (\d+) 单，先关联实际接受的版本，暂不判断估时趋势。",
            "Fewer than {} linked payments. Link the accepted quotes before comparing estimates.",
        ),
        (r"(?:本机找到|模型返回) (\d+) 项(?:可核对证据|候选)", "Suggestions to review · {}"),
        (r"请先暂停或结束「(.+)」的计时", "Pause or stop the timer for “{}” first."),
        (r"请核对(.+)状态", "Check status for {}."),
        (
            r"HTTP (\d+)，请核对授权、访问限制或地址，已停止",
            "HTTP {}. Check permissions or URL. Reading stopped.",
        ),
        (r"HTTP (\d+)，服务未成功响应", "HTTP {}. The service did not respond successfully."),
    ):
        m = re.fullmatch(pattern, value)
        if m:
            return template.format(*(label(s) for s in m.groups()))
    for ending in (
        "，使用本地规则",
        "。已回退本地规则。",
        "。继续使用本地规则。",
        "缺少明确依据",
    ):
        if value.endswith(ending):
            return label(value[: -len(ending)]) + label(ending)
    return value


def _fields(obj, *names):
    return {**obj, **{k: label(obj[k]) for k in names if k in obj}}


def _service(record):
    name = record["name"]
    return dict(record, name=SERVICE_NAMES.get(name, name))


def _question(issue, service, budget):
    if not issue["question"]:
        return ""
    if issue["code"] == "scope":
        if service in CAT:
            return (
                label(CAT[service]["question"]) + " What volume and deadline should I plan for?"
            )
        return (
            "What should I deliver? Could you share the volume, deadline and a reference example?"
        )
    if issue["code"] == "budget" and budget.get("unpriced") in ("currency", "unspecified"):
        return "Which currency applies, and what is the total project budget in CNY?"
    return label(issue["question"])


def inquiry(analysis, issues, brief):
    """Only ask open client questions. Never quote private notes or unverified amounts."""
    if not analysis.get("draft"):
        return "", []
    questions = {i["code"]: i["question"] for i in issues if i["question"]}
    if not questions:
        return (
            "Hi! Thanks for the details. I'll review the scope, timing and acceptance criteria before confirming a plan with you.",
            [],
        )
    service = analysis["service"]
    b = analysis["budget"]
    broad = b["kind"] in ("定额", "区间", "上限", "下限")
    if {"scope", "budget"} <= questions.keys() and "active" not in questions:
        if service == "sheets" and re.search(r"reconcil|对账|核销", brief, re.I):
            if re.search(
                r"weekly|monthly|every (?:week|month)|每[周月日天]", brief, re.I
            ) and not re.search(
                r"template|script|one.off|automation|模板|自动化|脚本|一次性", brief, re.I
            ):
                friday = bool(
                    re.search(r"\bby Friday\b|周五前", brief, re.I)
                    and not re.search(
                        r"\b(?:not|instead|delay|change|cancel|reschedul\w*)\b|取消|推迟|改期",
                        brief,
                        re.I,
                    )
                )
                questions["scope"] = (
                    "For Friday, would" if friday else "Would"
                ) + " you like a one-off reconciliation or a reusable template?"
                if broad:
                    questions["budget"] = "Does the budget cover setup only, or ongoing work too?"
            else:
                questions["scope"] = "Should I flag unmatched transactions or resolve each one?"
            if "rights" in questions:
                questions["rights"] = (
                    "Could you share two redacted samples and explain how to match orders with refunds?"
                    if re.search(r"refund|退款|退货", brief, re.I)
                    else "Could you share a redacted sample and explain which fields to match?"
                )
        elif service == "document" and re.search(r"PDF", brief, re.I):
            questions["scope"] = (
                "Are the PDFs searchable or scanned? Which fields should I extract?"
            )
        elif service == "subtitle" and b["kind"] == "单价":
            questions["scope"] = (
                "How many clips are in the first batch, and how long is each one?"
            )
        elif (
            service == "report"
            and analysis["calc"].get("ceiling")
            and not analysis["calc"]["ceiling"]["robust"]
        ):
            questions["scope"] = (
                "Could we start with one chart from your prepared data and price extra pages separately?"
            )
            questions["budget"] = "What total can you confirm for that scope?"
    order = ("active", "scope", "budget", "rights", "accept")
    items = list(dict.fromkeys(questions[key] for key in order if key in questions))
    return "Hi! " + " ".join(items[:3]), items[3:]


def analysis_view(a, text="", *, manual=False):
    b = a["budget"]
    issues = [
        dict(
            i,
            label=label(i["label"]),
            reason=message(i["reason"]),
            question=_question(i, a["service"], b),
        )
        for i in a.get("issues", [])
    ]
    draft, followups = inquiry(a, issues, text)
    calc = dict(a["calc"])
    for key in ("scenarios", "comparison"):
        if key in calc:
            calc[key] = [_fields(s, "label") for s in calc[key]]
    why = a["why"] if manual else label(a["why"])
    if not manual and why.startswith("本机规则 · "):
        why = (
            "Local rule · "
            + why.removeprefix("本机规则 · ").removesuffix("（仍需复核）")
            + " (verify)"
        )
    return dict(
        a,
        name=label(a["name"]) if a["service"] in CAT or not a["service"] else a["name"],
        reasons=[r if manual and r == a["why"] else label(r) for r in a["reasons"]],
        missing=[label(v) for v in a["missing"]],
        why=why,
        acceptance=label(a["acceptance"])
        if a["service"] in CAT or not a["service"]
        else a["acceptance"],
        parts=[
            [label(k), n, top, why if desc == a["why"] else label(desc)]
            for k, n, top, desc in a["parts"]
        ],
        issues=issues,
        draft=draft,
        followups=followups,
        calc=calc,
    )


def project(row):
    if not row or "analysis" not in row:
        return row
    manual = (
        row["facts"].get("role", "自动") != "自动"
        and row["facts"].get("buyer") == row["analysis"]["why"]
    )
    return dict(row, analysis=analysis_view(row["analysis"], row["text"], manual=manual))


def trends(stats):
    if "services" not in stats:
        return stats
    return dict(
        stats,
        services=[_service(s) for s in stats["services"]],
        advice=message(stats.get("advice")),
    )


def stats_view(stats):
    result = dict(
        stats,
        services=[_service(s) for s in stats["services"]],
        trends=trends(stats["trends"]),
        losses={label(k): v for k, v in stats["losses"].items()},
    )
    # Retain original grouping keys on money-bearing rows and localize titles only.
    if "attribution" in stats:
        groups = dict(stats["attribution"])
        for dim in ("plans", "terms"):
            groups[dim] = [
                dict(r, name=label(r["name"]))
                if r["name"]
                in (
                    "未使用策略",
                    "未使用关键词",
                    "未知（旧记录）",
                    "最新委托",
                    "远程合作",
                    "明确整单预算",
                )
                else r
                for r in groups[dim]
            ]
        result["attribution"] = groups
    return result


def abilities(items):
    return [dict(_service(row), advice=label(row["advice"])) for row in items]


def compact(data):
    """Copy just the translated fields. Rows in the server index are shared."""
    columns = data["columns"]["analysis"]
    name, sid, why = map(columns.index, ("name", "service", "why"))
    records = []
    for row in data["items"]:
        record = list(row)
        a = record[1] = list(row[1])
        if not a[sid] or a[sid] in CAT:
            a[name] = label(a[name])
        a[why] = message(a[why])
        records.append(record)
    return records


def receipt(row):
    """Keep status codes and operator-defined labels stable for filters and replay."""
    from .plugins import REGISTRY
    from .settings import PRESETS

    out = dict(row)
    if "message" in row:
        out["message"] = message(row["message"])
    if row.get("planKey") in PRESETS and "strategy" in row:
        out["strategy"] = label(row["strategy"])
    if row.get("sourceKey") in REGISTRY and "source" in row:
        out["source"] = label(row["source"])
    return out


def channel_report(row):
    from .plugins import REGISTRY

    fields = ("name", "advice") if row["key"] in REGISTRY else ("advice",)
    return dict(
        _fields(row, *fields), latest=receipt(row["latest"]) if row.get("latest") else None
    )


def state(data):
    ai = data["ai"]
    radar = data["radar"]
    from .projects import EN_SAMPLE
    from .settings import PRESETS

    plans = {k: (_fields(p, "name") if k in PRESETS else p) for k, p in radar["plans"].items()}
    examples = {
        "sheets": "Excel|Reconciliation",
        "video": "Video editing|Reels",
        "document": "PDF|OCR",
        "report": "Dashboards|Charts",
        "ai": "Chatbots|AI agents",
        "mini": "Mini programs|Booking",
        "subtitle": "Subtitles|Localization",
        "image": "Background removal|Product photos",
        "training": "Slides|Manuals",
        "tutorial": "Screencasts|Product demos",
    }
    services = {
        k: (
            dict(_fields(s, "name", "tools", "accept", "question"), examples=examples.get(k, ""))
            if k in CAT
            else s
        )
        for k, s in data["services"].items()
    }
    return dict(
        data,
        sample=EN_SAMPLE,
        pulls=[receipt(r) for r in data.get("pulls", [])],
        services=services,
        radar=dict(radar, plans=plans),
        ai=dict(
            ai,
            presets={k: _fields(v, "name") for k, v in ai["presets"].items()},
            tasks={k: label(v) for k, v in ai["tasks"].items()},
        ),
        plugins=[
            _fields(s, "name", "note") if not s.get("custom") else _fields(s, "note")
            for s in data["plugins"]
        ],
        stages={k: label(v) for k, v in data["stages"].items()},
        checks={k: label(v) for k, v in data["checks"].items()},
        stats=stats_view(data["stats"]),
        abilities=abilities(data["abilities"]),
        items=compact(data) if "columns" in data else [project(r) for r in data["items"]],
        **({"focus": project(data["focus"])} if "focus" in data else {}),
    )


def offer(doc):
    options = [
        dict(o, name=o["name"].replace("方案 ", "Option ").replace("增项", "Change order"))
        for o in doc["options"]
    ]
    return dict(doc, options=options, tax=label(doc["tax"]))


def ledger(data):
    if "csv" not in data:
        return dict(
            data,
            items=[
                dict(
                    item,
                    cue=label(item["cue"]),
                    name=label(item["name"])
                    if item["group"] in ("方向", "客户")
                    else item["name"],
                )
                for item in data["items"]
            ],
        )
    rows = csv.reader(io.StringIO(data["csv"].lstrip("\ufeff")))
    out = io.StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow([label(name) for name in next(rows)])
    for row in rows:
        row[2] = row[2].replace("渠道", "Source ")
        row[3] = label(row[3])
        row[4] = label(row[4])
        writer.writerow(row)
    return dict(data, csv="\ufeff" + out.getvalue())


def view(path, data):
    """This is called only for read views and already-committed responses."""
    if isinstance(data, dict) and "error" in data:
        return dict(data, error=message(data["error"]))
    if path == "/api/history":
        return [_fields(event, "action") for event in data]
    if path == "/api/library" and "examples" in data:
        from .packs import EN_EXAMPLES

        return dict(
            data,
            examples=EN_EXAMPLES,
            vocabulary=[term for term in data.get("vocabulary", []) if term.isascii()],
        )
    if path == "/api/templates" and "examples" in data:
        return dict(data, examples={k: label(v) for k, v in data["examples"].items()})
    if path == "/api/templates" and "rows" in data:
        return dict(data, rows=[channel_report(r) for r in data["rows"]])
    if path == "/api/pull":
        return [receipt(r) for r in data]
    if path == "/api/source-test":
        return receipt(data)
    if path == "/api/state":
        return state(data)
    if path == "/api/detail":
        return project(data)
    if path == "/api/search":
        return dict(data, first=project(data["first"]))
    if path == "/api/preview":
        result = analysis_view(data, data.get("intake", {}).get("text", ""))
        if "intake" in result:
            info = result["intake"]
            result["intake"] = dict(info, kinds={label(k): v for k, v in info["kinds"].items()})
        return result
    if path == "/api/offer" and "options" in data:
        return offer(data)
    if path == "/api/offer-review":
        return dict(
            document=offer(data["document"]),
            conflictingOptions=[
                v.replace("方案 ", "Option ").replace("增项", "Change order")
                for v in data["conflictingOptions"]
            ],
        )
    if path == "/api/earnings":
        return ledger(data)
    if path == "/api/trends":
        return trends(data)
    if path in ("/api/ai-test", "/api/ai-config", "/api/settings"):
        return _fields(data, "message")
    return data


def _cli_analysis(a):
    # REST and stored values have stable enum codes. Read-only CLI output adds
    # an English display label next to each code so scripts can use the same keys.
    b = a["budget"]
    return dict(
        a,
        budget=dict(b, kindLabel=label(b["kind"])),
        **{key + "Label": label(a[key]) for key in ("role", "lane", "quoteStatus") if key in a},
    )


def command_view(action, data):
    if action in ("source-test", "pull", "library", "template"):
        return view("/api/" + ("templates" if action == "template" else action), data)
    if action == "analyze":
        return _cli_analysis(view("/api/preview", data))
    if action in ("add", "show", "get"):
        item = project(data)
        return dict(item, analysis=_cli_analysis(item["analysis"]))
    if action in ("list", "ask"):
        return [_cli_analysis(row) for row in data]
    if action == "history":
        return view("/api/history", data)
    if action == "channels":
        return [
            _fields(s, "name", "note") if not s.get("custom") else _fields(s, "note")
            for s in data
        ]
    if action == "profile":
        return dict(
            data,
            services={
                k: _fields(s, "name", "tools", "accept", "question") if k in CAT else s
                for k, s in data["services"].items()
            },
        )
    if action in ("ai-status", "ai-config"):
        return (
            dict(
                data,
                presets={k: _fields(v, "name") for k, v in data["presets"].items()},
                tasks={k: label(v) for k, v in data["tasks"].items()},
            )
            if "presets" in data
            else _fields(data, "message")
        )
    if action == "ai-test":
        return _fields(data, "message")
    if action == "offer":
        return view("/api/offer-review" if "document" in data else "/api/offer", data)
    if action in ("settlements", "earnings"):
        return ledger(data)
    if action == "review":
        return dict(stats_view(data), abilities=abilities(data["abilities"]))
    return data


def review_brief(total, groups):
    """Only anonymized counts and comparisons enter a model preview."""
    evidence, labels = [], []
    for i, group in enumerate(groups, 1):
        key = f"Service {i}"
        labels.append(key + " · " + SERVICE_NAMES.get(group["name"], group["name"]))
        status = "on target" if group["meetsTarget"] else "below target"
        bias = (
            "no time comparison"
            if group["bias"] is None
            else f"time variance {group['bias']:+.1f}%"
        )
        evidence.append(f"{key} · {group['settled']} payments, net rate {status}, {bias}")
    summary = f"{total['settled']} payments"
    if total["settled"]:
        summary += (
            f" · net ¥{total['hourly']:.2f}/h, ¥{total['allHourly']:.2f}/h including sourcing"
        )
        evidence.append(
            "Rate including sourcing "
            + ("on target" if total["allMeetsTarget"] else "below target")
        )
    return (
        dict(
            summary=summary,
            evidence=evidence or ["No payments yet"],
            labels=labels,
            uncertainty="Only recorded payments. Separate time variance from sourcing effort."
            if total["settled"]
            else "Log payments before comparing results.",
        ),
        {"Statistics": evidence},
        "" if total["settled"] else "暂无结算样本",
    )


def preview_values(values):
    return {
        label(k): v.replace("[已隐藏]", "[Hidden]") if isinstance(v, str) else v
        for k, v in values.items()
    }


def candidates(data):
    items = [
        dict(
            item,
            label=label(item["label"]),
            value=", ".join(item["evidence"]),
            uncertainty=label(item["uncertainty"]),
        )
        for item in data["candidates"]
    ]
    return dict(
        _fields(data, "label", "uncertainty"),
        summary=message(data["summary"]),
        candidates=items,
        evidence=[i["label"] for i in items],
    )
