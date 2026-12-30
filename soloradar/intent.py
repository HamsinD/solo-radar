"""Clause-level signals for buyer intent and deliverables. No executable user rules."""

import re

from . import english
from .model import CAT

NEGATED = re.compile(
    r"(?:非|不(?:是|招|需(?:要)?|要求|用|必|接受|考虑|做|含|限制|涉及|提供|支持)|无(?:需|须)|拒绝|无需安排|免|不用安排)"
    r"\s*(?:长期|任何|到公司|去公司|来公司|提供|线下|必须|员工|人员|做|参加|来|去|再|进行|免费|在岗|在公司|固定|要求|额外)?"
    r"\s*(?:全职|到岗|驻场|坐班|招聘|求职|入职|五险一金|无限(?:次)?(?:免费)?修改)"
)
REQUEST = re.compile(
    r"(?:^|[，。；\s])(?:我方|我们|公司|计划|拟|需|希望|想)?采购(?=[^，。；]{1,18}(?:服务|系统|工具|方案))|(?:项目|我方|公司)?找(?:合作)?供应商|能做的.{0,4}报(?:个|一下)?(?:工期|价)|有没有.{0,8}的人|找人|寻求|招聘兼职|想请|希望有|想找|请人|需要找|需要有人|有偿求|求(?:做|帮|助|制作|开发)|需求方|委托方|谁能|征集|(?:寻找|招募)(?:合作)?供应商|有没有人|找(?:个|位|一名|团队)|外包给"
)
ASSETS = r"(?:已有|现有|原始|相关|已脱敏|脱敏|测试|全部|对应|一份|两份|一套|所需|基础|参考|的|原|源|[0-9]+份){0,6}"
MATERIAL = re.compile(
    r"(?:由)?我(?:方|来|会|可以|能)?提供\s*"
    + ASSETS
    + r"(?:资料|素材|数据|表格|文件|样例|样本|样稿|样表|原图|图片|文档|接口|环境|账号|录音|音频|视频素材|视频文件|订单|合同|需求|Excel|PDF|图纸|字幕|文案|脚本|设计稿|清单|源码|授权)(?![^，。；,]{0,8}(?:代做|服务))",
    re.I,
)
AD = re.compile(
    r"(?:^|[，。；\s])(?:本人|长期|低价)?出售(?:现成|自制|原创|[^，；。]{0,16}(?:模板|源码))|(?:本人|我们|我方|本团队|工作室|我)(?:长期|专业|可以|能|可)?(?:承接|接单|提供.{0,10}服务)|接单中|专业接单|明码标价|本人擅长|欢迎咨询|求职|有需要的?联系|需要的?来(?:问价|咨询|下单|私聊)|欢迎来?(?:询价|下单)|(?:有需要|想做.{0,10})的来找我|我可以帮|我能帮"
)
WANT = re.compile(
    r"(?:有没有|是否有|有无|诚寻|愿意(?=承接的)|请问有|寻找|找(?!我)个?|希望有|需(?:要)?|诚邀|可否|谁|能否|请|想请|寻|求)[^，。；\n]{0,16}?(?:承接|接单的|可接(?:活|单))"
)
DONE = re.compile(
    r"已结单|已(?:经)?(?:找到(?:合适的?|合适的候选)?(?:人|团队|服务商)|有人(?:承接|接手)|招满|解决|封贴|结束|关闭|成交|有人接)|勿扰已满|不用了|停止招募|已撤单|已完结|已招到|已找好|已接到人|已关闭"
)
HIRING = re.compile(
    r"简历(?:请|可)?(?:投递?|发送)|(?:诚聘|急聘).{0,10}(?:工程师|专员|员工|实习生)|招(?:聘)?(?:长期)?兼职[^。；\n]{0,25}(?:按?排班|到岗|到店上班)|全职|五险一金|入职|岗位职责|月薪|简历发|应聘|坐班|招聘员工|长期驻场|招聘.{0,12}(?:员工|岗位|实习生)|(?:投递|发送)简历|打卡上班|固定工资|招(?:聘)?(?:长期|全职|寒假|暑假)?实习生|劳动合同|双休|底薪"
)
DANGER = re.compile(
    r"代考|伪造证明|盗用素材|盗版|破解账号|刷单|代写论文|无限(?:次)?(?:免费)?修改"
)


def context(text):
    return english.context(NEGATED.sub(" ", text)) if " " in text else NEGATED.sub(" ", text)


def classify(text, intent):
    body = context(text)
    risk, closed, hiring, ad, request = (
        english.signals(body) if re.search(r"[a-zA-Z]{2,}", body) else (None,) * 5
    )
    if DANGER.search(body) or risk:
        return "排除", "风险超出可接范围"
    if DONE.search(body) or closed:
        return "排除", "已结束"
    # A supplier may also be looking for help. Keep such leads reviewable.
    ask = REQUEST.search(body) or request
    if HIRING.search(body) or hiring:
        return "排除", "招聘"
    seller = MATERIAL.sub("", body)
    # The material may precede its owner ("素材由我提供").
    seller = re.sub(
        r"(?:数据|素材|材料|样本|订单|报告|表格|订单明细|电脑|设备|环境|工具|原稿|样片|原图|账户|账号|文案|脚本|接口|原文件|源文件|设计稿|文件|资料|视频|音频|字幕|需求)(?:由|是由)?我(?:方|来)?提供(?=$|[\s，,。;；！!])",
        "",
        seller,
    )
    seller = re.sub(
        r"(?:可接单|能接|有档期)的(?:来聊|联系|来|请|可以|留言|私聊|报价)", "", seller
    )
    # Only consume third-party capability questions, never the author's own offer.
    seller = WANT.sub(
        lambda m: m[0] if re.search("我(?:方|们)?(?:可|可以)?承接", m[0]) else "", seller
    )
    explicit = AD.search(seller) or ad
    if not explicit and re.search("有没有接单的|有没有人接单|有谁能接", body):
        seller = seller.replace("承接", "")
    if explicit or re.search(
        r"承接|接单啦|在线接单|个人接单|可接(?:单|活)|求接单|联系我们|我提供|接活中|接项目|接各类|提供.{0,10}服务",
        seller,
    ):
        if ask and not (explicit and re.search("接单的群|求职|明码标价", body)):
            return "待核", "委托和接单信号并存，请复核发单人身份"
        return "排除", "服务广告"
    signal = (
        ask
        or re.search(intent, body)
        or WANT.search(body)
        or re.search(
            "找(?:剪辑|设计|程序员|开发|字幕|修图)|需(?:做|开发|视频|剪辑|制作)|求|诚招|外发|请帮|征集",
            body,
        )
    )
    return ("意向", signal[0]) if signal else ("待核", "缺少买方发单语句")


