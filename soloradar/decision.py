"""Evidence, opportunity ranking, project-specific qualification and negotiation."""

import re
from datetime import timedelta
from decimal import Decimal as D

from . import english, intent, pricing
from .model import CAT, clean, mapping, money, now, require, timestamp

CHECKS = {
    "buyer": "买方身份及委托依据",
    "scope": "数量、范围与交期",
    "accept": "验收方式和修改上限",
    "rights": "样本及使用授权",
    "pilot": "本单试做结果",
    "cost": "工具费用与工时依据",
}
ROLES = ("自动", "买方", "待核", "排除", "已结束")
INTENT = r"请问有|有会做|能接的|需要找|求购|求帮忙|谁会|找人|有会|帮做|求\s*(?:Excel|PDF|对账|报表|自动化|教程|录屏|字幕|代做|剪辑|开发|小程序|脚本|整理)|求(?:助|做|购|推荐|人|个|一|[^\s，。]{0,12}开发)|需要|想(?:找|要|请|做)|有没有人|希望|寻(?:找|求)|找(?:个|人|一|会|[^\s，。]{1,10}(?:开发|剪辑|制作))|帮(?:我|忙)|付费|有偿|预算|外包|招募|请人|委托|求剪辑|求[^\s，。]{1,10}(?:师|教程|字幕)|招聘兼职"


def classify(text):
    return intent.classify(text, INTENT)


def matches(text, services=CAT):
    return intent.route(text, services)["matches"]


# Free text provides context, never the positive decision itself. Old documents
# without an explicit verdict need review before a new offer can be recommended.
REVIEWS = {
    "rights": ("待核", "已授权", "未授权"),
    "pilot": ("待核", "通过", "不通过"),
    "accept": ("待核", "已约定", "不接受"),
}
NEGATIVE = {
    "rights": r"未(?:经|获|获得|取得|拿到|提供|给出)?(?:使用)?(?:授权|许可|同意)|尚无授权|无(?:权|授权)|没有(?:取得|获得)?授权|拒绝授权|不(?:可|能|得|允许|同意|予|提供|支持)(?:使用|授权)|禁止使用",
    "pilot": r"失败|不通过|未(?:能)?通过|不支持|(?:无法|不能|未能)(?:交付|跑通|完成|实现)|没(?:有)?通过|不合格|未达标",
    "accept": r"不接受|不同意|拒绝验收|无法验收|无限(?:次)?修改",
}


def verdicts(raw):
    data = mapping(raw)
    require(set(data) <= set(REVIEWS), "核实项不存在")
    result = {}
    for field, choices in REVIEWS.items():
        value = data.get(field, choices[0])
        require(value in choices, f"请核对{CHECKS[field]}状态")
        result[field] = value
    return result


def evidence_state(facts):
    """Classify each item once for eligibility, explanation and the buyer draft."""
    states = verdicts(facts.get("verdicts", {}))
    result = {}
    for key in CHECKS:
        value = facts.get(key, "")
        status = "ok" if usable(value) else "pending"
        if key in REVIEWS:
            pending, _, rejected = REVIEWS[key]
            if (
                states[key] == rejected
                or english.NEGATIVE[key].search(value)
                or re.search(NEGATIVE[key], re.sub(r"\s+", "", value))
            ):
                status = "blocked"
            elif states[key] == pending:
                status = "pending"
        result[key] = status
    return result


def usable(value):
    return (
        bool(value.replace("[已隐藏]", "").replace("[Hidden]", "").strip())
        and not english.UNCERTAIN.search(value)
        and not re.search(
            r"待确认|未确认|待核|未知|不明|待定|未核|无法确定|未实测|未验证|未试做|^无$|待补|不清楚|^[-?？.]+$|尚未|暂未|还未|未约定|未明确|未商定|未达成|未确定|待约定|待协商|待实测|待验证|待授权|待试做|没(?:有)?(?:约定|确定|明确|确认|试做)|不确定|暂无|^待议$",
            re.sub(r"\s+", "", value),
        )
    )


