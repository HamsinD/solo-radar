"""Public feed adapters. Read one response, never page links or evaluate expressions."""

import json
import re
from datetime import datetime
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qsl, quote, unquote, urljoin, urlsplit
from xml.etree import ElementTree as ET

from .. import intent, network, pricing, settings
from ..english import is_english
from ..model import CN, clean, require, timestamp
from .sources import plain
from .types import Source, denied


def walk(value, path):
    if not path:
        return value
    for part in path.split("."):
        if isinstance(value, dict):
            value = value.get(part)
        elif isinstance(value, list) and part.isdigit() and int(part) < len(value):
            value = value[int(part)]
        else:
            return None
    return value


def as_date(raw):
    if isinstance(raw, int) or isinstance(raw, str) and re.fullmatch(r"\d{10}|\d{13}", raw):
        v = int(raw)
        return datetime.fromtimestamp(v / 1000 if v > 100_000_000_000 else v, CN).isoformat()
    require(isinstance(raw, str) and len(raw) <= 100, "首发时间格式无效")
    try:
        return timestamp(raw).isoformat()
    except ValueError:
        dt = parsedate_to_datetime(raw)
        require(dt.tzinfo is not None, "请使用含时区的首发时间")
        return dt.isoformat()


_CNY = {"cny", "rmb", "yuan", "renminbi", "人民币", "元", "¥", "￥"}
_CURRENCY_KEYS = {"currency", "currencycode", "budgetcurrency", "pricecurrency", "salarycurrency"}
_UNIT_KEYS = {
    "billingunit",
    "budgetunit",
    "priceunit",
    "payunit",
    "payperiod",
    "ratetype",
    "rateunit",
    "budgettype",
    "billingperiod",
    "pricingtype",
    "paymenttype",
    "salaryperiod",
    "priceperiod",
}
_TOTALS = {
    "total",
    "project",
    "fixed",
    "fixedprice",
    "fixedcost",
    "lumpsum",
    "onetime",
    "onetimefee",
    "projecttotal",
    "projectfee",
    "fixedbudget",
    "flat",
    "flatfee",
    "整单",
    "一次性",
    "固定总价",
    "人民币",
    "元",
    "cny",
    "rmb",
}


def contradicts_total(data, *, nested=False):
    """A mapping explicitly selects a CNY total. Source metadata can veto that claim."""
    if not isinstance(data, dict):
        return False
    for raw, value in data.items():
        if value is None:
            continue
        key = str(raw).casefold().replace("_", "").replace("-", "")
        if key in _CURRENCY_KEYS and str(value).strip().casefold() not in _CNY:
            return True
        if key in _UNIT_KEYS or (nested and key in ("unit", "period", "model", "type")):
            if re.sub(r"[ _-]", "", str(value).casefold()) not in _TOTALS:
                return True
    return False


def entries(raw, config):
    require(isinstance(raw, str) and len(raw.encode()) <= 2_000_000, "单页响应过大")
    if config["kind"] == "json":
        root = json.loads(raw)
        require(not denied(root), "来源提示受限，已停止")
        fields = config["fields"]
        rows = walk(root, fields["items"])
        require(isinstance(rows, list), "找不到列表，请核对列表路径")
        for item in rows:
            selected = {
                key: walk(item, path) for key, path in fields.items() if path and key != "items"
            }
            # A budget mapping asserts a CNY project total. A source can still
            # contradict this via ISO currency metadata, including a sibling of
            # nested price.amount. Never silently convert such a record.
            if "budget" in selected and isinstance(item, dict):
                parent = walk(item, fields["budget"].rpartition(".")[0])
                if contradicts_total(item) or (
                    parent is not item and contradicts_total(parent, nested=True)
                ):
                    selected["unverifiedBudget"] = True
            yield selected
    else:
        require(
            not re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", raw, re.I), "不支持声明外部内容的订阅"
        )
        root = ET.fromstring(raw)
        if root.tag.split("}")[-1] == "feed":
            for row in root.findall("{*}entry"):
                yield dict(
                    title=row.findtext("{*}title"),
                    url=next(
                        (
                            link.get("href")
                            for link in row.findall("{*}link")
                            if link.get("rel", "alternate") == "alternate"
                        ),
                        None,
                    ),
                    text=row.findtext("{*}content") or row.findtext("{*}summary"),
                    published=row.findtext("{*}published"),
                )
        else:
            channel = root.find("{*}channel")
            require(root.tag.split("}")[-1] == "rss" and channel is not None, "未识别订阅源")
            for row in channel.findall("{*}item"):
                yield dict(
                    title=row.findtext("{*}title"),
                    url=row.findtext("{*}link"),
                    text=row.findtext("{*}description"),
                    published=row.findtext("{*}pubDate") or row.findtext("{*}date"),
                )


