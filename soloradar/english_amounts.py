"""Parse explicit CNY amounts in English. No exchange rates or assumed project units."""

import re
from decimal import Decimal as D

_CURRENCY = r"(?:CNY|RMB|CN¥|[¥￥]|yuan|renminbi)"
_NUMBER = r"(?:\d{1,3}(?:,\d{3}){1,3}|\d{1,9})(?:\.\d{1,2})?(?:\s?[kK](?![a-z]))?"
_AMOUNT = re.compile(
    rf"(?<![a-z0-9])(?<!\d[.,])(?P<lead>{_CURRENCY})?\s{{0,3}}(?P<low>{_NUMBER})"
    rf"(?:\s{{0,3}}{_CURRENCY}(?!\s{{0,3}}\d))?(?:\s{{0,3}}(?:[–—~\-]|to|through|and)\s{{0,3}}"
    rf"(?:{_CURRENCY}\s{{0,3}})?(?P<high>{_NUMBER}))?(?:\s{{0,3}}{_CURRENCY}(?!\s{{0,3}}\d))?"
    r"(?![a-z0-9]|[.,]\d)",
    re.I,
)
_HAS_CNY = re.compile(_CURRENCY, re.I)
FOREIGN = re.compile(
    r"[$€£₹₩₽₺₫฿]|美元|美金|港币|港元|新币|新加坡元|欧元|英镑|日元|日币|日圓|韩元|澳币|加元|新台币|新台幣|(?<![a-z])(?:USD|CAD|NZD|AUD|SGD|HKD|JPY|KRW|GBP|EUR|INR|TWD|MXN|RUB|CHF|"
    r"AED|USDT|USDC|BTC|THB|BRL|PHP(?!\s+(?:developer|engineer|app|development|script|program|code|framework|backend|website)\b)|PKR|IDR|MYR|VND|dollars?|pounds?|euros?|rupees?|yen)(?![a-z])",
    re.I,
)
_QUOTE = re.compile(
    r"\b(?:please quote|quote (?:me|us|for|needed|requested)|how much (?:would|do|will)|"
    r"(?:request|send|provide|give|submit|share|need|want)(?: (?:me|us|your|an?|cost|for|price|total|project|fixed|full)){0,5} (?:quotes?|pricing|estimate|proposal|rates?)|"
    r"what (?:is|are) your (?:rates?|prices?|fees?))\b",
    re.I,
)
_HEAD = re.compile(
    r"(?<![a-z])(?P<word>no greater than|no more than|no higher than|not (?:to )?exceed(?:ing)?|cannot exceed|at most|"
    r"(?:cannot|can['’]t|can not|won['’]t|will not|must not) (?:go |spend |pay )?(?:above|over|beyond|exceed|more than|higher than)|"
    r"up to|capped at|not over|not above|not more than|limit of|(?:budget )?(?:ceiling|cap|maximum|max\.?)(?: of| is)?|within|under|below|less than|"
    r"no less than|not less than|(?:at least|minimum|min)(?: of)?|starting (?:at|from)|from|"
    r"above|over|more than|about|approx(?:imately)?\.?|around|roughly|estimated(?: at)?|between|<=|>=|[≤≥<>~])"
    r"(?: (?:a |the )?(?:total |project |fixed )?(?:budget|price|fee|spend|spending|payment|cost)(?: for (?:the |this )?(?:whole |entire )?(?:project|job|task))?(?: of| is)?)?\s*[:=]?\s*$",
    re.I,
)
_TAIL = re.compile(
    r"^\s*\(?(?:(?:is|would be) (?:our |my |the )?(?:absolute |total )?)?(?P<word>maximum|max|ceiling|cap|or less|or lower|minimum|min|or more|and up|or above|or below|tops|approx(?:imately)?|ish|\+)(?![a-z])",
    re.I,
)
_TIME = r"(?:hours?|hrs?|h|weeks?|wks?|days?|months?|mos?|years?|yrs?|minutes?|mins?)"
_UNIT = rf"(?:{_TIME}|items?|videos?|clips?|episodes?|workbooks?|spreadsheets?|(?:audio |video )?files?|photos?|images?|pages?|words?|tasks?|units?|pieces?|slides?|reports?|orders?|batches|batch|seconds?|deliverables?|songs?|articles?|designs?|products?|records?|rows?|reels?|tracks?|projects?|jobs?|accounts?|invoices?|stores?|posters?|posts?|logos?|websites?)"
_UNIT_TEXT = (
    rf"(?P<unit>(?:(?:\d{{1,3}}(?:,\d{{3}}){{1,2}}|\d{{1,6}}k?)[ -]*)?"
    rf"(?:(?:finished|completed|billable|source|target|approved|delivered|edited|final) )?"
    rf"(?:(?:seconds?|minutes?)[ -](?:reels?|videos?|clips?)|product listings?|landing pages?|skus?|sheets?|graphics?|{_UNIT}))(?![a-z])"
)
_RATE_AFTER = re.compile(
    r"^\s*[(\[]?\s*(?:(?:/|p\s*/|per\b|an?\b|(?:for\s+)?(?:each|every)\b)\s*"
    + _UNIT_TEXT
    + r"|(?P<adverb>hourly|daily|weekly|monthly|yearly|annually|each|apiece)\b)",
    re.I,
)
_RATE_BEFORE = re.compile(
    r"(?:\bper[- ]|\beach |/)\s*"
    + _UNIT_TEXT
    + r"(?: (?:fee|price|rate|budget|is|of)){0,3}\s*[:=]?\s*$",
    re.I,
)
# These describe payment frequency. Keep the wording when a term like
# "biweekly" could mean either twice a week or every other week.
_RECURRING = (
    r"(?:bi[- ]?(?:weekly|monthly)|fortnightly|semi[- ]?(?:monthly|annual(?:ly)?)|quarterly)"
)
_PERIOD = re.compile(
    r"\b(hourly|daily|weekly|monthly|yearly|annual)\s*(?:fee|rate|budget|pay|salary|price|retainer)?(?:\s+(?:is|of))?\s*[:=]?\s*$",
    re.I,
)
_NON_BUDGET = re.compile(
    r"(?:deposit|bonus|last (?:time|year|month|week|project)|previous(?:ly)?(?: quote| payment| budget)?|refund|advance|down payment|commission|"
    r"(?:(?:we|I|they) (?:have )?)?(?:already |previously )?paid|(?:sales |invoice |bank |cash )?ledger|"
    r"sample|transaction|sales|revenue|invoice|balance|(?:my|their) (?:rate|quote)|direct costs?|tax|earnings?)"
    r"(?: (?:amount|was|of|is|totals?|worth|budget|payment|price|in)){0,4}\s*[:=]?\s*$",
    re.I,
)
_RATE_LABEL = re.compile(
    r"\b(?:unit (?:price|rate)|rate|retainer|salary)(?: (?:is|of))?\s*[:=]?\s*$", re.I
)
_CAP_WORDS = {"under", "less than", "below", "<"}
_OVER_WORDS = {"more than", "above", "over", ">"}
_FLOORS = _OVER_WORDS | {
    "at least",
    "at least of",
    "minimum",
    "min",
    "minimum of",
    "min of",
    "from",
    "starting from",
    "starting at",
    "no less than",
    "not less than",
    "or more",
    "and up",
    "or above",
    "+",
    ">=",
    "≥",
}
_ROUGH = {
    "about",
    "roughly",
    "estimated",
    "estimated at",
    "approx",
    "approximately",
    "around",
    "~",
    "ish",
}
_PERIOD_NAMES = {
    "hourly": "hour",
    "daily": "day",
    "weekly": "week",
    "monthly": "month",
    "yearly": "year",
    "annual": "year",
    "annually": "year",
}