def evidence(raw, services=CAT):
    x = mapping(raw)
    role = x.get("role", "自动")
    require(role in ROLES, "请核对需求状态")
    sid = x.get("service", "")
    require(isinstance(sid, str) and (not sid or sid in services), "服务不存在")
    facts = {k: clean(x.get(k, ""), 400) for k in CHECKS}
    if role == "买方":
        require(usable(facts["buyer"]), "请记录买方委托依据")
    return dict(
        facts,
        role=role,
        verdicts=verdicts(x.get("verdicts", {})),
        service=sid,
        niche=clean(x.get("niche", ""), 60),
        budget=pricing.budget(x["budget"]) if x.get("budget") is not None else None,
    )


def base_plan(sid, profile, history, spec=None):
    spec = spec or CAT.get(sid, dict(production=4, rework=1, cost=0))
    sample = history.get(sid, {})
    factor = sample.get("factor") if profile["auto"] else None
    p = money(D(str(spec["production"])) * D(str(factor or 1)))
    return dict(
        production=p,
        rework=spec["rework"],
        cost=spec["cost"],
        price=None,
        basis="",
        fee=profile["fee"],
        target=profile["target"],
        reserve=profile["reserve"],
        acquisition=profile["acquisition"],
        meeting=profile["meeting"],
        factor=factor or 1,
        origin=spec["production"],
        n=sample.get("n", 0) if factor else 0,
    )


def prompt(issues):
    # No user-supplied text, URLs, private notes or internal checks in messages.
    qs = list(dict.fromkeys(i["question"] for i in issues if i["question"]))
    if not qs:
        return "您好，感谢补充信息。我会核对交付范围、工时和验收要求，再和您确认方案。", []
    return (
        "您好，我想确认几个交付细节。\n"
        + "\n".join(f"{i}. {q}" for i, q in enumerate(qs[:4], 1))
        + "\n确认后我再整理交付范围和报价，谢谢！",
        qs[4:],
    )


def _deadline(text):
    """Return only a weekday or a neutral first-batch cue for a clear deadline."""
    weekday = r"(?:本|这|下)?(?:周|星期|礼拜)[一二三四五六日天]前?"
    other = r"(?:今天|明天|后天|[0-9一二两三四五六七八九十]{1,3}(?:天|日|小时)内)"
    dates = list(re.finditer(weekday + "|" + other, text))
    if len(dates) != 1 or re.search(r"取消|改期|延期|改到|改为|延后|推迟", text):
        return ""
    date = dates[0]
    clause = re.split(r"[，。！；,;\n]", text[: date.start()])[-1]
    after = re.split(r"[，。！；,;\n]", text[date.end() :], maxsplit=1)[0]
    if re.search(
        r"不|没|无|难|未定|上次|上周|上星期|上礼拜|原定|之前|暂定|[?？]", clause + date[0] + after
    ):
        return ""
    if not re.match(
        r"(?:内|能|可以|需要|先|必须|完成){0,2}(?:交(?:付|稿|货|结果|表|文件|成片|$)|给到|出稿|发来)|完成$",
        after,
    ):
        if not (
            re.search(r"(?:交付时间|交期|截止时间|最晚交付)(?:为|是|[:：])?$", clause)
            and not after
        ):
            return ""
    return date[0] if re.fullmatch(weekday, date[0]) else "首期"


def _pdf_scope(text):
    plain = re.search(r"文字版|文本版|可复制|可搜索|可选中|原生电子", text)
    scan = re.search(r"扫描(?:件|版|图|页|档|pdf)|图像版|图片版|影印件|拍照件", text)
    questions = []
    if not plain and not scan:
        questions.append("这些 PDF 是文字版还是扫描件？")
    elif plain and scan:
        questions.append("两类 PDF 各有多少份？")
    if (
        "合同" in text
        and "日期" in text
        and not re.search(
            r"(?:签署|签字|签约|签订|签发|盖章|生效|落款|终止|到期|失效|履行|开具|截止)的?(?:日期?|时间)",
            text,
        )
    ):
        questions.append("要提取签署日期还是生效日期？")
    return "".join(questions) or "遇到字段缺失或同一字段有多个值时，您希望如何标注？"


