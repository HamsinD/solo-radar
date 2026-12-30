"""Contract checks for reviewed Python code, never a code loader or sandbox."""

import re

from .. import network
from ..model import clean, link, require, timestamp
from .types import PLUGIN_API, Source

_FIELDS = {"url", "title", "published", "text", "region", "language"}


def validate_registry(sources):
    """Check static metadata at startup without calling a plugin, DNS or transport."""
    registry = {}
    names = set()
    for source in sources:
        require(isinstance(source, Source), "请注册 Source 对象")
        require(
            type(source.api_version) is int and source.api_version == PLUGIN_API,
            "插件接口版本不兼容",
        )
        key = source.key
        require(
            isinstance(key, str)
            and re.fullmatch("[a-z][a-z0-9_-]{1,39}", key)
            and not key.startswith("channel_"),
            "插件标识格式无效或与用户配置冲突",
        )
        name = clean(source.name, 45, True)
        require(
            name == source.name
            and clean(source.note, 240, True) == source.note
            and all(v.isprintable() for v in (name, source.note)),
            "渠道名称和覆盖说明应为公开单行文字",
        )
        require(key not in registry and name.casefold() not in names, "插件标识或名称冲突")
        network.host_name(source.host)
        require(callable(source.read), "缺少渠道读取函数")
        require(
            isinstance(source.pattern, str) and len(source.pattern) <= 512, "请检查原帖匹配规则"
        )
        address, _, path = source.pattern.removeprefix("https://").partition("/")
        host = address.replace(r"\.", ".")
        network.host_name(host)
        require(
            source.pattern.startswith("https://")
            and address == host.replace(".", r"\.")
            and path
            and "|" not in path,
            "原帖规则应固定 HTTPS 域名并匹配具体路径",
        )
        try:
            re.compile(source.pattern)
        except (re.error, OverflowError):
            raise ValueError("原帖匹配表达式无效") from None
        registry[key] = source
        names.add(name.casefold())
    return registry


def check_sample(source, sample):
    """Run a positive synthetic fixture with one in-memory response, no real transport."""
    validate_registry([source])
    require(
        isinstance(sample, str) and 0 < len(sample.encode()) <= 2_000_000,
        "请提供不超过 2 MB 的合成样本",
    )
    calls = 0
    validated = False

    def fetch(path):
        nonlocal calls, validated
        calls += 1
        require(
            calls == 1
            and isinstance(path, str)
            and path.startswith("/")
            and not path.startswith("//"),
            "每个样本只允许一次站内读取",
        )
        network.endpoint("https://" + source.host + path, feed=True)
        validated = True
        return sample

    seen = set()
    n = 0
    try:
        for n, row in enumerate(source.read(fetch), 1):
            require(
                n <= 200 and type(row) is dict and row.keys() <= _FIELDS, "样本字段或数量不符"
            )
            raw = row["url"]
            network.endpoint(raw.split("#", 1)[0], feed=True)
            url = link(raw)
            require(re.fullmatch(source.pattern, url) and url not in seen, "原帖缺失或重复")
            network.endpoint(url, feed=True)
            timestamp(row["published"])
            clean(row["title"], 2400, True)
            for key, cap in (("text", 3800), ("region", 80), ("language", 80)):
                clean(row.get(key, ""), cap)
            seen.add(url)
    except Exception:
        raise ValueError(f"插件读取或字段校验失败，已读取 {len(seen)} 条合规记录") from None
    require(validated and calls == 1 and n > 0, "成功样本必须调用一次 fetch 并返回至少一条记录")
    return dict(key=source.key, api=source.api_version, read=n)
