"""Conservative local intake and a read-only, text-free history audit."""

import json
import re
from collections import Counter
from urllib.parse import unquote, urlsplit

MASK = "[已隐藏]"
INVISIBLE = re.compile(r"[\u200b-\u200f\ufeff]")
# A value after a personal label is stronger evidence than the label alone.
# Keep product features (联系人管理、地址识别 etc.) and buyer verbs visible.
ROLE = (
    r"(?>联系人(?:姓名)?|对接人|联络人|收件人|签收人|负责人|经办人|客户名|姓名|客户姓名|"
    r"业务咨询|联系我(?=[：:=])|我叫|本人叫|我的名字是|本人姓名|署名|客户叫|称呼我|[甲乙]方代表)"
)
BUSINESS = (
    r"与|及|和|或|等|手机号?|号码|显示|标注|功能|配置|搜索|导入|识别|转换|解析|录入|内容|"
    r"用于|录制|处理|添加|删除|必填|选填|各类|包含|可选|模板|修改|编辑|需要|联系电话|姓名|"
    r"管理|列表|页面|字段|导出|模块|信息|提取|表格|同步|数据|维护|查询|电话|"
    r"地址|要求|希望|想找|委托|寻求|提供|确认|验收|报价|预算|授权|负责|要做|"
    r"开发|设计|制作|买方|甲方|商家|卖家|发包方|服务商|委托方|需求方|团队|个人|"
    r"公司|企业|学生|老师|店主|老板|找|想|做|来|在|微信|公众号|小程序|客户|"
    r"承接|接单|专业|自由|接活|员工|联系|承包|招聘|兼职|求职|全职|招|请|"
    r"订单|格式|校验|清洗|脱敏|匹配|合并|去重|排序|分析|为空|必须|对接|自动|不需要"
)
PERSON = re.compile(
    rf"(?>(?:{ROLE}[ \t]*(?:为|是|[：:=])?|(?:甲方|乙方|发包方|需求方|客户|买方|委托方)[ \t]*[：:=]|我是))"
    rf"[ \t]*(?!(?:{BUSINESS}))"
    r"(?:[\u3400-\u9fff·]{1,8}?|[A-Za-z][A-Za-z.'-]{0,30}(?:[ \t]+[A-Za-z][A-Za-z.'-]{0,30}){0,2})"
    r"(?=$|[\s，,。;；、!！?？：:（(【\[\d]|电话|手机|联系|微信|预算|找人|需要|希望|想找|求做|想做|请帮|求开发|负责|提供|住在|地址)"
)
ADDRESS = re.compile(
    r"(?:(?:住在|居住在|家住|寄到|送至|住址|居住地址|办公地点|收件地址|收货地址|联系地址|详细地址|家庭地址)[ \t]*(?:为|是|[：:=])?[ \t]*|"
    r"地址[ \t]*(?:为|是|[：:=])[ \t]*)(?!和|与|及|信息|录入|导入|显示|导出|管理|校验|识别|提取|匹配|清洗|填写|字段|列表|需要|待定|未知|自动|\[已隐藏\])"
    r"[A-Za-z0-9\u3400-\u9fff][^,，。;；!！?？\n\[]{0,99}?"
    r"(?=$|[,，。;；!！?？\n\[]|预算|找人|需要|希望|请做|微信|电话|联系|手机|委托)"
    r"|[\u3400-\u9fffA-Za-z0-9]{1,30}(?:街道|小区|街|巷|路|弄|大道)[ \t]*[0-9一二三四五六七八九十百-]+(?:号|幢|栋|单元|室)"
    r"(?:[ \t]*[0-9A-Za-z一二三四五六七八九十百-]+(?:楼|幢|栋|号|单元|室|层)){0,6}"
)
_EXTRA_08 = re.compile(
    r"(?i)(?:微信(?:号)?|V信|VX|QQ|WeChat|手机号?|联系(?:电话|方式)|电话|Tel|邮箱|E-?mail)"
    r"[ \t]*(?:为|是|[：:=])[ \t]*(?!小程序|支付|公众号|开放平台|商城|扫码|登录|接口|开发)"
    r"(?:[A-Za-z][A-Za-z\d_.+-]{2,}|[+\d][\d() -]{5,}\d)|"
    r"(?<!\d)(?:0\d{2,3}[- ]\d{7,8})(?!\d)|"
    r"(?:密钥|token|secret)[ \t]*[：:=][ \t]*[^\s，。；;\[]+"
)
EXTRA = re.compile(
    r"(?i)(?:微信(?:号)?|V信|VX|QQ|WeChat|手机号?|联系(?:电话|方式)|电话|Tel|邮箱|E-?mail)"
    r"[ \t]*(?:为|是|[：:=])[ \t]*(?!小程序|支付|公众号|开放平台|商城|扫码|登录|接口|开发|mini[- ]?(?:program|app)|pay\b|official account|api\b|sdk\b|login\b|templates?\b|notifications?\b|marketing\b|automation\b)"
    r"(?:[A-Za-z][A-Za-z\d_.+-]{2,}|[+\d][\d() -]{5,}\d)|"
    r"(?<!\d)(?:0\d{2,3}[- ]\d{7,8})(?!\d)|"
    r"(?:密钥|token|secret)[ \t]*[：:=][ \t]*[^\s，。；;\[]+"
)
ORG = re.compile(
    r"(?>公司名(?:称)?|单位名(?:称)?|所在单位|所属机构|机构名(?:称)?|单位是)"
    r"(?>[ \t]*(?:为|是|[：:=])?[ \t]*)(?!字段|识别|提取|列表|管理|填写|数据|清洗|映射|自动|和|与|及|校验)"
    r"[A-Za-z\u3400-\u9fff][^,，。;；!！?？\n\[]{0,59}?"
    r"(?=$|[,，。;；!！?？\n\[]|预算|找人|需要|希望|电话|联系人)"
)
EN_PERSON = re.compile(
    r"\b(?:contact|ask for|attn|call|reach out to|email)\s+(?-i:[A-Z][a-z'’\-]+(?:[ \t]+[A-Z][a-z'’\-]+){1,3})(?=\s+(?:at|on|for|via|by)\b|[,;.\n]|$)|"
    r"\b(?:(?:contact(?: person| name)?|client(?: name)?|full name|my name|attn|attention|recipient|name)"
    r"[ \t]*(?:is\b|[:=])|my name is\b|(?:contact|ask for|call) (?:me,|person is))"
    r"[ \t]*[a-z][a-z'’\-]{0,39}(?:[ \t]+(?!and\b|at\b|for\b|phone\b|email\b|from\b|on\b|budget\b)[a-z][a-z'’\-]{0,39}){0,4}",
    re.I,
)
# Treat comma-separated localities as part of the address, but stop at
# a budget, new contact field or delivery instruction in the same sentence.
_EN_LOCALITY = (
    r"(?:,[ \t]*(?!(?:cny|rmb|contact|budget|price|email|phone|please|need|total|deadline|we|i|deliver|due|before|by|project)\b|[¥￥$€£])"
    r"[^ \t.,\n;][^.,\n;]{0,44}){0,4}"
)
EN_ADDRESS = re.compile(
    r"(?:\b(?:address|ship to|located at|based at)\s*[:=]\s*[^.,\n;]{3,95}|"
    r"\b\d{1,6}[ \t]+(?:[a-z][\w.'\-]{0,24}[ \t]+){1,6}(?:street|st|avenue|ave|road|rd|lane|ln|blvd|drive|boulevard|court|parkway)\b"
    r"(?:[ ,]+(?:apt|suite|unit)\s*#?\w{1,10})?)"
    r"(?:\.(?=,))?" + _EN_LOCALITY,
    re.I,
)
# Limit free-form matches to introductions and explicit legal-name suffixes.
# "I am looking for help" and product names are common parts of real briefs.
EN_INTRO = re.compile(
    r"\b(?i:i am|i['’]m|signed by|i['’]m called)[ \t]+"
    r"[A-Z][a-z'’\-]{1,30}(?:[ \t]+[A-Z][a-z'’\-]{1,30}){1,3}"
    r"(?=[.,;!?\n]|$|[ \t]+(?:from|at|with|and|of|on behalf of)\b)"
)
EN_COMPANY = re.compile(
    r"\b(?:[A-Z][a-zA-Z0-9&'’\-]{1,32}[ \t]+){1,6}"
    r"(?:Inc|Corp|Corporation|Limited|LLC|LLP|Ltd|GmbH|PLC)\b"
)
EN_ORG = re.compile(
    r"\b(?:company|business|organization|organisation|employer)(?: name)?\s*[:=]\s*[^.,;\n]{2,70}",
    re.I,
)
EN_CONTACT = re.compile(
    r"\b(?:tel(?:ephone)?|phone|mobile|whatsapp|signal|telegram|discord|skype|wechat(?: id)?|instagram)"
    r"[ \t]*(?::|=|is\b)[ \t]*(?!mini[- ]?(?:program|app)|pay\b|official account|api\b|sdk\b|login\b)"
    r"(?:[+(0-9][0-9.() \-]{5,26}[0-9]|[+(@\w][\w+@().\-]{2,55})|"
    r"(?<!\w)(?:\+\d{1,3}[\s\-]?)?(?:\(\d{2,4}\)|\d{2,4})[ .\-]\d{3,4}[ .\-]\d{3,4}(?!\d)"
    r"|(?<!\w)\+\d(?:[ .\-]?\d){8,14}(?!\d)|(?<![\w.])@[a-z][\w._\-]{2,35}",
    re.I,
)
EN_RULES = (
    (EN_ADDRESS, "地址"),
    (EN_INTRO, "姓名"),
    (EN_PERSON, "姓名"),
    (EN_ORG, "机构"),
    (EN_COMPANY, "机构"),
    (EN_CONTACT, "联系方式或密钥"),
)
RULES = ((PERSON, "姓名"), (ADDRESS, "地址"), (ORG, "机构"), (EXTRA, "联系方式或密钥"), *EN_RULES)


