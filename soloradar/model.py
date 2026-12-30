"""Shared validation, privacy filtering and editable delivery catalog."""

import json
import math
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from hashlib import sha256
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).parent
CN = timezone(timedelta(hours=8))


def now():
    return datetime.now(CN).replace(microsecond=0)


def stamp():
    return now().isoformat()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def mapping(v):
    require(isinstance(v, dict), "需要 JSON 对象")
    return v


def number(v, lo=0, hi=10_000_000, places=2):
    require(
        type(v) in (int, float)
        and lo <= v <= hi
        and math.isfinite(v)
        and Decimal(str(v)).normalize().as_tuple().exponent >= -places,
        f"请填写 {lo} 至 {hi} 的数字，最多 {places} 位小数",
    )
    return v


def money(v):
    return float(Decimal(str(v)).quantize(Decimal("0.01"), rounding="ROUND_HALF_UP"))


def digest(s):
    return sha256(s.encode()).hexdigest()


# Start each email match at a boundary. Long notes with no @ otherwise
# cause repeated scans of the same characters during the history check.
_LEGACY_CONTACT = re.compile(
    r"(?:https?://|www\.)[^\s，。；！？]+|(?<![\w.+-])[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|"
    r"(?<!\d)(?:\+?86[- ]?)?1[3-9]\d(?:[ -]?\d){8}(?!\d)|"
    r"(?:微信号?|VX|V信|WeChat|QQ|电话|手机号|联系我)\s*[:：=]?\s*[a-z0-9._+\-]{4,}|"
    r"(?:xsec_token|access_token|api[_-]?key|password|cookie|authorization|bearer|密码)\s*[:=： ]+[^\n，。；]+|"
    r"\b(?:sk-[a-z0-9_-]{12,}|gh[pousr]_[a-z0-9_]{12,})\b",
    re.IGNORECASE,
)
# Retain the old matcher above only for reconstructing pre-0.7 identities.
# Require a labelled handle. wx.login, wx.request and WX SDK are product terms.
_CONTACT_08 = re.compile(
    _LEGACY_CONTACT.pattern + r"|(?<![a-z0-9_])(?:wx|ｗｘ)(?:号)?"
    r"(?:[ \t]*(?:为|是|[：:=])[ \t]*|[ \t]+(?!(?:sdk|api)(?![a-z0-9_])))"
    r"[a-z0-9ａ-ｚ０-９][a-z0-9ａ-ｚ０-９._+\-＿－]{2,}"
    r"|(?<![a-z0-9_])wxid_[a-z0-9_\-]{3,}",
    re.IGNORECASE,
)


CONTACT = re.compile(
    _CONTACT_08.pattern.replace(
        "WeChat|QQ",
        r"WeChat(?!\s*[:：=]?\s*(?:Mini[- ]?(?:Program|App)|Pay|Official Account|API|SDK|Login)\b)|QQ",
    ),
    re.I,
)


def previous_clean(s, cap):
    """In-memory v0.7/v0.8 lookup. Never return these values to a client."""
    from .intake import scrub

    return scrub(_plain(s, cap), previous=True)


def _plain(s, cap):
    require(isinstance(s, str) and not re.search(r"[\ud800-\udfff]", s), "文本编码无效")
    require(isinstance(s, str) and len(s) <= cap, f"文本应在 {cap} 字以内")
    s = re.sub(r"[\x00-\x08\x0b-\x1f\u202a-\u202e\u2066-\u2069]", "", s).strip()
    return s


def legacy_clean(s, cap):
    """Reconstruct a pre-0.7 identity in memory only, never a stored or displayed value."""
    return _LEGACY_CONTACT.sub("[已隐藏]", _plain(s, cap))


def clean(s, cap=4000, required=False):
    from .intake import scrub

    s = scrub(_plain(s, cap))
    require(
        not required or s.replace("[已隐藏]", "").replace("[Hidden]", "").strip(),
        "请补充可核实的脱敏内容",
    )
    return s