def legacy(text, services=CAT):
    source = re.sub(r"\s+", "", text)
    found = {}
    for sid, r in services.items():
        terms = list(dict.fromkeys(m[0] for m in re.finditer(r["match"], source, re.I)))
        if terms:
            found[sid] = terms[:5]
    return dict(
        sorted(
            found.items(),
            key=lambda t: (
                t[0] in ("subtitle", "tutorial", "report", "training"),
                len(t[1]),
                t[0] in ("document", "mini", "ai"),
                max(map(len, t[1])),
            ),
            reverse=True,
        )
    )


def route(text, services=CAT):
    source = re.sub(r"[ \t]+", "", text)
    native = english.is_english(text)
    clauses = re.split(r"[,，；;。！!？?\n]", source)
    candidates = []
    background = {}
    for key, spec in services.items():
        if any(
            w.casefold() in (text if native else source).casefold()
            for w in spec.get("exclusions", ())
        ):
            background[key] = "命中排除表达"
            continue
        support = [
            s
            for s in spec.get("support", [])
            if s.casefold() in (text if native else source).casefold()
        ]
        if native:
            found, weight, skipped = english.service_hits(key, spec, text)
            if not found and skipped:
                background[key] = "已有、排除或作为输入"
            if found:
                score = (
                    weight * 100
                    + int(spec.get("priority", 0))
                    + min(len(support), 4) * 4
                    + min(len(found), 4)
                )
                candidates.append((score, key, found[:5], support[:4], weight))
            continue
        found = []
        weight = 0
        pattern = re.compile(spec["match"], re.I)
        for clause in clauses:
            for m in pattern.finditer(clause):
                left, right = clause[: m.start()], clause[m.end() :]
                prefix = re.split(
                    r"但|只需|改为|而是|另需|另外|然后|并且|还要|并需|需要做|并制作|请制作|转为|做成|生成|输出|交付|录制|录(?:一[个份段]|个|一套)",
                    left,
                )[-1]
                if (
                    re.search(
                        r"(?:已有|现成|现有|已备|不需要?|无需|不用|不要|不含|不做|免做|提供|有一份|我有|以现有|参考用|不涉及|不要求|已做好|已完成|无需再).{0,13}$",
                        prefix,
                    )
                    or re.match(
                        r"(?:仅?供参考|作为参考|已备|已做好|已完成|无需|不用|不需|不做|由我|由甲方|是素材|仅供|只是参考)",
                        right,
                    )
                    or re.search(
                        r"^(?:素材|文件|数据)?(?:做成|生成|输出|转为|转成|制成|制作|整理为|整理成|生成一份)",
                        right,
                    )
                    or re.search(r"(?:根据|用|基于|利用|拿|通过|使用|从|将|把).{0,6}$", prefix)
                    and re.search("输出|生成|做成|制作|转成|转为|产出|开发|整理成", right)
                ):
                    background[key] = "已有、排除或作为输入"
                    continue
                explicit = bool(
                    re.search(
                        r"(?:交付|产出|生成|转成|做成|输出|制成|制作|开发|需要|主做|只做|只要|求做|做|帮做|请做|设计|要一份|求).{0,5}$",
                        left,
                    )
                )
                weight = max(weight, 2 if explicit else 1)
                if m[0] not in found:
                    found.append(m[0])
        if found:
            score = (
                weight * 100
                + int(spec.get("priority", 0))
                + min(len(support), 4) * 4
                + min(len(found), 4)
            )
            candidates.append((score, key, found[:5], support[:4], weight))
            background.pop(key, None)
    candidates.sort(key=lambda v: (v[0], max(map(len, v[2]))), reverse=True)
    tied = len(candidates) > 1 and candidates[0][0] - candidates[1][0] <= 2
    if tied:
        # For mixed scopes show the longer provisional plan, never claim it covers both.
        cutoff = candidates[0][0] - 2
        candidates.sort(
            key=lambda v: (
                v[0] >= cutoff,
                services[v[1]]["production"] + services[v[1]]["rework"] if v[0] >= cutoff else 0,
                v[0],
            ),
            reverse=True,
        )
    hits = {v[1]: v[2] for v in candidates}
    return dict(
        matches=hits,
        service=next(iter(hits), ""),
        ambiguous=tied,
        factors={
            s: dict(support=aux, priority=services[s].get("priority", 0), direct=w == 2)
            for _, s, _, aux, w in candidates
        },
        background=background,
    )
