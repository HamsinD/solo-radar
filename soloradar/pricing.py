"""CNY project budgets. Never project per-unit prices onto an unspecified quantity."""

import re
import unicodedata
from decimal import ROUND_CEILING, ROUND_FLOOR
from decimal import Decimal as D

from . import english, english_amounts
from .model import clean, mapping, money, number, require

UNKNOWN = dict(kind="未知", low=None, high=None, proof="")
ARABIC = r"(?:[1-9][0-9]{0,2}(?:,[0-9]{3})+|[0-9]+)(?:\.\d{1,2})?\s*(?:万|[kK千wW])?"
# Only explicit descending whole units. Colloquial shorthand like 一千五 is ambiguous.
HAN = "一二两三四五六七八九"
UNITS = {"万": 10000, "千": 1000, "百": 100, "十": 10}
NUMERALS = (
    rf"(?<![{HAN}零十百千万几数\d])(?:[{HAN}][万千百十]){{1,4}}(?![{HAN}零十百千万几多余来\d])"
)
VALUE = rf"(?:{ARABIC}|{NUMERALS})"
CUE = r"(?:项目预算|总预算|预算|费用|总价|总计|酬劳|报酬|悬赏|整单|打包价|总金额|价格|可以给|出价|赏金|可付|支付|包干价)"
# Capture the whole modifier before interpreting direction. In particular,
# 不能高于 and 不能低于 reverse the sign of the final comparison word.
NEG = r"(?:不(?:能|得|应(?:该)?|可(?:以)?|会|宜|要|允许)?|勿)\s*"
CAP = rf"(?:上限|{NEG}(?:超过?|高于|大于)|不到|不足|(?:低于|小于)(?:或?等于)?|最多(?:给|付|出)?|封顶|最高|至多|以内|以下|内(?![容部])|≤|<=|<)"
STRICT_FLOOR = r"超过|大于|高于|>(?!=)"
FLOOR = rf"最低|至少|{NEG}(?:低于|少于|小于)|起价|(?:高于|大于)或?等于|≥|>=|{STRICT_FLOOR}"
# Never report one side of an unparsed colloquial range as a fixed bid.
RANGE = r"[-~—–至到]"
UNPARSED_END = re.compile(rf"^{RANGE}\s*(?:约|大约)?\s*[¥]?\s*[{HAN}零十百千万几数\d]")
UNPARSED_START = re.compile(rf"[{HAN}零十百千万几数\d](?:元|块)?\s*{RANGE}\s*$")
NUM = re.compile(
    r"(?P<cue>"
    + CUE
    + r")?\s*(?:为|是|大概|预计为?|约为|约|控制在|在|只有|有|:|=)?\s*(?:(?P<cap>"
    + CAP
    + r")|(?P<floor>"
    + FLOOR
    + r"))?\s*:?\s*(?P<currency>人民币|CNY|RMB|¥)?\s*(?P<a>"
    + VALUE
    + r")\s*"
    rf"(?:元?\s*{RANGE}\s*(?:人民币|CNY|RMB|¥)?\s*(?P<b>"
    + VALUE
    + r"))?\s*(?P<unit>元|块钱?|人民币|RMB|CNY)?\s*(?P<end>"
    + CAP
    + r"|左右|起步|起|以上|上下)?",
    re.IGNORECASE,
)
RATE = r"(?:每\s*\d*|按|/)\s*(?:个?小时|个月|人|分钟|月|日|天|时|周|件|个|条|份|字|张|分钟|页|集|单|套|次|秒|期)|(?:元|块)\s*(?:一|每)\s*(?:天|条|件|集|期|张|份|小时|个|套|页|次(?!性)|分钟)|月薪|日薪|时薪|单价|计件|年薪|工资|薪资|年费|月费|日结|小时工"


def parse_number(s):
    if s[0] in HAN:
        total, last = 0, 100000
        for digit, unit in zip(s[::2], s[1::2], strict=True):
            if UNITS[unit] >= last:
                return D(0)
            last = UNITS[unit]
            total += "〇一二三四五六七八九".index(digit.replace("两", "二")) * last
        return D(total)
    return D(s.strip().rstrip("万千kKwW").strip().replace(",", "")) * (
        10000 if s.strip()[-1] in "万wW" else 1000 if s.strip()[-1] in "千kK" else 1
    )


