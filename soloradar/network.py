"""Two explicit transports: anonymous public HTTPS or a local model on loopback.

No inherited proxies, cookies, redirects or retries. Dial the validated IP, then
verify TLS against the configured hostname. Never put response bodies in errors.
"""

import http.client
import ipaddress
import json
import queue
import re
import socket
import ssl
import threading
from time import monotonic
from urllib.parse import parse_qsl, unquote, urlsplit

from .model import CONTACT, require

PUBLIC_HOST = re.compile(
    r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}"
)
SECRET_FIELD = re.compile(
    r"key|secret|token|passw|session|signatur|auth|cookie|bearer|credential|signature|ticket|(?:^|[_-])(?:sig|sid|jwt|code|pwd)(?:$|[_-])",
    re.I,
)
SECRET_VALUE = re.compile(
    r"(?:sk-|gh[pousr]_|Bearer\s+|eyJ[A-Za-z0-9_-]{8,}\.)[A-Za-z0-9._~-]{6,}|[A-Za-z0-9_~-]{40,}",
    re.I,
)
_SLOTS = threading.BoundedSemaphore(6)


class RemoteError(ValueError):
    """Public error constrained to a safe, fixed message."""


def host_name(host):
    require(
        isinstance(host, str)
        and PUBLIC_HOST.fullmatch(host)
        and not host.endswith(
            (".localhost", ".internal", ".local", ".home", ".lan", ".arpa", ".onion", ".invalid")
        ),
        "请填写公开域名，不含账号、IP 或端口",
    )
    return host


def endpoint(value, *, local=False, feed=False):
    require(
        isinstance(value, str)
        and 0 < len(value) <= 900
        and value.isascii()
        and not re.search(r"[\x00-\x20\x7f\\#@]", value),
        "请填写不含空格、身份和片段的地址，中文请用 URL 编码",
    )
    try:
        u = urlsplit(value)
        host = u.hostname or ""
        port = u.port
    except ValueError:
        raise ValueError("地址或端口格式错误") from None
    if local:
        require(
            u.scheme == "http"
            and host in ("localhost", "127.0.0.1", "::1")
            and port
            and 1024 <= port <= 65535
            and u.netloc.lower() in (f"{host}:{port}", f"[::1]:{port}"),
            "本机模型仅支持 HTTP 回环地址和明确的非特权端口",
        )
    else:
        host_name(host)
        require(
            u.scheme == "https"
            and port in (None, 443)
            and u.netloc.lower() in (host, host + ":443"),
            "外部地址仅支持 HTTPS 默认端口",
        )
    require(
        re.fullmatch(r"[/\w.~%:+-]*", u.path, re.ASCII)
        and not u.path.startswith("//")
        and not re.search(r"(%(?![a-f0-9]{2}))", value, re.I),
        "请检查接口路径及编码",
    )
    path = unquote(u.path)
    require(
        not re.search(
            r"[\x00-\x20\\?#%@]|(?:^|/)(?:\.{1,2}|tokens?|keys?|auth|login|oauth|session|api[-_]?key|reset-password|invite)(?:/|$)",
            path,
            re.I,
        )
        and not CONTACT.search(path)
        and not SECRET_VALUE.search(path),
        "路径中可能含凭据，请改用公开接口",
    )
    if feed:
        try:
            pairs = parse_qsl(
                u.query, keep_blank_values=True, max_num_fields=16, strict_parsing=True
            )
        except ValueError:
            raise ValueError("请检查查询参数的名称、值和数量") from None
        query_count = 0
        for name, val in pairs:
            require(
                re.fullmatch(r"[A-Za-z0-9_.-]{1,40}", name)
                and not SECRET_FIELD.search(name.replace("keyword", "").replace("Keyword", "")),
                "不允许在地址中传入令牌或凭据",
            )
            require(
                len(val) <= 120
                and not CONTACT.search(val)
                and not SECRET_VALUE.search(val)
                and not re.search(r"[\x00-\x1f\\#@%]|://", val),
                "请删除查询中的私密信息",
            )
            if val == "{query}":
                query_count += 1
            else:
                require(not re.search("[{}]", val), "搜索占位符应为独立的 {query} 参数值")
        require(
            query_count <= 1 and query_count == u.query.count("{query}"),
            "仅支持一个明文 {query} 搜索参数",
        )
    else:
        require(
            "?" not in value and not path.rstrip("/").endswith("/chat/completions"),
            "请填写 API 基础地址，不含参数或 /chat/completions",
        )
    return u