def scrub(text, counts=None, *, previous=False):
    from .model import _CONTACT_08, CONTACT

    text = INVISIBLE.sub("", text)
    rules = (
        ((_CONTACT_08, ""), (PERSON, ""), (ADDRESS, ""), (ORG, ""), (_EXTRA_08, ""))
        if previous
        else ((CONTACT, "联系方式或密钥"), *RULES)
    )
    for rule, name in rules:
        text, n = rule.subn(MASK, text)
        if n and counts is not None:
            counts[name] += n
    return text


TERM = re.compile(
    r"(?:微信)?小程序(?:开发)?|微信公众号|微信支付|(?:Excel|WPS|表格|订单|门店)\s*(?:对账|自动化|汇总|清洗|合并|处理|脚本)|"
    r"视频剪辑|后期剪辑|字幕校对|表格自动化|电商图片|商品图(?:片)?|语音转写|多语言版本|培训材料|帮助中心|软件教程|"
    r"数据图表|数据可视化|PDF\s*(?:文档|提取|结构化)?|Excel|Power\s*Query|AI\s*应用|Python|周报|报表|对账|剪辑|字幕|教程",
    re.I,
)


def headline(text):
    """Prefer a complete line, clause, or recognizable deliverable. Never cut a token."""
    from .english import is_english

    if is_english(text):
        for clause in re.split(r"[;!?\n]|\.(?=\s|$)|,\s|\[已隐藏\]", text):
            part = re.sub(
                r"^(?:(?:hi|hello)\b[,:]?\s*|(?:I|we) (?:need|want) (?:someone to )?|please )",
                "",
                clause.strip(),
                flags=re.I,
            )
            if len(part) < 4 or re.match(
                r"^(?:budget|phone|contact|e-?mail|CNY|RMB)\b", part, re.I
            ):
                continue
            short = part if len(part) <= 56 else part[:56].rsplit(" ", 1)[0]
            if 4 <= len(short) <= 56:
                return short[:1].upper() + short[1:]
        return "Untitled project"
    return previous_headline(text)