def default_port_urls(url):
    """Canonical and pre-0.5 spellings of a validated project URL.

    The input already has a validated hostname and no query or fragment.
    Preserve protocol, nondefault ports and the exact escaped path.
    """
    scheme, _, address = url.partition("://")
    suffix = {"http": ":80", "https": ":443"}.get(scheme)
    host, sep, path = address.partition("/")
    if not suffix or ":" in host and not host.endswith(suffix):
        return url, url
    base = scheme + "://" + host.removesuffix(suffix)
    return base + sep + path, base + suffix + sep + path


def link(raw):
    require(isinstance(raw, str) and len(raw) <= 4096, "请检查原帖链接")
    if not raw.strip():
        return ""
    u = urlsplit(raw.strip())
    host = (u.hostname or "").lower()
    require(
        u.scheme in ("http", "https")
        and not u.username
        and not u.password
        and re.fullmatch(r"[a-z0-9.-]+", host),
        "仅支持不含身份信息的 HTTP(S) 链接",
    )
    from .intake import scrub

    path = unquote(u.path)
    require(
        scrub(path) == path
        and not re.search(
            r"[\x00-\x20\\]|(?:^|/)(?:tokens?|reset-password|invite|oauth|auth)(?:/|$)",
            path,
            re.IGNORECASE,
        ),
        "链接路径可能包含隐私信息，请移除后重试",
    )
    normalized = (
        f"{u.scheme}://{host}"
        + (f":{u.port}" if u.port is not None else "")
        + quote(path.rstrip("/"), safe="/-._~:@")
    )
    return default_port_urls(normalized)[0]


def timestamp(value):
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    require(dt.tzinfo is not None, "时间必须注明时区")
    return dt.astimezone(CN).replace(microsecond=0)


def untrusted_date(s):
    if not s:
        return ""
    require(isinstance(s, str), "时间必须为文本")
    dt = timestamp(s)
    require(dt <= now(), "首发时间晚于当前时间")
    return dt.isoformat()


def catalog():
    rows = json.loads((ROOT / "services.json").read_text(encoding="utf8"))
    out = {}
    for r in rows:
        key = r["id"]
        require(
            re.fullmatch("[a-z][a-z0-9_]{0,31}", key) and key not in out,
            "无效或重复的服务编号",
        )
        for f in ("match", "niches"):
            re.compile(r[f], re.IGNORECASE)
        for f in ("name", "tools", "question", "accept"):
            clean(r[f], 200, True)
        for f in ("production", "rework", "cost"):
            number(r[f])
        out[key] = r
    return out


CAT = catalog()
DEFAULT = dict(
    target=200,
    fee=10,
    reserve=1,
    acquisition=0.5,
    meeting=0.5,
    auto=True,
    skills={},
    configured=False,
    v=0,
)


def profile(raw, services=CAT):
    mapping(raw)
    result = dict(configured=True)
    for f, lo, hi in (
        ("target", 1, 100000),
        ("fee", 0, 99.99),
        ("reserve", 0, 1000),
        ("acquisition", 0, 1000),
        ("meeting", 0, 1000),
    ):
        result[f] = number(raw.get(f, DEFAULT[f]), lo, hi)
    require(type(raw.get("auto", True)) == bool, "请确认是否校准")
    result["auto"] = raw.get("auto", True)
    skills = {}
    for k, v in mapping(raw.get("skills", {})).items():
        require(k in services, "请先选择目录中的服务")
        x = mapping(v)
        status = x.get("status", "可尝试")
        require(status in ("可尝试", "已实测"), "样件状态无效")
        if status == "已实测":
            require(
                not re.search(
                    r"未验证|未实测|待实测|尚未|没有样件|假设|试做失败|待验证|^无$|^未知$",
                    clean(x.get("sample", ""), 350, True),
                ),
                "请写明已验证的结果，尚未验证请选择可尝试",
            )
        skills[k] = dict(
            status=status,
            tools=clean(x.get("tools", services[k]["tools"]), 200, True),
            sample=clean(x.get("sample", ""), 350, status == "已实测"),
        )
    require(skills, "请至少选择一项愿意承接的服务")
    return dict(result, skills=skills)