PER = r"(?:个?小时|个月|人天|分钟|月|日|天|时|周|件|个|条|份|字|张|页|集|单|套|次|秒|期|段|年|幅|篇|部|秒钟|千字|百字|款)"
# Keep the multiplier so a two-week fee is never displayed as a weekly fee.
RATE_UNIT = rf"(?P<count>[\d{HAN}零十百千万]{{1,8}})?\s*(?P<unit>{PER})"
RATE_HEAD = re.compile(
    r"(?:(?:按)?每|按|一|单)\s*"
    + RATE_UNIT
    + r"\s*(?:短?视频|字幕|节目|音频|稿件|文案|文档|表格|资料|报表|成片|图片|照片|商品图|海报|翻译|文章|课件|录音|配音|旁白|口播|解说|短片|剪辑|后期|修图|设计|工时)?\s*(?:收费|结算|计算|计费|支付|价格|给|付|报价|费用|预算|[:：])?\s*$"
)
RATE_END = re.compile(r"^\s*(?:[/／]|每|一|按)\s*" + RATE_UNIT)


def detect(text):
    if english_amounts.foreign_amount(text) or english.is_english(text):
        return english_amounts.detect(text)
    # A mapped feed may add a Chinese cue in front of an English amount.
    if re.search(
        r"(?:CNY|RMB|yuan|¥|￥)\s*\d|\d[\s\d,.]{0,20}(?:CNY|RMB|\byuan\b)", text, re.I
    ) and re.search(
        r"\b(?:up to|less than|under|over|at least|below|above|hourly|weekly|monthly|per|each|about|around|maximum|minimum)\b|/\s*[a-z]",
        text,
        re.I,
    ):
        return english_amounts.detect(text)
    original = text
    text = re.sub(
        r"\s+", " ", unicodedata.normalize("NFKC", text.replace("\n", "；")).replace("￥", "¥")
    )
    options = []
    approximate = []
    uncertain = []
    for m in NUM.finditer(text):
        raw = m[0].strip()
        before = re.split(r"[,，。;；\n]", text[max(0, m.start() - 10) : m.start()])[-1]
        after = text[m.end() : m.end() + 12]
        # A Chinese monetary cue can accompany an English time or item rate.
        if re.match(
            r"\s*(?:per\b|each\b|hourly\b|daily\b|weekly\b|monthly\b|yearly\b|/\s*[a-z]|p[./][ahwmdy]\b)",
            after,
            re.I,
        ):
            return english_amounts.unknown("ambiguous", before + raw + after)
        if not (m["cue"] or m["unit"] or m["currency"] or m["cap"] or m["floor"]):
            continue
        if re.search(
            r"美元|美金|港币|港元|韩元|韩币|新币|新加坡元|新元|星币|澳币|加元|台幣|臺幣|新台幣|新台币|泰铢|卢布|英镑|SGD|KRW|TWD|AUD|CAD|GBP|USD|\$|欧元|[英日]镑|日元|日币|EUR|HKD|JPY|澳元|加币|台币|定金|首付|押金|预付款|返点|奖金",
            before + raw + re.split(r"[,，。;；\n]", after)[0].lstrip()[:5],
            re.IGNORECASE,
        ):
            continue
        if re.search(
            r"上次|上回|上一单|之前|曾经|原先|以前|别人|去年|参考价|历史",
            before,
        ) and not re.search(r"本次|这次|现在|当前", before):
            continue
        if not m["cue"] and re.search(
            r"发票|流水|销售额|营业额|营收|利润|货值|客单价|GMV|订单金额|佣金|样例|合计|回款|退款|乙方报价|我的报价|参考价|商家报价|成本|对方给了报价|对方报价|他人报价",
            before + after[:5],
            re.IGNORECASE,
        ):
            continue
        if re.match(r"[a-zA-Z%]", after) and not (m["unit"] or after.startswith("RMB")):
            continue
        if re.search(r"(?:没|无|暂无|没有|不确定|不提供)\s*$", before):
            continue
        if not m["unit"] and re.match(
            r"(?:分钟|小时|个|月|日|天|时|周|件|条|份|字|张|页|集|单|套|次|秒|期|%|年|人|家|万|行|列|笔|台|组|部|册|种|像素|亿)",
            after,
        ):
            continue
        if (
            not m["unit"]
            and not m["currency"]
            and not re.search(r"[万千kKwW]", raw)
            and not (m["cue"] or re.search(r"预算|总价|报酬", before))
        ):
            continue
        lower = bool(m["floor"] or m["end"] in ("以上", "起步", "起"))
        if not m["b"] and (UNPARSED_END.match(after) or UNPARSED_START.search(before)):
            uncertain.append(dict(UNKNOWN, proof=(before + raw + after).strip()[:150]))
            continue
        approx = bool(
            m["end"] in ("左右", "上下")
            or re.search("大概|约|左右|预计", raw)
            or re.search("(?:约|大概|大约|约为|预计为)\\s*$", before)
        )
        if not m["unit"] and re.match(r"(?:多|余|来|几|出头|\d)", after):
            continue
        if re.search(r"[\d./]$", before) or re.match(r"[.]\d|[-~—]\s*\d|\+", after):
            continue
        a = parse_number(m["a"])
        b = parse_number(m["b"]) if m["b"] else a
        if (
            m["b"]
            and m["b"][0] not in HAN
            and m["b"].strip()[-1] in "万千kKwW"
            and m["a"].strip()[-1] not in "万千kKwW"
        ):
            if a >= 100:
                continue
            a *= 10000 if m["b"].strip()[-1] in "万wW" else 1000
        if not (D("0.01") <= a <= b <= 10_000_000):
            continue
        window = re.split(r"[,，。;；\n]", before)[-1] + raw + re.split(r"[,，。;；\n]", after)[0]
        tail = re.split(r"[,，。;；\n]", after)[0]
        per_suffix = (
            re.search(RATE, raw + tail)
            or re.match(r"/\s*(?:项目|部|本|组|张图|视频|课时|小时|稿|幅|段)", tail)
            or re.match(r"(?:一|每)个?(?:视频|成片|图|表|项目|部|稿|段|课时)", tail)
        )
        per_prefix = re.search(
            r"(?:每|按)\s*\d*\s*(?:个?小时|个月|人|分钟|月|日|天|时|周|件|个|条|份|字|张|页|集|单|套|次|秒|期)\s*(?:收费|价格|给|付|报价|[:：])?\s*$|月薪|日薪|时薪|单价|计件|年薪|工资|薪资|年费|月费|日结|小时工",
            before,
        ) or re.search(
            r"一(?:个)?(?:视频|成片|条|张|秒|单|集|件|份|分钟|次|小时|月|天|日|周|期|页)\s*(?:收费|价格|报价|[:：])?\s*$",
            before,
        )
        prefix = re.split(r"[,，。;；\n]", text[max(0, m.start() - 28) : m.start()])[-1]
        head = RATE_HEAD.search(prefix)
        suffix = RATE_END.match(tail)
        if (
            head
            or suffix
            or per_suffix
            or (per_prefix and not re.search("总价|总预算|整单|打包价|总计", raw))
        ):
            salary = re.search("(年|月|日|时)(?:薪|费)|日结", before)
            rate = head or suffix
            base = rate["unit"] if rate else (salary[0][0] if salary else "")
            unit = ((rate["count"] or "") + base) if rate else base
            if head:
                window = head[0] + m[0] + tail
            period = (
                unit
                if base in ("月", "个月", "年", "周", "天", "日", "时", "小时", "个小时", "分钟")
                else ""
            )
            options.append(
                dict(
                    kind="单价",
                    low=None,
                    high=None,
                    proof=window[:110],
                    unit=unit,
                    period=period,
                    amount=float(a),
                    rateHigh=float(b),
                    meaning="周期价" if period else "单价",
                )
            )
            continue
        if re.search(r"分期|尾款|税后|补贴|折扣", window):
            continue
        capped = (
            bool(
                m["cap"]
                or m["end"]
                and re.fullmatch(CAP, m["end"])
                or re.search(CAP + r"\s*$", before)
            )
            and not lower
        )
        if approx and not capped:
            approximate.append(dict(UNKNOWN, kind="近似", amount=float(a), proof=raw))
            continue
        if (
            lower
            and not m["cue"]
            and not m["unit"]
            and not m["currency"]
            and not re.search(CUE, before)
        ):
            continue
        # Store an inclusive lower price in cents so the list filter, quote
        # comparison and conservative rate all reject the excluded boundary.
        extra = {}
        if m["floor"] and re.fullmatch(STRICT_FLOOR, m["floor"]):
            if a >= 10_000_000 or m["b"]:
                continue
            extra["exclusiveLow"] = float(a)
            a += D("0.01")
        options.append(
            dict(
                kind="上限" if capped else "下限" if lower else ("区间" if b != a else "定额"),
                low=None if capped else float(a),
                high=None if lower else float(b),
                proof=raw,
                **extra,
                strict=bool(
                    capped and (m["cap"] or m["end"]) in ("不到", "不足", "低于", "小于", "<")
                ),
            )
        )
    totals = [x for x in options if x["kind"] != "单价"]
    unique = {(x["low"], x["high"]) for x in totals}
    if len(unique) > 1:
        return dict(UNKNOWN, kind="冲突", proof=" / ".join(x["proof"] for x in totals)[:300])
    offer = re.search(
        r"(?:请(?:先|给|提供|你|直接|帮忙)*|欢迎|希望你|能否|麻烦|请问怎么|求|自行|需要你|请报个)报价|请报个价|怎么收费|请出价|报个价",
        text,
    )
    # Identical caps may differ in whether the endpoint is included.
    totals.sort(key=lambda option: not option.get("strict", False))
    result = next(
        iter(totals or options or approximate or uncertain),
        dict(UNKNOWN, kind="请报价", proof=offer[0]) if offer else dict(UNKNOWN),
    )
    if result["proof"] and result["proof"] not in original:
        for line in re.split("[，。；\\n]", original):
            if result["proof"].replace(" ", "") in unicodedata.normalize("NFKC", line).replace(
                " ", ""
            ):
                result["proof"] = line.strip()[:150]
                break
    return result