def previous_headline(text):
    lines = text.splitlines()
    if len(lines[0]) <= 28 and MASK not in lines[0] and (len(lines) == 1 or len(lines[0]) >= 6):
        return lines[0]
    parts = [s.strip() for s in re.split(r"[,，。；;！？!?\n|]|\[已隐藏\]", text)]
    useful = [
        s
        for s in parts
        if len(s) >= 3 and not re.match(r"大家好|你好|您好|预算|手机|电话|邮箱|联系", s)
    ]
    for part in useful:
        term = TERM.search(part)
        if term:
            return part if len(part) <= 28 else term[0].strip()
    for part in useful:
        if len(part) <= 28:
            return part
    return "待命名项目"


def preview(x):
    from .projects import new

    row = new(x)
    counts = Counter()
    for key in ("text", "title", "source"):
        if x.get(key):
            scrub(x[key], counts)
    raw = x.get("url", "")
    return dict(
        title=row["title"],
        text=row["text"],
        source=row["source"],
        url=row["url"],
        hidden=sum(counts.values()),
        kinds=dict(counts),
        stripped=bool(raw and ("?" in raw or "#" in raw)),
    )


FIELDS = {
    "title": "标题",
    "text": "委托",
    "source": "渠道",
    "sourceFields": "渠道字段",
    "url": "链接",
    "note": "备注",
    "facts": "复核证据",
    "reply": "回复",
    "verifiedWhy": "核实依据",
    "worklog": "工时备注",
    "plan": "试算",
    "quotes": "报价",
    "sale": "成交",
    "extras": "增项",
    "paid": "结算",
    "loss": "未成交",
    "reason": "进展",
}


