"""English brief signals. Preserve the source text and the canonical decision enums."""

import re

# The recognizers do not grant permissions or confirm the buyer. Mixed signals
# remain reviewable. Terms are local constants, never regular expressions from files.
_SELL = re.compile(
    r"\b(?:available for (?:hire|work|projects|freelance)|hire me|open (?:to|for) (?:work|commissions)|"
    r"book (?:me|us) for|(?:dm|message) (?:me |us )?for (?:a )?(?:quote|details|prices?)|let (?:me|us) (?:edit|build|automate|create|design) your|"
    r"looking for (?:a |more )?(?:job|work|clients)|(?:and |also )offer [^.;]{1,18} services|my (?:services?|rates?|portfolio)|"
    r"(?:i|we)\s+(?:can (?:help|build|design|create|edit|do)|(?:provide|offer|sell)\b[^.;\n]{0,28}\bservices?|"
    r"offer|speciali[sz]e in|am available)|contact (?:me|us) for (?:a |your )?(?:quote|rates?|pricing)|"
    r"(?:dm|message) me for (?:rates?|pricing)|i will (?:edit|build|design|create|make|do))\b",
    re.I,
)
_REQUEST = re.compile(
    r"(?:^|[.!?\n]\s*)(?:need|please (?:resize|retouch|translate|convert|write|clean|produce|add|organize|automate|proofread|review|prepare|record|extract|sync|transcribe|remove|format|create)|build|create|develop|edit|design|convert|translate|merge|reconcile|extract|resize|produce|add|write|record|retouch|remove|clean|automate|prepare|make)\b|"
    r"\b(?:i need|we need|(?:my|our|the) (?:team|company|agency|business|studio|project|shop|client|store) needs|^need(?= )|need(?:ing)? (?:an? |some|help|to )|needs? (?:editing|to be|a quote)|"
    r"(?:we|i)(?:['’]d| would) like to (?:commission|hire|outsource)|anyone (?:here )?(?:able|available) to|"
    r"seeking|looking (?:for|to hire)|(?:want|would like) to hire|hiring a freelancer|request for (?:a )?(?:quote|proposal)|"
    r"(?:please |can you )(?:quote|send|help|build|make|merge|reconcile|extract|edit|design|create|provide|develop)|"
    r"(?:can|could|would) (?:anyone|someone|you)|(?:freelancer|editor|developer|help) (?:wanted|needed)|"
    r"need someone|help me|commissioning|outsourc(?:e|ing)|paid project|project budget|fixed budget)\b",
    re.I,
)
_CLOSED = re.compile(
    r"\b(?:already (?:hired|found someone|filled)|(?:project|position|job|role|posting|request|commission|assignment|contract) "
    r"(?:is |has been )?(?:already |now )?(?:closed|filled|cancelled|canceled|awarded)|"
    r"no longer (?:needed|accepting|looking)|(?:bidding|applications?) closed)\b|^\s*\[closed\]",
    re.I,
)
_HIRE = re.compile(
    r"\b(?:full[- ]time|base salary|annual salary|job opening|permanent (?:role|position)|"
    r"employee benefits|paid internship|internship|join our (?:company|team)|"
    r"(?:apply|submit|send) (?:with )?(?:a |your )?(?:resume|cv)|part[- ]time (?:job|role|position))\b",
    re.I,
)
_RISK = re.compile(
    r"\b(?:unlimited (?:free )?(?:changes|edits|revisions)|fake reviews|stolen (?:content|credentials)|"
    r"pay (?:a |an )?(?:deposit|fee) to apply|share your password|unpaid (?:trials?|tests?))\b",
    re.I,
)
_NEGATED = re.compile(
    r"\b(?:no|not|without|don['’]t (?:need|require)|do not (?:need|require)) "
    r"(?:(?:an?|any|looking for) )?(?:"
    r"(?:permanent (?:role|position)|internship)(?: (?:or|and|nor) (?:an? )?(?:permanent (?:role|position)|internship))?|"
    r"unpaid (?:tests?|trials?)|(?:(?:on[- ]site|full[- ]time)(?: (?:work|role|position|employment))? (?:or|and|nor) )?(?:full[- ]time|on[- ]site|unlimited (?:free )?(?:edits|revisions|changes)))\b"
    r"|\b(?:full[- ]time|on[- ]site|unlimited revisions) (?:is |are )?not required\b",
    re.I,
)
REPEAT = re.compile(
    r"\b(?:weekly|monthly|ongoing|recurring|long[- ]term|every (?:week|month))\b", re.I
)