def row_of(item, config):
    require(isinstance(item.get("url"), str) and item["url"].strip(), "缺少原帖")
    url = urljoin("https://" + config["postHost"] + "/", item["url"].strip())
    parsed = urlsplit(url)
    require(
        parsed.hostname == config["postHost"]
        and parsed.scheme == "https"
        and parsed.port in (None, 443)
        and parsed.path.strip("/")
        and parsed.username is None
        and parsed.password is None
        and not network.SECRET_VALUE.search(unquote(parsed.path))
        and not re.search(
            r"(?:^|/)(?:login|captcha|verify|signin|auth|oauth|token|challenge)(?:/|$)",
            unquote(parsed.path),
            re.I,
        )
        and not any(
            re.fullmatch(
                r"(?:(?:job|project|post|item|task|topic|article)[_-]?)?id|uuid|slug|p",
                name,
                re.I,
            )
            for name, _ in parse_qsl(parsed.query, max_num_fields=32)
        )
        and not parsed.fragment.startswith(("/", "!/")),
        "原帖路径或域名不符合设置",
    )
    title = plain(item.get("title"))
    info = plain(item.get("text"))[:3500]
    # This optional mapping is for explicit CNY project totals only. Textual
    # amounts retain their original unit, including per-unit and cap wording.
    amount = item.get("budget")
    if item.get("unverifiedBudget"):
        # Suppress the mapped value, never insert a price in the wrong currency.
        amount = None
    if type(amount) in (int, float) and 0 < amount <= 10000000:
        if str(item.get("language", "")).casefold().split("-")[0] == "en" or is_english(
            title + " " + info
        ):
            info += f"\nProject budget CNY {amount}"
        else:
            info += f"\n整单预算 {amount} 元"
    elif isinstance(amount, str) and amount.strip():
        info += ("\nBudget " if is_english(title + " " + info) else "\n预算 ") + plain(amount)[
            :120
        ]
    return dict(
        title=title,
        text=info,
        url=url,
        published=as_date(item.get("published")),
        region=clean(item.get("region") or "", 120),
        language=clean(item.get("language") or "", 40),
    )


def from_config(item, plan):
    def read(fetch):
        address = item["url"].replace("{query}", quote(plan["query"], safe=""))
        u = urlsplit(address)
        raw = fetch((u.path or "/") + ("?" + u.query if u.query else ""))
        for value in entries(raw, item):
            try:
                yield row_of(value, item)
            except (TypeError, ValueError, AttributeError, OverflowError, OSError):
                yield {}

    return Source(
        item["key"],
        item["name"],
        item["host"],
        r"https://" + re.escape(item["postHost"]) + r"(?::443)?/[^?#]+",
        read,
        ("JSON 字段映射" if item["kind"] == "json" else "RSS / Atom") + " · " + item["host"],
    )


def match(item, body, plan):
    """Return a single exclusion reason. Missing evidence never meets a floor."""
    folded = body.casefold()
    exclude_on = intent.context(folded)
    if any(
        s.casefold()
        in (
            exclude_on
            if s.casefold()
            in {
                "full time",
                "full-time",
                "on-site",
                "on site",
                "unlimited revisions",
                "全职",
                "坐班",
                "驻场",
                "招聘",
                "到岗",
                "求职",
                "入职",
                "五险一金",
                "无限修改",
            }
            else folded
        )
        for s in plan["exclude"]
    ):
        return "exclude"
    if plan["include"]:
        test = all if plan["mode"] == "all" else any
        if not test(s.casefold() in folded for s in plan["include"]):
            return "include"
    if item.get("legacy") and (
        plan["regions"]
        and not any(s.casefold() in folded for s in plan["regions"])
        or plan["language"] != "any"
    ):
        return "unverified"
    location = folded + " " + str(item.get("region", "")).casefold()
    if plan["regions"] and not any(s.casefold() in location for s in plan["regions"]):
        return "regions"
    if plan["language"] != "any":
        lang = re.split("[-_]", str(item.get("language") or "").casefold())[0]
        if not lang:
            lang = (
                "zh"
                if re.search(r"[\u3400-\u9fff]", body)
                else "en"
                if re.search("[a-zA-Z]{3,}", body)
                else ""
            )
        if lang != plan["language"]:
            return "language"
    if plan["priced"] or plan["minimum"] or plan["maximum"]:
        b = pricing.detect(body)
        if (
            not b["low"]
            or b["low"] < plan["minimum"]
            or plan["maximum"]
            and (not b["high"] or b["high"] > plan["maximum"])
        ):
            return "budget"
    return ""


def suggest(raw):
    """Suggest JSON field names, without sending arbitrary values back to the UI."""
    try:
        doc = json.loads(raw)
    except (ValueError, RecursionError, TypeError):
        return {}
    if denied(doc):
        return {}
    aliases = {
        "title": ["title", "subject", "headline", "name"],
        "url": ["url", "link", "html_url", "permalink", "source_url"],
        "published": [
            "published",
            "published_at",
            "created_at",
            "pubdate",
            "pub_date",
            "created",
            "publishedat",
            "createdat",
            "publish_time",
        ],
        "text": ["text", "body", "description", "summary", "content", "detail", "intro"],
        "region": ["region", "location", "city"],
        "language": ["language", "lang"],
    }
    choices = []

    def inspect(obj, path, depth, arrays):
        if depth > 4:
            return
        if arrays and isinstance(obj, list):
            if obj and isinstance(obj[0], dict):
                choices.append((path, obj[0]))
            return
        if not isinstance(obj, dict):
            return
        for key, val in list(obj.items())[:40]:
            if (
                not re.fullmatch(r"[\w-]{1,40}", key)
                or network.SECRET_FIELD.search(key)
                or network.SECRET_VALUE.search(key)
            ):
                continue
            sub = path + "." + key if path else key
            if len(sub) > 120:
                continue
            if not arrays and type(val) in (str, int, float):
                fields.setdefault(key.lower(), sub)
            else:
                inspect(val, sub, depth + 1, arrays)

    inspect(doc, "", 0, True)
    best = {}
    for path, row in choices[:24]:
        fields = {}
        inspect(row, "", 0, False)
        proposal = {
            name: next((fields[k] for k in keys if k in fields), "")
            for name, keys in aliases.items()
        }
        if all(proposal[k] for k in ("title", "url", "published")):
            best = {**settings.FIELDS, **proposal, "items": path}
            break
    return best