def texts(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for item in value:
            yield from texts(item)
    elif isinstance(value, dict):
        for item in value.values():
            yield from texts(item)


def inspect(tx, x):
    """Scan immutable versions in bounded batches. Never include matched strings in the report."""
    from .model import require

    after = x.get("after", 0)
    end = x.get("end")
    require(type(after) is int and 0 <= after < 2**63, "检查位置无效")
    high = tx.con.execute("select coalesce(max(rowid),0) from history").fetchone()[0]
    if end is None:
        end = high
    require(type(end) is int and after <= end <= high, "检查范围已变化，请重新开始")
    rows = tx.con.execute(
        "select rowid,id,v,doc from history where rowid>? and rowid<=? order by rowid limit 100",
        (after, end),
    )
    matches = []
    checked = 0
    for position, key, version, doc in rows:
        after = position
        checked += 1
        value = json.loads(doc)
        areas = []
        counts = Counter()
        for name, label in FIELDS.items():
            before = sum(counts.values())
            for item in texts(value.get(name)):
                if name == "url":
                    try:
                        parts = urlsplit(item)
                        if parts.query or parts.fragment or parts.username:
                            counts["链接附加信息"] += 1
                        item = unquote(parts.path)
                    except ValueError:
                        counts["链接附加信息"] += 1
                scrub(item, counts)
            if sum(counts.values()) > before:
                areas.append(label)
        if areas:
            matches.append(
                dict(
                    id=key,
                    v=version,
                    fields=areas,
                    kinds=dict(counts),
                    count=sum(counts.values()),
                )
            )
    return dict(
        hits=matches, checked=checked, after=after, end=end, more=bool(checked and after < end)
    )