def is_english(text):
    # Ignore our own privacy marker when deciding how to tokenize a brief.
    text = text.replace("[已隐藏]", "")
    return bool(re.search("[a-zA-Z]{2}", text) and not re.search(r"[\u3400-\u9fff]", text))


def context(value):
    return _NEGATED.sub(" ", value)


def signals(body):
    # A seller "looking for clients" is not requesting delivery. Preserve
    # independent outsourcing requests in other clauses for manual review.
    buyer_text = re.sub(
        r"\blooking for (?:a |more )?(?:clients?|work|jobs?)\b(?: who (?:need|want)(?:s)?\b)?",
        " ",
        body,
        flags=re.I,
    )
    return (
        _RISK.search(body),
        _CLOSED.search(body),
        _HIRE.search(body),
        _SELL.search(body),
        _REQUEST.search(buyer_text),
    )


_NAMES = {
    "sheets": r"excel|workbooks?|worksheets?|spreadsheets?|google sheets|(?:python|apps?|vba|automation|office|powershell) scripts?|csv (?:cleaning|cleanup|automation|merge)|reconcil(?:e|ing|iation)|automation script|vba|xlsx|wps|rpa",
    "report": r"(?:(?:automated|weekly|monthly|daily|sales|business|financial|power bi) ){1,4}(?:charts?|report(?:s|ing)?)|dashboards?|data visuali[sz]ations?|power bi",
    "document": r"pdfs?|ocr|document extraction|(?:extract|parse) (?:fields|invoices|contracts|data)|invoice parsing",
    "video": r"(?:short[- ]form |social |product )?video (?:post[- ]production|edit(?:ing|or|s)?|production)|(?:edit(?:ing)?|cut|produce|trim) (?:\d+ |one |two |three |four |five |six |seven |eight |nine |ten |an? |these |short |product |my |this |the |our |promo |training |youtube |interview ){0,5}(?:videos?|clips?|reels?|footage)|reels?|short videos?|video clips?",
    "image": r"(?:product|ecommerce|e-commerce|catalog|batch|retouch|resize) (?:images?|photos?|pictures?)|(?:photo|image) (?:retouching|processing|resizing|editing)|remove (?:the )?backgrounds?|background removal",
    "subtitle": r"subtitl(?:e[ds]?|ing)|captions?|captioning|closed captions?|srt|vtt|video translation|translat(?:e|ing) (?:the )?videos?",
    "training": r"training (?:material[s]?|slides|decks?|manuals?|courses?|content|presentation)|help cent(?:er|re)|user guides?|onboarding (?:materials?|guides?)|knowledge base articles?|sops?",
    "tutorial": r"screen (?:recording|capture)|screencasts?|(?:(?:software|video|product|app|how-to) )?tutorials?|(?:product|software|app) (?:demo|walkthrough)s?",
    "mini": r"(?:wechat |weixin )?mini[- ]?(?:program|app)s?",
    "ai": r"ai[- ](?:applications?|apps?|workflows?|agents?|chatbots?|assistants?|tools?|development)|chatbots?|llms?|rag|dify|coze|n8n|retrieval[- ]augmented generation",
}
_PATTERNS = {
    sid: re.compile(r"(?<![a-z])(?:" + phrase + r")(?![a-z])", re.I)
    for sid, phrase in _NAMES.items()
}
_BACKGROUND = re.compile(
    r"\b(?:already have|have an? existing|existing|without|do not (?:need|want)|don['’]t (?:need|want)|"
    r"no need (?:for|to)|no|not|excluding|supply|provide|provided|provide the|based on|using|use (?:my|our|the))\b[^,.;]{0,24}$",
    re.I,
)
_DIRECT = re.compile(
    r"\b(?:make|deliver|produce|develop|design|build|write|create|prepare|generate|turn into|edit|add|"
    r"need|want|looking for|seeking|into|output|to create|extract|convert to|automate)\b[^,.;]{0,24}$",
    re.I,
)