def safe_ip(address):
    ip = ipaddress.ip_address(address)
    # Block transition networks (including IPv4-mapped forms and NAT64) too.
    blocked = tuple(
        ipaddress.ip_network(n)
        for n in (
            "64:ff9b::/96",
            "64:ff9b:1::/48",
            "2002::/16",
            "2001::/32",
            "::ffff:0:0/96",
            "::/96",
            "192.0.0.0/24",
        )
    )
    return (
        ip.is_global
        and not ip.is_multicast
        and not ip.is_reserved
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_unspecified
        and not ip.is_private
        and all(ip not in net for net in blocked)
    )


def resolve(host, port):
    addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not addresses or not all(safe_ip(a[4][0]) for a in addresses):
        raise RemoteError("地址未通过公网校验，已停止访问")
    return next((a[4][0] for a in addresses if a[0] == socket.AF_INET), addresses[0][4][0])


def _exchange(u, data, secret, local, deadline):
    def remaining():
        left = deadline - monotonic()
        if left <= 0:
            raise TimeoutError()
        return left

    host = u.hostname
    port = u.port or 443
    ip = ("::1" if host == "::1" else "127.0.0.1") if local else resolve(host, port)
    path = (u.path or "/") + ("?" + u.query if u.query else "")
    headers = {
        "User-Agent": "SoloRadar/0.3 (manual request)",
        "Accept-Encoding": "identity",
        "Connection": "close",
    }
    if data is not None:
        headers.update({"Content-Type": "application/json", "Accept": "application/json"})
        if secret:
            headers["Authorization"] = "Bearer " + secret
    connection = http.client.HTTPConnection(host, port, timeout=remaining())
    conn = socket.create_connection((ip, port), timeout=remaining())
    try:
        if not local:
            conn.settimeout(remaining())
            conn = ssl.create_default_context().wrap_socket(conn, server_hostname=host)
        connection.sock = conn
        conn.settimeout(remaining())
        connection.request("POST" if data is not None else "GET", path, data, headers)
        with connection.getresponse() as response:
            if response.status != 200:
                if response.status in (401, 403, 429) or 300 <= response.status < 400:
                    raise RemoteError(
                        f"HTTP {response.status}，请核对授权、访问限制或地址，已停止"
                    )
                raise RemoteError(f"HTTP {response.status}，服务未成功响应")
            if response.getheader("Content-Encoding", "identity").lower() != "identity":
                raise RemoteError("不支持压缩响应，已停止")
            limit = 262144 if data is not None else 2_000_000
            body = response.read(limit + 1)
            if len(body) > limit:
                raise RemoteError("响应超过大小限制")
            return body.decode("utf-8-sig")
    finally:
        connection.close()
        conn.close()


def request(url, *, body=None, secret="", local=False, timeout=10):
    require(not local or body is not None and not secret, "本机模型不使用外部凭据")
    require(not secret or body is not None, "公开订阅不使用密钥")
    if body is not None:
        require(url.endswith("/chat/completions"), "仅支持对话接口")
        endpoint(url.removesuffix("/chat/completions"), local=local)
    else:
        endpoint(url, feed=True)
    u = urlsplit(url)
    data = (
        None if body is None else json.dumps(body, ensure_ascii=False, allow_nan=False).encode()
    )
    if not _SLOTS.acquire(False):
        raise RemoteError("连接繁忙，请稍后重试")
    answers = queue.Queue(maxsize=1)
    deadline = monotonic() + timeout

    def worker():
        try:
            reply = _exchange(u, data, secret, local, deadline)
        except RemoteError as exc:
            reply = RemoteError(str(exc))
        except TimeoutError:
            reply = RemoteError("连接超时")
        except Exception:
            reply = RemoteError("网络、证书或服务响应异常")
        finally:
            _SLOTS.release()
        answers.put(reply)

    # A system resolver or a slow streaming server must not block the UI.
    threading.Thread(target=worker, daemon=True).start()
    try:
        result = answers.get(timeout=timeout)
    except queue.Empty:
        raise RemoteError("连接超时") from None
    if isinstance(result, RemoteError):
        raise result
    return result
