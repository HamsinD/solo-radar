"""Optional foreground desktop entry point. CLI and Skill continue using __main__."""

import argparse
import errno
import hashlib
import hmac
import http.client
import json
import os
import re
import secrets
import sqlite3
import stat
import tempfile
import threading
import time
import webbrowser
from contextlib import contextmanager, nullcontext
from pathlib import Path

from . import __version__, demo, httpd
from .store import HOME, Store

LABELS = {"demo": "合成演示 · 退出后丢弃", "serve": "本地个人库"}


def registry(mode, home, port):
    """Scope reuse to a specific installation, user, database, mode and requested port."""
    identity = [
        str(Path(__file__).resolve()),
        mode,
        str(home.resolve()) if mode == "serve" else "",
        port,
    ]
    if os.name == "posix":
        identity.append(os.getuid())
    name = hashlib.sha256(json.dumps(identity).encode()).hexdigest()[:32]
    return Path(tempfile.gettempdir()) / ("solo-radar-" + name + ".lock")


def take_lock(file):
    # Lock byte zero. A second process may only read the record that follows it.
    try:
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as exc:
        if exc.errno in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
            return False
        raise
    return True


@contextmanager
def instance(path):
    if path.is_symlink():
        raise ValueError("运行标记不可为链接")
    flags = os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0)
    with os.fdopen(os.open(path, flags, 0o600), "r+b", buffering=0) as file:
        info = os.fstat(file.fileno())
        if (
            not stat.S_ISREG(info.st_mode)
            or info.st_nlink != 1
            or (os.name == "posix" and (info.st_uid != os.getuid() or info.st_mode & 0o077))
        ):
            raise ValueError("运行标记权限异常，请检查系统临时目录")
        owner = take_lock(file)
        try:
            if owner:
                file.truncate(1)
            yield file, owner
        finally:
            if owner:
                file.truncate(1)  # OS releases lock on close. A crash cannot keep it held.


def identify(server, file, mode):
    # Use a fresh proof per probe. No paths, credentials, session tokens or
    # user content in the request. Public /health alone does not prove identity.
    key = secrets.token_bytes(32)

    class LaunchHandler(server.RequestHandlerClass):
        def do_GET(self):
            nonce = self.headers.get("X-Solo-Launch", "")
            if self.path == "/health" and self.allowed() and re.fullmatch("[a-f0-9]{32}", nonce):
                return self.send(
                    200,
                    dict(
                        mode=mode,
                        version=__version__,
                        default_english=self.server.default_english,
                        proof=hmac.digest(key, nonce.encode(), "sha256").hex(),
                    ),
                )
            return super().do_GET()

    server.RequestHandlerClass = LaunchHandler
    file.seek(1)
    file.write(f"{server.server_port} {key.hex()}\n".encode())


def running(file, mode, lang="zh"):
    until = time.monotonic() + 5
    while True:
        file.seek(1)
        row = file.read(96)
        if row.endswith(b"\n"):
            break
        if time.monotonic() > until:
            raise ValueError("已有实例启动中，请稍后重试")
        time.sleep(0.05)
    if not re.fullmatch(rb"[1-9]\d{0,4} [a-f0-9]{64}\n", row):
        raise ValueError("运行标记不完整，请关闭旧实例后重试")
    port, key = row.split()
    if int(port) > 65535:
        raise ValueError("运行端口无效")
    nonce = secrets.token_hex(16)
    expected = hmac.digest(bytes.fromhex(key.decode()), nonce.encode(), "sha256").hex()
    # Direct loopback only. Do not honor proxies, redirects or URLs in a response.
    conn = http.client.HTTPConnection("127.0.0.1", int(port), timeout=2)
    try:
        conn.request("GET", "/health", headers={"X-Solo-Launch": nonce})
        res = conn.getresponse()
        info = json.loads(res.read(512)) if res.status == 200 else {}
    finally:
        conn.close()
    if (
        not isinstance(info, dict)
        or info.get("mode") != mode
        or info.get("version") != __version__
        or not isinstance(info.get("proof"), str)
        or not hmac.compare_digest(info["proof"].encode(), expected.encode())
    ):
        raise ValueError("已有实例未通过版本和身份核对，请关闭旧实例后重试")
    # Only use a fixed local suffix. The resident process may have been started
    # from the English launcher for this same personal data directory.
    suffix = "/?lang=zh" if lang == "zh" and info.get("default_english") is True else ""
    return "http://127.0.0.1:" + port.decode() + suffix