def service_hits(key, spec, text):
    pattern = _PATTERNS.get(key)
    if not pattern:
        terms = spec.get("words")
        pattern = re.compile(
            "|".join(re.escape(t) for t in terms) if terms else spec["match"], re.I
        )
    found = []
    weight = 0
    skipped = False
    for match in pattern.finditer(text):
        left = text[max(0, match.start() - 90) : match.start()]
        right = text[match.end() : match.end() + 65]
        prefix = re.split(r"[,;.!?\n]|\b(?:but|instead|then)\b", left, flags=re.I)[-1]
        material = _BACKGROUND.search(prefix)
        output = _DIRECT.search(prefix)
        if (
            (material and (not output or output.start() <= material.start()))
            or re.match(
                r"(?: (?:is|are))? (?:not (?:needed|required)|already (?:done|available)|for reference|provided|supplied|only as input)",
                right,
                re.I,
            )
            or (
                re.search(r"\b(?:from|use|turn|convert|using)\b", prefix, re.I)
                and re.search(
                    r"\b(?:into|to (?:produce|generate|make|create|build))\b", right, re.I
                )
            )
        ):
            skipped = True
            continue
        # "from Excel", "for our help center" and "existing subtitles"
        # describe source or destination context, not a second deliverable.
        if re.search(
            r"\bfrom (?:an? |our |the |my |existing |raw |their ){0,4}$", prefix, re.I
        ) or (
            key == "training"
            and re.search(r"\bfor (?:an? |our |the |my ){0,2}$", prefix, re.I)
            and re.search(r"chatbot|agent", prefix, re.I)
        ):
            skipped = True
            continue
        if key == "sheets" and re.match(r" (?:dashboards?|reports?|charts?)\b", right, re.I):
            skipped = True
            continue
        if (
            key == "video"
            and re.search(
                r"\b(?:add|edit|make|translate|correct|sync) (?:the )?(?:subtitles?|captions?)",
                right,
                re.I,
            )
            and re.search(r"\beditor$", match[0], re.I)
        ):
            skipped = True
            continue
        direct = output or re.match(r"\s+(?:needed|wanted|required)\b", right, re.I)
        # A file format can describe input. A named output is stronger than an
        # incidental mention of a spreadsheet, a PDF or an existing automation.
        if key in ("sheets", "document") and re.match(
            r" (?:files?|data|sheets?|workbooks?)\b", right, re.I
        ):
            direct = False
        weight = max(weight, 2 if direct else 1)
        if match[0] not in found:
            found.append(match[0])
    return found, weight, skipped


UNCERTAIN = re.compile(
    r"\b(?:tbd|tbc|pending|unknown|unverified|unconfirmed|not yet|undecided|unsure|"
    r"to be (?:determined|agreed|confirmed)|not (?:sure|clear|confirmed|agreed|verified|tested|available)|"
    r"awaiting (?:permission|approval|confirmation)|no evidence)\b|^\s*(?:n/?a|none|nil|tba|todo|null)\s*$",
    re.I,
)
NEGATIVE = {
    "rights": re.compile(
        r"\b(?:denied|rejected|unauthori[sz]ed|no (?:permission|rights|consent|licen[cs]e|authori[sz]ation)|not (?:permitted|allowed|authori[sz]ed|approved|granted)|without (?:consent|permission))\b",
        re.I,
    ),
    "pilot": re.compile(
        r"\b(?:failed|failure|unsuccessful|cannot (?:deliver|run)|did not (?:work|pass)|not (?:passed|working)|didn['’]t (?:work|pass))\b",
        re.I,
    ),
    "accept": re.compile(
        r"\b(?:rejected|refused|unacceptable|not accepted|did not accept|no agreement|unlimited (?:revisions|edits|changes))\b",
        re.I,
    ),
}