def budget(raw):
    x = mapping(raw)
    k = x.get("kind")
    require(k in ("下限", "上限", "定额", "区间", "未知", "单价", "请报价"), "请选择预算类型")
    proof = clean(x.get("proof", ""), 300, True)
    if k in ("定额", "区间", "上限", "下限"):
        require(
            not english_amounts.FOREIGN.search(proof),
            "整单预算仅支持人民币，请核实人民币总额及依据",
        )
    lo = number(x.get("low"), 0.01) if k in ("定额", "区间", "下限") else None
    hi = number(x.get("high"), 0.01) if k in ("上限", "区间") else None if k == "下限" else lo
    require(lo is None or hi is None or lo <= hi, "预算下界不能超过上限")
    strict = x.get("strict", False)
    require(type(strict) is bool and (not strict or k == "上限"), "不含端点只适用于预算上限")
    result = dict(kind=k, low=lo, high=hi, proof=proof)
    if strict:
        result["strict"] = True
    return result


def dec(x):
    return D(str(x))


def hours(a):
    return sum(dec(a[k]) for k in ("production", "rework", "acquisition", "meeting"))


def net(price, a):
    return dec(price) * (1 - dec(a["fee"]) / 100) - dec(a["cost"])


def validate_time(x):
    result = {
        k: number(x.get(k), 0.01 if k == "production" else 0, 10000)
        for k in ("production", "rework", "acquisition", "meeting")
    }
    return dict(result, fee=number(x.get("fee"), 0, 99.99), cost=number(x.get("cost")))


