from collections.abc import Callable
from dataclasses import dataclass
from urllib.error import HTTPError

from .. import network
from ..model import require

PLUGIN_API = 1


@dataclass(frozen=True)
class Source:
    key: str
    name: str
    host: str
    pattern: str
    read: Callable
    note: str
    api_version: int = PLUGIN_API


def transport(host):
    network.host_name(host)
    used = False

    def fetch(path):
        nonlocal used
        require(not used, "本次读取已结束，禁止重试或翻页")
        used = True
        require(
            isinstance(path, str)
            and path.startswith("/")
            and not path.startswith("//")
            and "\\" not in path,
            "渠道只允许站内路径",
        )
        return network.request("https://" + host + path, timeout=9)

    return fetch


def denied(root):
    if not isinstance(root, dict):
        return False
    return bool(
        root.get("error")
        or root.get("errors")
        or root.get("captcha")
        or root.get("login_required")
        or root.get("requires_login")
        or root.get("success") is False
        or any(
            str(root.get(k)) in ("401", "403", "429") for k in ("code", "status", "statusCode")
        )
    )


def problem(error):
    if isinstance(error, network.RemoteError):
        return str(error)
    if isinstance(error, HTTPError):
        return f"HTTP {error.code}，本站已停止读取"
    if isinstance(error, (TimeoutError, OSError)):
        return "网络或证书异常，未完成"
    return "内容格式变化或访问受限，已停止"