def foreign_amount(text):
    """A currency next to an amount, as distinct from a deliverable about currency."""
    return any(
        re.search(r"\d\s*$", text[max(0, m.start() - 8) : m.start()])
        or re.match(r"\s*[:=]?\s*[-+]?\s*\d", text[m.end() : m.end() + 12])
        for m in FOREIGN.finditer(text)
    )


def unknown(reason="", proof=""):
    base = dict(kind="未知", low=None, high=None, proof=proof.strip()[:160])
    if reason:
        base["unpriced"] = reason
    return base


def _decimal(text):
    token = text.casefold().replace(",", "").replace(" ", "")
    return D(token.rstrip("k")) * (1000 if token.endswith("k") else 1)


def _unit(left, right):
    # Treat even project-based rates conservatively: multiple projects may
    # be included in one request. Codes here represent billing periods.
    abbr = re.match(r"^\s*(?:p\.?\s*(?:[./-]\s*)?)([ahdmwy])\.?(?![a-z])", right, re.I)
    if abbr:
        return (
            {"a": "year", "h": "hour", "d": "day", "m": "month", "w": "week", "y": "year"}[
                abbr[1].lower()
            ],
            0,
            abbr.end(),
        )
    every = re.match(
        r"^\s*every\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+("
        + _TIME
        + r")\b",
        right,
        re.I,
    )
    if every:
        count = (
            "one two three four five six seven eight nine ten eleven twelve".split().index(
                every[1].lower()
            )
            + 1
        )
        return f"{count} {every[2].lower()}", 0, every.end()
    for expression, value, before in (
        (rf"^\s*(?:on a )?({_RECURRING})\b", right, False),
        (
            rf"\b({_RECURRING})\s*(?:fee|rate|budget|pay|salary|price|retainer)?(?:\s+(?:is|of))?\s*[:=]?\s*$",
            left,
            True,
        ),
    ):
        if cadence := re.search(expression, value, re.I):
            return (
                cadence[1].lower(),
                len(cadence[0]) if before else 0,
                0 if before else len(cadence[0]),
            )
    end = _RATE_AFTER.match(right)
    start = _RATE_BEFORE.search(left)
    period = _PERIOD.search(left)
    if end and end["unit"]:
        return end["unit"], 0, end.end()
    if end:
        word = end["adverb"].lower()
        return _PERIOD_NAMES.get(word, word), 0, end.end()
    if start:
        return start["unit"], len(start[0]), 0
    if period:
        return _PERIOD_NAMES[period[1].lower()], len(period[0]), 0
    if re.match(
        r"^\s*[(\[]?\s*(?:/|per\b|(?:for\s+)?(?:each|every)\b)", right, re.I
    ) or _RATE_LABEL.search(left):
        return "unit", 0, 0
    return "", 0, 0


