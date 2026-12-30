"""Public sources. Callbacks receive a fixed-origin transport, no credentials."""

import html
import json
import re
from datetime import datetime
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree as ET

from ..model import CN, require
from .types import Source, denied


def plain(text):
    return " ".join(html.unescape(re.sub("<[^>]*>", " ", text or "")).split())


def atom(fetch):
    doc = fetch("/feed/outsourcing.xml")
    require("<!ENTITY" not in doc, "不支持实体声明")
    root = ET.fromstring(doc)
    require(root.tag.split("}")[-1] == "feed", "订阅结构已变化")
    for entry in root.findall("{*}entry"):
        try:
            link = next(
                x.attrib["href"]
                for x in entry.findall("{*}link")
                if x.get("rel", "alternate") == "alternate"
            )
            yield dict(
                url=link,
                published=entry.findtext("{*}published"),
                title=plain(entry.findtext("{*}title")),
                text=plain(entry.findtext("{*}content")),
            )
        except (KeyError, StopIteration):
            yield {}


def rss(fetch):
    doc = fetch("/feed/latest.xml")
    require("<!ENTITY" not in doc, "不支持实体声明")
    root = ET.fromstring(doc)
    require(root.find("channel") is not None, "未识别 RSS 频道")
    for entry in root.findall("./channel/item"):
        try:
            yield dict(
                title=plain(entry.findtext("title")),
                url=entry.findtext("link"),
                text=plain(entry.findtext("description")),
                published=parsedate_to_datetime(entry.findtext("pubDate")).isoformat(),
            )
        except (TypeError, ValueError, AttributeError):
            yield {}


BOUNTY_PATH = "/search/issues?q=is%3Aissue+is%3Aopen+%22%E6%9C%89%E5%81%BF%22+in%3Atitle&sort=created&order=desc&per_page=30"


def bounty(fetch):
    obj = json.loads(fetch(BOUNTY_PATH))
    require(not denied(obj), "来源提示受限，已停止")
    require(isinstance(obj.get("items"), list), "响应缺少议题列表")
    for item in obj["items"]:
        yield dict(
            url=item.get("html_url"),
            text=item.get("body") or "",
            published=item.get("created_at"),
            title=item.get("title"),
        )


def listing(fetch):
    # Read a single listing. Never interpret page JavaScript or silently guess a publication date.
    doc = fetch("/xq/Hdingzhikaifa/r4st1/")
    require(
        not re.search(
            r"<title[^>]*>[^<]*(?:安全验证|人机验证|验证码|登录|captcha|verify|sign in)",
            doc,
            re.I,
        ),
        "来源提示受限，已停止",
    )
    cards = re.split(r'uuid:"(?=[\w-]+",mode:)', doc)[1:]
    require(cards, "未识别列表，改用扩展收藏")
    for card in cards[:30]:
        uid = re.match(r'([\w-]+)"', card)
        title = re.search(r'\btitle:"((?:\\.|[^"\\]){2,220})"', card[:2400])
        posted = re.search(r"\boriginPublishTime:(\d{10})\b", card)
        if not (uid and title and posted):
            yield {}
            continue
        try:
            yield dict(
                title=plain(json.loads('"' + title[1] + '"')),
                text="",
                url="https://www.zbj.com/xq/" + uid[1] + ".html",
                published=datetime.fromtimestamp(int(posted[1]), CN).isoformat(),
            )
        except ValueError:
            yield {}


SOURCES = [
    Source(
        "v2ex",
        "V2EX",
        "www.v2ex.com",
        r"https://www\.v2ex\.com/t/[0-9]+",
        atom,
        "外包板块 Atom，单次读取当前订阅页",
    ),
    Source(
        "eleduck",
        "电鸭",
        "eleduck.com",
        r"https://eleduck\.com/posts/[\w-]+",
        rss,
        "最新 RSS，需复核招聘与项目委托",
    ),
    Source(
        "zbj",
        "猪八戒",
        "www.zbj.com",
        r"https://www\.zbj\.com/xq/[\w-]+\.html",
        listing,
        "定制开发分类首页，仅取标题和首发时间",
    ),
    Source(
        "github",
        "GitHub",
        "api.github.com",
        r"https://github\.com/[\w.-]+/[\w.-]+/issues/[0-9]+",
        bounty,
        "开放议题标题含「有偿」，不保证地域",
    ),
]