def plan(x):
    result = validate_time(mapping(x))
    result.update(
        target=number(x.get("target"), 1, 100000),
        reserve=number(x.get("reserve"), 0, 1000),
    )
    price = x.get("price")
    result.update(
        price=None if price in ("", None) else number(price, 0.01),
        basis=clean(x.get("basis", ""), 280),
    )
    return result


def calculate(a, b, *, brief=False):
    t = hours(a)
    reserve = dec(a["reserve"])
    target = dec(a["target"])
    keep = 1 - dec(a["fee"]) / 100

    def floor(total):
        return int(
            ((target * total + dec(a["cost"])) / keep).to_integral_value(rounding=ROUND_CEILING)
        )

    def sim(price, planned=t):
        if price is None:
            return None
        n = net(price, a)
        # Compare currency at full precision. Rounding capacity before subtracting
        # the work turns a perfect fit at 1.01 h into a false one-minute deficit.
        capacity = max(D(0), n)
        delta = (capacity - target * (planned + reserve)) * 60 / target
        if brief:
            return dict(
                safe=money(n / (planned + reserve)),
                meets=n >= planned * target,
                robust=n >= (planned + reserve) * target,
                balanceSeconds=float(delta * 60),
            )
        limit = int((capacity * 60 / target).to_integral_value(rounding=ROUND_FLOOR))
        return dict(
            net=money(n),
            hourly=money(n / planned),
            safe=money(n / (planned + reserve)),
            meets=n >= planned * target,
            robust=n >= (planned + reserve) * target,
            minutes=limit,
            available=max(0, int((capacity - reserve * target) * 60 / target)),
            capacitySeconds=float(capacity * 3600 / target),
            balanceSeconds=float(delta * 60),
            remaining=max(0, int(delta)),
            gap=max(0, int((-delta).to_integral_value(rounding=ROUND_CEILING))),
            subMinute=bool(0 < abs(delta) < 1),
        )

    def over_cap(value):
        return bool(
            value and b["high"] and (value > b["high"] or b.get("strict") and value == b["high"])
        )

    # Conditional scope changes keep the same reserve and direct costs.
    p = a["price"]
    exceeded = over_cap(p)
    under = bool(p and b["low"] and p < b["low"])
    cap = b["high"]
    if cap and b.get("strict"):
        cap = money(dec(cap) - D("0.01"))
    if brief:
        base = sim(b["low"])
        return dict(
            over=exceeded,
            below=under,
            quote=sim(p),
            conservative=base,
            ceiling=base if cap == b["low"] else sim(cap),
        )

    # Every comparison uses the same decimal arithmetic. The UI never invents a fee
    # or treats a simulated amount as a committed quote.
    def display_floor(total):
        # Keep whole-yuan suggestions, but if that rounding alone would make
        # a feasible budget look impossible, quote the affordable cent floor.
        whole = floor(total)
        if over_cap(whole):
            exact = ((target * total + dec(a["cost"])) / keep).quantize(
                D("0.01"), rounding=ROUND_CEILING
            )
            if not over_cap(float(exact)):
                return float(exact)
        return whole

    visible_floor = display_floor(t + reserve)
    budget_price = b["low"] or cap
    reference = min(max(b["low"] or 0, visible_floor), cap if cap is not None else float("inf"))
    # Show a round-hundred option only in a feasible whole-job range.
    # Never clamp this option to a buyer ceiling or prefill the proposal.
    rounded = None
    if b["low"]:
        threshold = max(dec(b["low"]), dec(visible_floor))
        step = int((threshold / 100).to_integral_value(rounding=ROUND_CEILING)) * 100
        if step <= 10_000_000 and not over_cap(step):
            rounded = step

    comparison = []
    for key, label, value in [
        ("budget", "整单定额" if b["kind"] == "定额" else "预算下界", b["low"]),
        (
            "cap",
            "预算上限" if b["kind"] == "上限" else "预算上界",
            cap if cap != b["low"] else None,
        ),
        ("quote", "个人拟价", p),
        ("rounded", "整百参考", rounded),
        ("floor", "含预留底线", visible_floor),
    ]:
        if value:
            comparison.append(
                dict(
                    key=key,
                    label=label,
                    price=value,
                    fee=money(dec(value) * (1 - keep)),
                    over=over_cap(value),
                    below=bool(b["low"] and value < b["low"]),
                    result=sim(value),
                )
            )
    assumption = p or budget_price or reference
    scenarios = []
    for key, label, production, revision in [
        ("smaller", "取消约定返工", dec(a["production"]), D(0)),
        ("current", "原定范围", dec(a["production"]), dec(a["rework"])),
        ("extra", "增加一小时制作", dec(a["production"]) + 1, dec(a["rework"])),
    ]:
        if (key == "smaller" and not a["rework"]) or production > 10000:
            continue
        total = t + production - dec(a["production"]) + revision - dec(a["rework"])
        need = display_floor(total + reserve)
        scenarios.append(
            dict(
                key=key,
                label=label,
                hours=float(total),
                price=need,
                production=float(production),
                rework=float(revision),
                over=over_cap(need),
                at=assumption,
                result=sim(assumption, total),
            )
        )
    return dict(
        scenarios=scenarios,
        comparison=comparison,
        ceilingPrice=cap,
        hours=float(t),
        plannedSeconds=int(t * 3600),
        reserveSeconds=int(reserve * 3600),
        capped=over_cap(visible_floor),
        displayFloor=visible_floor,
        minimum=floor(t),
        displayMinimum=display_floor(t),
        suggested=floor(t + reserve),
        reference=reference,
        saving=money(dec(visible_floor) - dec(display_floor(t + reserve - dec(a["rework"])))),
        quote=sim(p),
        ceiling=sim(cap),
        conservative=sim(b["low"]),
        over=exceeded,
        below=under,
    )