def browse(url, lang="zh"):
    try:
        if webbrowser.open(url):
            return
    except (webbrowser.Error, OSError):
        pass
    print(
        "Open the address above in your browser."
        if lang == "en"
        else "请在浏览器手动打开上方地址。",
        flush=True,
    )


def announce(mode, url, open_browser, existing, lang="zh"):
    if lang == "en":
        url += "/?lang=en"
        print(
            "SoloRadar",
            "Demo · Temporary" if mode == "demo" else "Local workspace",
            "already running" if existing else "started",
            url,
            flush=True,
        )
    else:
        print("SoloRadar", LABELS[mode], "已在运行" if existing else "已启动", url, flush=True)
    if not existing:
        print(
            "Keep this window open. Press Ctrl+C to stop."
            if lang == "en"
            else "请保留此窗口。按 Ctrl+C 停止。",
            flush=True,
        )
    if open_browser:
        if existing:
            browse(url, lang)
        else:
            # A slow desktop opener must not block the loopback server.
            threading.Thread(target=browse, args=(url, lang), daemon=True).start()


def launch(mode, home, port, open_browser, lang="zh"):
    identity = mode if mode == "serve" or lang == "zh" else mode + "-" + lang
    with instance(registry(identity, home, port)) as (file, owner):
        if not owner:
            announce(mode, running(file, mode, lang), open_browser, True, lang)
            return
        demo_mode = mode == "demo"
        with (
            tempfile.TemporaryDirectory(prefix="solo-demo-") if demo_mode else nullcontext(home)
        ) as folder:
            store = Store(folder, demo_mode)
            if demo_mode:
                demo.seed(store, lang)
            try:
                server = httpd.create(store, port, lang=lang)
            except OSError as exc:
                if not port or (
                    exc.errno != errno.EADDRINUSE and getattr(exc, "winerror", None) != 10013
                ):
                    raise
                # Never navigate to or probe an unknown process on a busy port.
                print(
                    f"Port {port} is busy. Using a free port."
                    if lang == "en"
                    else f"端口 {port} 已占用，改用空闲端口。请使用下方实际地址。",
                    flush=True,
                )
                server = httpd.create(store, 0, lang=lang)
            with server:
                identify(server, file, mode)
                announce(mode, server.url, open_browser, False, lang)
                server.serve_forever()


def main():
    locale = argparse.ArgumentParser(add_help=False)
    locale.add_argument("--lang", choices=("zh", "en"), default="zh")
    english = locale.parse_known_args()[0].lang == "en"
    parser = argparse.ArgumentParser(
        prog="soloradar",
        description="SoloRadar desktop launcher" if english else "SoloRadar 桌面启动器",
        parents=[locale],
    )
    sub = parser.add_subparsers(required=True, dest="mode")
    for mode in LABELS:
        cmd = sub.add_parser(
            mode,
            help=({"demo": "Temporary demo", "serve": "Local workspace"} if english else LABELS)[
                mode
            ],
        )
        cmd.add_argument("--lang", choices=("zh", "en"), default=argparse.SUPPRESS)
        cmd.add_argument("--port", type=int, default=None)
        cmd.add_argument(
            "--home",
            type=Path,
            default=HOME,
            help="Workspace folder. Ignored in the demo."
            if english
            else "个人库目录，演示模式忽略",
        )
        cmd.add_argument(
            "--no-open",
            action="store_true",
            help="Print the local address without opening a browser"
            if english
            else "仅显示本机地址",
        )
        cmd.add_argument("--open", dest="no_open", action="store_false", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.port is None:
        # Do not attach an English demo to another language's temporary store.
        args.port = 8877 if args.mode == "serve" else 8879 if args.lang == "en" else 8878
    if not 0 <= args.port <= 65535:
        parser.error(
            "Choose a port from 0 to 65535. Use 0 for a free port."
            if args.lang == "en"
            else "端口应为 0–65535，0 表示使用空闲端口"
        )
    try:
        launch(args.mode, args.home, args.port, not args.no_open, args.lang)
    except KeyboardInterrupt:
        pass
    except ValueError as exc:
        from .localization import message

        parser.error(message(str(exc)) if args.lang == "en" else str(exc))
    except (OSError, sqlite3.Error, http.client.HTTPException):
        parser.error(
            "Check permissions for the temporary and workspace directories. Close older versions and retry."
            if args.lang == "en"
            else "启动失败。请检查临时目录与个人目录权限，或关闭旧版工作台后再试。"
        )


if __name__ == "__main__":
    main()