def _subtitle_scope(text):
    number = r"[0-9零一二两三四五六七八九十百千]"
    count = re.search(r"(?<!每)" + number + r"(?:条|段|个视频|集|部|支|份)(?![0-9]+元)", text)
    duration = re.search(
        number
        + r"(?:分钟|秒|小时|min)(?!(?:以内|内|后)?(?:要|需|必须|完成)?(?:交|完成|出稿|发来))",
        text,
    )
    questions = []
    if not count and not duration:
        questions.append("首批有几条、每条多长？")
    elif not count:
        questions.append("首批有几条？")
    elif not duration:
        questions.append("每条多长？")
    if not re.search(r"时码|时间码|时间轴|时轴|打轴|对轴", text):
        questions.append("单价包含时码调整吗？")
    if questions:
        return "".join(questions)
    if re.search(r"srt|vtt|ass字幕|内嵌|压制|字幕文件", text):
        return "有需要统一的专有名词或术语表吗？"
    return "字幕需要单独交付文件，还是直接嵌入成片？"


def first_question(issues, sid, text, budget, calc):
    """Tailor questions to the request. Text cues never change verified evidence."""
    needs = {i["code"] for i in issues if i["question"]}
    if "active" in needs or not {"scope", "budget"} <= needs:
        return prompt(issues)
    kind = budget["kind"]
    lo, hi = calc["conservative"], calc["ceiling"]
    elastic = lo and hi and not lo["robust"] and hi["robust"]
    tight = hi and not hi["robust"]
    if kind in ("近似", "冲突", "请报价") or budget.get("period"):
        return prompt(issues)
    text = re.sub(r"[^\S\n]+", "", text).lower()
    scope = None
    ask_service = False
    sample = "方便提供一份可授权试做的脱敏样本吗？"
    if sid == "sheets" and re.search(r"对账|核销", text) and re.search(r"每[周月天日]", text):
        if re.search(
            r"模板|脚本|工具|自动化|一次性|只做|只要|仅需|后续服务|对账服务|持续服务", text
        ):
            scope = "未匹配的账目需要另列清单，还是要逐笔核实后交付？"
        else:
            scope = (_deadline(text) or "首期") + "希望先拿到一次对账结果，还是能反复使用的模板？"
            ask_service = True
        sample = (
            "方便提供两份可试做的脱敏样表，说明订单和退款的匹配规则吗？"
            if ("退款" in text and "订单" in text)
            else "能提供两份可试做的脱敏样表和匹配规则吗？"
        )
    elif sid == "document" and "pdf" in text:
        scope = _pdf_scope(text)
    elif sid == "report" and tight:
        scope = "能否先用您整理好的数据做一张核心图表，把数据清洗和其他页面单独列项？"
    elif sid == "subtitle" and kind == "单价":
        scope = _subtitle_scope(text)
    if not scope:
        return prompt(issues)
    if kind == "单价":
        price = "首批总预算是多少？" if _deadline(text) else "首批总预算和最晚交付时间是多少？"
    elif elastic and not re.search(
        r"(?:预算|金额|价格|上限)(?:固定|不变|不议|不能改)|谢绝议价", text
    ):
        price = "如果工作量较大，费用可以按预算区间的上半段商量吗？"
    elif tight:
        price = "调整范围后，您能确认的整单金额是多少？"
    elif ask_service and kind in ("区间", "定额", "上限"):
        price = "首期预算还要包含后续对账服务吗？"
    else:
        price = next(i["question"] for i in issues if i["code"] == "budget")
    covered = {"scope", "budget"}
    if "rights" in needs and kind != "单价" and not tight:
        price += sample
        covered.add("rights")
    pending = [i["question"] for i in issues if i["question"] and i["code"] not in covered]
    return "您好，" + scope + price, pending


