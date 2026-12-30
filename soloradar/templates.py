"""Share mappings, not local settings. The only hosts in a template are reviewed literals."""

import json
from datetime import timedelta
from email.utils import format_datetime
from urllib.parse import urlsplit

from . import settings
from .model import ROOT, mapping, now, require
from .plugins import feeds
from .plugins.sources import BOUNTY_PATH
from .store import check_version

FORMAT = "solo-radar-channel"
EDITION = 1
DIRECTORY = ROOT.parent / "examples" / "channels"
GITHUB = "https://api.github.com" + BOUNTY_PATH
PUBLIC = {
    "https://www.v2ex.com/feed/outsourcing.xml": "atom",
    "https://eleduck.com/feed/latest.xml": "rss",
    GITHUB: "json",
}
EXAMPLES = {
    "atom": "V2EX · 外包板块",
    "rss": "电鸭 · 最新发布",
    "github": "GitHub · 有偿议题",
    "json": "JSON · 地区与语言",
}
# Public identifiers only. A syntactically valid dotted path may itself carry a
# customer or credential. Keep local-only names and proprietary paths off disk.
TOKENS = set(
    """
    data items item list records record result results response payload rows content
    entries entry jobs job tasks task projects project posts post notices offers
    title headline subject name url link href html_url htmlUrl source_url permalink
    detail_url detailUrl published published_at publishedAt created created_at createdAt
    pubDate pub_date publishTime publish_time timestamp time date posted_at postedAt
    date_published datePublished text body summary description detail details intro
    region city province country area location address district language locale lang place first
    code label budget amount price total compensation currency value cny min max
    0 1 2 3 4 5 6 7 8 9
    """.split()
)
LIMIT = 8192


def read_pack(raw):
    """Reject duplicate or unrecognised properties, including inside the mapping."""
    require(isinstance(raw, str) and 0 < len(raw) <= LIMIT, "请选择 8 KB 以内的模板")

    def pairs(rows):
        obj = dict(rows)
        require(len(rows) == len(obj), "模板中有重复字段")
        return obj

    try:
        require(len(raw.encode()) <= LIMIT, "请选择 8 KB 以内的模板")
        return json.loads(raw.lstrip("\ufeff"), object_pairs_hook=pairs)
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        raise ValueError("请使用有效的 UTF-8 JSON 模板") from None


def checked(pack):
    data = mapping(pack)
    require(
        set(data) == {"kind", "version", "format", "url", "fields"}
        and data["kind"] == FORMAT
        and type(data["version"]) is int
        and data["version"] == EDITION,
        "只接受版本 1 的纯数据渠道模板，不含名称、脚本、凭据或样本",
    )
    mode = data["format"]
    url = data["url"]
    require(mode in ("atom", "rss", "feed", "json"), "请选择 RSS、Atom 或 JSON 模板")
    require(
        isinstance(url, str) and (not url or PUBLIC.get(url) == mode),
        "仅允许清单内同类型的公开地址。其他模板请将 url 留空，在本机填写",
    )
    fields = mapping(data["fields"])
    require(set(fields) == (set(settings.FIELDS) if mode == "json" else set()), "请核对字段清单")
    for path in fields.values():
        require(
            isinstance(path, str)
            and len(path) <= 120
            and (not path or all(part in TOKENS for part in path.split("."))),
            "映射含非公开字段。请使用常见公开字段名，私人路径仅留本机",
        )
    return data


def post_host(url):
    return "github.com" if url == GITHUB else urlsplit(url).hostname


def share(config):
    url = config["url"]
    public = (
        url in PUBLIC
        and config["postHost"] == post_host(url)
        and (config["kind"] == "json") == (PUBLIC[url] == "json")
    )
    return dict(
        kind=FORMAT,
        version=EDITION,
        format=PUBLIC[url] if public else config["kind"],
        url=url if public else "",
        fields=config["fields"],
    )


def make_sample(mode, config, lang="zh"):
    """Build synthetic records on demand. No response or fixture is ever in the file."""
    dt = now() - timedelta(minutes=10)
    link = "https://" + config["postHost"] + "/example/123"
    title = (
        "Demo brief · Reconcile order spreadsheets"
        if lang == "en"
        else "合成委托 · 制作订单对账表"
    )
    if mode == "atom":
        return (
            f'<feed><entry><title>{title}</title><link href="{link}"/>'
            f"<published>{dt.isoformat()}</published></entry></feed>"
        )
    if mode != "json":
        return (
            f"<rss><channel><item><title>{title}</title><link>{link}</link>"
            f"<pubDate>{format_datetime(dt)}</pubDate></item></channel></rss>"
        )
    fields = config["fields"]
    example = dict(
        title=title,
        text="Fictional project for offline testing" if lang == "en" else "合成样本，无真实客户",
        url=link,
        published=dt.isoformat(),
        budget=2400,
        region="Shanghai" if lang == "en" else "上海",
        language="en" if lang == "en" else "zh-CN",
    )
    item = {}
    for key, val in example.items():
        if fields[key]:
            *parts, end = fields[key].split(".")
            node = item
            for part in parts:
                require(isinstance(node.get(part, {}), dict), "映射路径重叠")
                node = node.setdefault(part, {})
            require(end not in node, "映射路径重叠")
            node[end] = val
    root = [item]
    if fields["items"]:
        for name in reversed(fields["items"].split(".")):
            root = {name: root}
    return json.dumps(root, ensure_ascii=False, indent=2)


def preview(pack, lang="zh"):
    from .localization import label

    data = checked(pack)
    mode = data["format"]
    config = settings.channel(
        dict(
            name="离线模拟",
            url=data["url"] or "https://offline.example.test/preview",
            fields=data["fields"],
            postHost=post_host(data["url"]),
            kind="json" if mode == "json" else "feed",
        ),
        "preview",
    )
    raw = make_sample(mode, config, lang)
    example = next(feeds.entries(raw, config))
    mapped = feeds.row_of(example, config)
    return dict(
        pack=data,
        sample=raw,
        mapped=mapped,
        postHost=post_host(data["url"]) or "",
        name=(
            label(EXAMPLES["github" if data["url"] == GITHUB else mode])
            if lang == "en"
            else EXAMPLES["github" if data["url"] == GITHUB else mode] + "订阅"
            if data["url"]
            else mode.upper() + " 项目订阅"
        ),
    )


def view(tx, x, lang="zh"):
    opts = settings.read(tx)
    check_version(opts["v"], x.get("v"))
    op = x.get("op")
    if op == "report":
        from .plugins.health import report

        return report(tx, opts)
    if op == "shelf":
        return dict(examples=EXAMPLES, edition=EDITION)
    key = x.get("key", "")
    require(isinstance(key, str), "模板编号无效")
    if op == "export":
        require(key in opts["channels"], "请选择一个自定义渠道")
        return preview(share(opts["channels"][key]), lang)
    require(op == "preview", "请选择模板操作")
    if key:
        require(key in EXAMPLES, "未找到示例")
        return preview(read_pack((DIRECTORY / (key + ".json")).read_text(encoding="utf-8")), lang)
    return preview(read_pack(x.get("content")), lang)