def detect(text):
    """Recognize a quote request even when the brief does not state a price."""
    foreign = FOREIGN.search(text)
    if foreign and re.search(r"\d", text):
        return unknown("currency", text[max(0, foreign.start() - 40) : foreign.end() + 45])
    options = []
    for amount in _AMOUNT.finditer(text):
        if not _HAS_CNY.search(amount[0]):
            continue
        left = text[max(0, amount.start() - 90) : amount.start()]
        right = text[amount.end() : amount.end() + 80]
        if _NON_BUDGET.search(left) or re.match(
            r"\s*(?:(?:has been |was |already |had been |is already )(?:already )?paid|deposit|bonus|down payment|refund|in sales|advance|upfront|commission|per diem)\b",
            right,
            re.I,
        ):
            continue
        if re.match(r"^\s*\(\s*\d+(?:\.\d+)?%\s+(?:deposit|advance|down payment)\b", right, re.I):
            # A parenthesized deposit could describe either the project or this payment.
            return unknown("ambiguous", amount[0] + right[:28])
        if re.search(
            r"\b(?:instal+ments?|payments?|milestones?|deposits?|advances?) (?:of|at)\s*$",
            left,
            re.I,
        ) or re.match(
            r"\s*(?:split|divided|shared) (?:between|among|across|by|with)\b", right, re.I
        ):
            return unknown("ambiguous", left[-32:] + amount[0] + right[:42])
        if re.search(r"(?:[\d,.]\s*(?:-|–|to)|minus|no budget|was)\s*$", left, re.I) or re.match(
            r"^\s*(?:[~–—-]|to\b)\s*(?:[\d¥$]|CNY|RMB)", right, re.I
        ):
            return unknown("ambiguous", amount[0])
        if re.match(
            r"^\s*(?:million\b|thousand\b|billion\b|mn\b|bn\b|lakh\b|crore\b|percent\b|%|[万千])",
            right,
            re.I,
        ):
            return unknown("ambiguous", amount[0])
        if re.search(
            r"(?<!\w)[-−]\s*$|\b(?:not|instead of|excluding|was quoted|previous quote|excluding tax of|(?:will not|won['’]t|cannot|can['’]t|do not|don['’]t) (?:accept|offer|pay|spend))\s*$",
            left,
            re.I,
        ):
            return unknown("ambiguous", amount[0])
        if re.match(r"^\s*(?:or|versus|vs\.?)\s+\d", right, re.I) or re.search(
            r"\d\s+(?:or|versus|vs\.?)\s*$", left, re.I
        ):
            return dict(unknown(proof=left[-26:] + amount[0] + right[:26]), kind="冲突")
        head = _HEAD.search(left)
        tail = _TAIL.match(right)
        word = head or tail
        limit = word["word"].lower().rstrip(".") if word else ""
        a, b = _decimal(amount["low"]), _decimal(amount["high"] or amount["low"])
        high = amount["high"]
        amount_end = amount.end()
        if high and limit != "between" and (separator := re.search(r"\band\b", amount[0], re.I)):
            first = amount[0][: separator.start()].rstrip()
            if not (
                _HAS_CNY.search(first)
                and not _HAS_CNY.search(amount[0][separator.end() :])
                and re.match(
                    r"\s+(?:files?|revisions?|hours?|days?|weeks?|pages?|edits?|clips?|images?|videos?|reports?|rounds?|changes?|deliverables?|reviews?)\b",
                    right,
                    re.I,
                )
            ):
                return dict(unknown(proof=amount[0]), kind="冲突")
            # A count following "and" does not turn the fee into a range.
            high, b, tail, amount_end = None, a, None, amount.start() + len(first)
            limit = head["word"].lower().rstrip(".") if head else ""
        if head and tail:
            # Do not promote contradictory bounds into a usable project floor.
            other = tail["word"].lower()
            if (other in _FLOORS) != (limit in _FLOORS) or (other in _ROUGH) != (limit in _ROUGH):
                return unknown("ambiguous", head[0] + amount[0] + tail[0])
        if high and "k" in high.lower() and "k" not in amount["low"].lower():
            if a >= 100:
                return unknown("ambiguous", amount[0])
            a *= 1000
        if not D("0.01") <= a <= b <= 10_000_000 or any(
            v != v.quantize(D("0.01")) for v in (a, b)
        ):
            return unknown("ambiguous", amount[0])
        start = amount.start() - (len(head[0]) if head else 0)
        stop = amount_end + (len(tail[0]) if tail else 0)
        unit, extra, more = _unit(text[max(0, start - 75) : start], text[stop : stop + 65])
        proof = text[start - extra : stop + more].strip()[:160]
        if unit:
            if (
                unit != "unit"
                and more
                and text[stop : stop + more].lstrip().startswith(("(", "["))
                and text[stop + more : stop + more + 1] in (")", "]")
            ):
                proof = text[start - extra : stop + more + 1].strip()[:160]
            period = (
                unit
                if re.fullmatch(r"(?:\d+\s*)?" + _TIME + "|" + _RECURRING, unit, re.I)
                else ""
            )
            result = dict(
                unknown(proof=proof),
                kind="单价",
                unit=unit,
                period=period,
                amount=float(a),
                rateHigh=float(b),
                meaning="周期价" if period else "单价",
            )
        elif limit in _ROUGH:
            result = dict(unknown(proof=proof), kind="近似", amount=float(a))
        elif high:
            if limit not in ("", "between", "from"):
                return unknown("ambiguous", proof)
            result = dict(
                kind="区间" if a != b else "定额",
                low=float(a),
                high=float(b),
                proof=proof,
                strict=False,
            )
        elif limit == "between":
            return unknown("ambiguous", proof)
        elif limit in _FLOORS:
            result = dict(unknown(proof=proof), kind="下限", low=float(a), strict=False)
            if limit in _OVER_WORDS:
                if a >= 10_000_000:
                    return unknown("ambiguous", proof)
                result.update(low=float(a + D("0.01")), exclusiveLow=float(a))
        elif limit:
            result = dict(
                unknown(proof=proof), kind="上限", high=float(a), strict=limit in _CAP_WORDS
            )
        else:
            result = dict(kind="定额", low=float(a), high=float(a), strict=False, proof=proof)
        options.append(result)
    if (
        len(
            {
                (
                    r["kind"],
                    r["low"],
                    r["high"],
                    r.get("amount"),
                    r.get("unit"),
                    r.get("rateHigh"),
                )
                for r in options
            }
        )
        > 1
    ):
        return dict(unknown(proof=" / ".join(r["proof"] for r in options)), kind="冲突")
    if options:
        return max(options, key=lambda r: r.get("strict", False))
    offer = _QUOTE.search(text)
    bare = re.search(
        r"\b(?:budget|price|pay)\s*(?:of|is|:)?\s*(?:up to |under |about )?[\d,.]+", text, re.I
    )
    if bare:
        return unknown("unspecified", bare[0])
    if offer:
        return dict(unknown(proof=offer[0]), kind="请报价")
    return unknown()