def gaps(e, checks, b, role, spec, skill, validated, stale, plan, calc, proof):
    issues = []

    why = {
        "active": "上次有效凭据已超过 24 小时",
        "buyer": "需要确认发单人身份和实际委托依据",
        "budget": "整单金额或主动询价仍缺有效依据",
        "scope": "工作量或交付期限仍不明确",
        "skill": "请在能力地图核对承接意愿与实测样件",
        "service": "无法从交付物判断方向，需人工选择",
        "plan": "尚未保存有金额和依据的项目试算",
        "over": "拟价超过买方提供的最高金额",
        "low": "按拟价计算的常规工时净时薪低于目标",
    }

    def add(code, label, field, view="facts", question=""):
        reason = why.get(code, label + "缺少明确依据")
        if checks.get(code) == "blocked":
            reason = "存在否定或矛盾记录，解决前不能报价"
        elif field.startswith("review_"):
            reason = "请核实状态，并记录相关依据"
        issues.append(
            dict(
                code=code,
                label=label,
                reason=reason,
                field=field,
                view=view,
                owner="买方" if question else "本人",
                question=question,
            )
        )

    if stale:
        add(
            "active", "请确认需求仍有效", "confirmActive", question="这项需求目前还在征集方案吗？"
        )
    if role != "买方" or checks["buyer"] != "ok":
        add("buyer", "复核真实买方和委托依据", "role" if role != "买方" else "buyer")
    if not proof or b["kind"] in ("未知", "单价", "近似", "冲突"):
        question = {
            "下限": "最低金额对应哪些交付，还有预算上限吗？",
            "近似": "请问大致金额能否确认为本次整单总额？",
            "请报价": "请确认需要我按完整范围给出整单报价吗？",
            "冲突": "原文有多处金额，哪一个是本次整单总额？",
            "单价": "请问按什么周期结算，能保证几个周期，整单总额是多少？"
            if b.get("period")
            else "单价对应的计量单位、保证数量和整单总额是多少？",
            "上限": "在预算上限内，本次范围可确认的整单金额是多少？",
            "区间": "原文的预算区间适用于这次全部交付内容吗？",
            "定额": "原文预算是本次交付的整单总额吗？",
        }.get(b["kind"], "这次整单预算大约是多少呢？")
        add(
            "budget",
            "确认整单计价或买方主动询价",
            "proof" if e.get("budget") and b["kind"] not in ("未知", "单价") else "kind",
            question=question,
        )
    if checks["scope"] != "ok":
        add(
            "scope",
            CHECKS["scope"],
            "scope",
            question=spec.get("question", "这次希望交付什么成果，有参考样例吗？")
            + "预计的工作量和最晚交付时间是怎样的？",
        )
    for key, question in (
        ("accept", "按哪些标准验收，预计包含几轮修改？"),
        ("rights", "有可授权试做的脱敏样本吗？"),
        ("pilot", ""),
        ("cost", ""),
    ):
        if checks[key] == "ok":
            continue
        field = key
        if key in REVIEWS and e.get("verdicts", {}).get(key) != REVIEWS[key][1]:
            field = "review_" + key
        # If a written confirmation is already recorded, only the local status
        # needs attention. Do not ask the buyer for the same proof twice.
        add(key, CHECKS[key], field, question="" if usable(e.get(key, "")) else question)
    if not spec:
        add("service", "确认交付方向", "service")
    elif not skill:
        add("skill", "匹配个人能力", "enabled", "map")
    elif not validated:
        add("skill", "个人样件实测", "status", "map")
    if not plan["price"] or not usable(plan["basis"]):
        add(
            "plan",
            "记录项目报价、范围和测算依据",
            "price" if not plan["price"] else "basis",
            "plan",
        )
    if calc["over"]:
        add("over", "报价超过上限", "price", "plan")
    if calc["quote"] and not calc["quote"]["meets"]:
        add("low", "试算未达目标", "production", "plan")
    return issues


def freshness(row):
    moment = now()
    published = row.get("published")
    first = timestamp(published) if published else None
    checked = row.get("verifiedAt")
    # Without an original publication time, expire the follow-up check 24 h
    # after intake. Intake itself is never evidence of recent publication.
    anchor = timestamp(checked) if checked else first or timestamp(row["created"])
    expiry = anchor + timedelta(days=1)
    return (
        bool(first and first <= moment < first + timedelta(days=1)),
        moment >= expiry,
    )


def evaluate(row, profile, history, trial=None, *, brief=False):
    text = row["text"]
    if row.get("title") and row["title"].casefold() not in text.casefold():
        text = row["title"] + "\n" + text
    e = row.get("facts", {})
    route = row.get("route")
    # Unversioned rows predate configurable templates and retain built-in classification.
    hits = route["matches"] if route else intent.legacy(text) if row.get("v") else matches(text)
    ambiguous = bool(route and route.get("ambiguous") and not e.get("service"))
    sid = e.get("service") or next(iter(hits), "")
    spec = profile.get("_services", CAT).get(sid, {})
    for frozen in (row.get("manualSpec"), (route or {}).get("spec")):
        if frozen and frozen["id"] == sid:
            spec = frozen
            break
    skill = profile["skills"].get(sid)
    validated = bool(skill and skill["status"] == "已实测")
    role, why = classify(text)
    hints = row.get("personal", {})
    if (
        "role" in hints
        and role != "排除"
        and not ("并存" in why and hints["role"]["asRole"] == "意向")
    ):
        role = hints["role"]["asRole"]
        why = "本机规则 · " + hints["role"]["word"] + "（仍需复核）"
    manual = e.get("role", "自动")
    if manual != "自动":
        if manual == "买方" and role == "排除" and why == "风险超出可接范围":
            pass
        else:
            role = manual
            why = e.get("buyer") or "手动复核"
    checks = evidence_state(e)
    for key, reason in (
        ("rights", "缺少必要使用授权"),
        ("pilot", "本单样件验证失败"),
        ("accept", "验收条件未获接受"),
    ):
        if checks[key] == "blocked":
            role, why = "排除", reason
            break
    skip = role in ("排除", "已结束")
    b = e.get("budget") or hints.get("budget", {}).get("inferred") or pricing.detect(text)
    plan = trial or row.get("plan") or base_plan(sid, profile, history, spec)
    calc = pricing.calculate(plan, b, brief=brief)
    lo = calc["conservative"]
    hi = calc["ceiling"]
    strongest = bool(lo and lo["robust"])
    over = bool(hi and not hi["meets"])
    proof = bool(e.get("budget") and usable(b["proof"]))
    recent, stale = freshness(row)
    issues = gaps(e, checks, b, role, spec, skill, validated, stale, plan, calc, proof)
    if ambiguous:
        issues.insert(
            0,
            dict(
                code="service",
                label="确认主要交付方向",
                field="service",
                view="facts",
                question="",
                reason="多个候选，先核对范围并重算工时",
                owner="本人",
            ),
        )
    missing = [i["label"] for i in issues]
    draft, followups = ("", []) if skip or brief else first_question(issues, sid, text, b, calc)
    ready = not missing and not skip and row["stage"] not in ("won", "lost", "settled")
    robust = bool(
        ready and strongest and not calc["below"] and calc["quote"] and calc["quote"]["robust"]
    )
    sufficient = bool(
        validated
        and checks["pilot"] == "ok"
        and usable(e.get("cost", ""))
        and proof
        and usable(plan.get("basis", ""))
    )
    parts = [
        ("需求真实性", 20 if role == "买方" else 13 if role == "意向" else 2, 20, why),
        (
            "交付确定性",
            (8 if validated else 3 if skill else 0)
            + 3 * sum(checks[k] == "ok" for k in ("scope", "accept", "rights", "pilot")),
            20,
            "样件与项目复核记录",
        ),
        (
            "自动化程度",
            15
            if validated and checks["pilot"] == "ok"
            else 6
            if validated
            else 2
            if skill
            else 0,
            15,
            "已实测工具和本单试做",
        ),
        (
            "收益",
            15 if sufficient and strongest else 9 if sufficient and lo and lo["meets"] else 0,
            15,
            "按下界测算，缺依据不加分",
        ),
        (
            "模板复用",
            15
            if validated
            and checks["pilot"] == "ok"
            and re.search(r"复用|沿用|套用", e.get("pilot", ""))
            else 12
            if validated and sid in hits
            else 5
            if skill
            else 0,
            15,
            "同方向样件可参考，需验证复用范围",
        ),
        (
            "复购",
            10
            if re.search("续单|已复购|再次委托", e.get("buyer", ""))
            else 7
            if english.REPEAT.search(text)
            or re.search("长期|每周|每月|持续|多批|每期|固定合作", text)
            else 0,
            10,
            "原文持续合作线索",
        ),
        (
            "沟通",
            5 if row.get("replied") else 2 if checks["scope"] == "ok" else 0,
            5,
            "回复与范围确认",
        ),
    ]
    score = sum(v[1] for v in parts) if not skip else 0
    status = row["stage"]
    if status in ("lost", "settled"):
        lane = "归档"
    elif skip:
        lane = "排除"
    elif status in ("won", "quoted", "contacted", "replied"):
        lane = "跟进中"
    elif ready:
        lane = "可报价"
    elif role not in ("意向", "买方") or not skill or stale:
        lane = "待核实"
    elif over:
        lane = "需缩范围"
    else:
        lane = "优先询问"
    reasons = []
    if skip:
        reasons.append(why)
    else:
        if role != "买方":
            reasons.append("先核实发单人" if role == "待核" else "买方意向待复核")
        if not skill:
            reasons.append("尚未匹配个人技能")
        elif not validated:
            reasons.append("技能待样件验证")
        if stale:
            reasons.append("先确认需求仍在")
        if not b["low"]:
            reasons.append("核对整单预算")
        elif strongest:
            reasons.append("预算下界有试算空间")
        else:
            reasons.append("下界试算偏紧")
        if over:
            reasons.append("即使按上限也需缩减范围")
        if checks["scope"] != "ok":
            reasons.append("确认范围和交期")
    if not reasons:
        reasons.append("检查验收和报价范围")
    # Separate inquiry priority from evidence score. Missing information is never counted as income.
    rank = (
        score
        + (18 if validated else 0)
        + (32 if robust else 20 if strongest else 10 if b["low"] else 3 if hi else 0)
        + (8 if recent else 0)
    )
    niche = e.get("niche") or next(
        (m[0] for m in re.finditer(spec.get("niches", "(?!)"), text, re.IGNORECASE)), ""
    )
    return dict(
        service=sid,
        name=spec.get("name", "未识别方向"),
        matches=hits,
        ambiguous=ambiguous,
        reviewable=manual == "自动"
        and (
            why.startswith("本机规则")
            or why in ("招聘", "服务广告", "已结束")
            or role == "待核"
            and "并存" in why
        ),
        quoteStatus="暂不跟进"
        if skip
        else "推荐报价"
        if robust
        else "可报价有风险"
        if ready
        else "需调整范围"
        if over or calc["over"] or calc["quote"] and not calc["quote"]["meets"]
        else "待核实",
        niche=niche,
        role=role,
        why=why,
        skip=skip,
        budget=b,
        confirmed=proof,
        missing=missing,
        checks=checks,
        score=score,
        grade="S" if score >= 85 else "A" if score >= 70 else "B" if score >= 50 else "C",
        parts=parts if not skip else [],
        ready=ready,
        robust=robust,
        lane=lane,
        reasons=reasons,
        rank=rank,
        validated=validated,
        plan=plan,
        calc=calc,
        stale=stale,
        recent=recent,
        issues=issues,
        draft=draft,
        followups=followups,
        acceptance=spec.get("accept", "先补充交付方向"),
    )
