"""Loopback-only application. The browser extension has a separate write-only endpoint."""

import gzip
import hmac
import json
import re
import secrets
import socket
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from . import __version__, assistant, attribution, desk, insights, plugins, projects, settings
from .decision import CHECKS, REVIEWS
from .model import ROOT, mapping, require
from .store import Conflict, dump

FILES = {
    "/language.js": ("language.js", "text/javascript"),
    "/language.css": ("language.css", "text/css"),
    "/en-common.js": ("en-common.js", "text/javascript"),
    "/en-tools.js": ("en-tools.js", "text/javascript"),
    "/en-leads.js": ("en-leads.js", "text/javascript"),
    "/en-review.js": ("en-review.js", "text/javascript"),
    "/en-settings.js": ("en-settings.js", "text/javascript"),
    "/en-pricing.js": ("en-pricing.js", "text/javascript"),
    "/en-reports.js": ("en-reports.js", "text/javascript"),
    "/decision.css": ("decision.css", "text/css"),
    "/decision.js": ("decision.js", "text/javascript"),
    "/reply.css": ("reply.css", "text/css"),
    "/reply.js": ("reply.js", "text/javascript"),
    "/advice.js": ("advice.js", "text/javascript"),
    "/wizard.js": ("wizard.js", "text/javascript"),
    "/tokens.css": ("tokens.css", "text/css"),
    "/layout.css": ("layout.css", "text/css"),
    "/session.js": ("session.js", "text/javascript"),
    "/transport.js": ("transport.js", "text/javascript"),
    "/pages.js": ("pages.js", "text/javascript"),
    "/evidence.js": ("evidence.js", "text/javascript"),
    "/draftForms.js": ("draftForms.js", "text/javascript"),
    "/receipt.js": ("receipt.js", "text/javascript"),
    "/create.js": ("create.js", "text/javascript"),
    "/desk.js": ("desk.js", "text/javascript"),
    "/detail.js": ("detail.js", "text/javascript"),
    "/routes.js": ("routes.js", "text/javascript"),
    "/submitForms.js": ("submitForms.js", "text/javascript"),
    "/shortcuts.js": ("shortcuts.js", "text/javascript"),
    "/actions.js": ("actions.js", "text/javascript"),
    "/client.css": ("client.css", "text/css"),
    "/client.js": ("client.js", "text/javascript"),
    "/worklog.css": ("worklog.css", "text/css"),
    "/intake.css": ("intake.css", "text/css"),
    "/intake.js": ("intake.js", "text/javascript"),
    "/templates.js": ("templates.js", "text/javascript"),
    "/worklog.js": ("worklog.js", "text/javascript"),
    "/scenarios.css": ("scenarios.css", "text/css"),
    "/finder.css": ("finder.css", "text/css"),
    "/finder.js": ("finder.js", "text/javascript"),
    "/library.css": ("library.css", "text/css"),
    "/library.js": ("library.js", "text/javascript"),
    "/attribution.css": ("attribution.css", "text/css"),
    "/attribution.js": ("attribution.js", "text/javascript"),
    "/pulse.css": ("pulse.css", "text/css"),
    "/extract.css": ("extract.css", "text/css"),
    "/trends.css": ("trends.css", "text/css"),
    "/channels.css": ("channels.css", "text/css"),
    "/pulse.js": ("pulse.js", "text/javascript"),
    "/extract.js": ("extract.js", "text/javascript"),
    "/trends.js": ("trends.js", "text/javascript"),
    "/signals.js": ("signals.js", "text/javascript"),
    "/setup.js": ("setup.js", "text/javascript"),
    "/assist.js": ("assist.js", "text/javascript"),
    "/discover.js": ("discover.js", "text/javascript"),
    "/radar.css": ("radar.css", "text/css"),
    "/controls.js": ("controls.js", "text/javascript"),
    "/quote.js": ("quote.js", "text/javascript"),
    "/records.js": ("records.js", "text/javascript"),
    "/": ("index.html", "text/html"),
    "/ui.css": ("ui.css", "text/css"),
    "/app.js": ("app.js", "text/javascript"),
    "/drafts.js": ("drafts.js", "text/javascript"),
    "/workspace.js": ("workspace.js", "text/javascript"),
    "/logo.svg": ("logo.svg", "image/svg+xml"),
}


def opening_page(template, query, default_english):
    """Localize the loading shell before the module bundle arrives, even offline."""
    requested = parse_qs(query, keep_blank_values=True).get("lang", [""])[0]
    english = requested == "en" if requested else default_english
    html = template.decode("utf-8")
    if english:
        html = (
            html.replace('lang="zh-CN"', 'lang="en"', 1)
            .replace("SoloRadar · 接单雷达", "SoloRadar · Freelance workspace")
            .replace("跳至工作区", "Skip to workspace")
            .replace("正在打开本机工作台…", "Opening your local workspace…")
        )
    if default_english:
        html = html.replace("<html ", '<html data-start="en" ', 1)
    return html.encode("utf-8")


def apply_change(tx, path, x, lang="zh"):
    if path in ("/api/library", "/api/library-save"):
        from . import library

        return library.handle(tx, x, write=path == "/api/library-save")
    if path == "/api/ai-config":
        return assistant.save(tx, x)
    if path == "/api/settings":
        return settings.change(tx, x, plugins.REGISTRY)
    if path == "/api/preview":
        from . import intake

        result = projects.preview(tx, x)
        if not x.get("id") and "text" in x:
            result["intake"] = intake.preview(x)
        return result
    if path == "/api/privacy":
        from . import intake

        return intake.inspect(tx, x)
    if path == "/api/templates":
        from . import templates

        return templates.view(tx, x, lang)
    if path == "/api/add":
        r, created = projects.add(tx, x)
        return dict(id=r["id"], created=created)
    if path == "/api/change":
        return projects.change(tx, x)
    if path == "/api/history":
        return tx.history(x.get("id"))
    if path == "/api/profile":
        return tx.configure(x)
    if path == "/api/track":
        tx.track(x)
        return {}
    if path == "/api/import":
        return plugins.ingest(tx, x.get("content"), x.get("format"))
    if path == "/api/pair":
        return dict(token=tx.rotate())
    if path == "/api/revoke":
        tx.put("clip", "")
        return {}
    raise ValueError("未知操作")


def dispatch(store, path, x, request_id="", *, lang="zh"):
    # Only UI writes request receipts. Never retain payloads, pairing secrets
    # or copies of user notes. A successful receipt commits with the write.
    read = path in (
        "/api/preview",
        "/api/history",
        "/api/library",
        "/api/privacy",
        "/api/templates",
    )
    if request_id:
        require(re.fullmatch("[a-f0-9]{32}", request_id), "操作编号无效")
    if path in ("/api/detail", "/api/search"):
        with store.session() as tx:
            return (desk.detail if path == "/api/detail" else desk.search)(tx, x)
    if path == "/api/trends":
        with store.session() as tx:
            return insights.window(tx, x)
    if path in ("/api/offer", "/api/offer-review", "/api/earnings"):
        from . import earnings, offers

        with store.session() as tx:
            if path == "/api/offer-review":
                return offers.reviewed_offer(tx, x)
            return (offers.offer if path == "/api/offer" else earnings.report)(tx, x)
    if path == "/api/trace":
        with store.session() as tx:
            return attribution.trace(tx, x)
    if path == "/api/ai-test":
        return assistant.test(store, x)
    if path == "/api/assist":
        return assistant.assist(store, x, lang)
    if path == "/api/plan-preview":
        return plugins.preview_plan(store, x)
    if path == "/api/source-test":
        return plugins.check_source(store, x)
    if path == "/api/pull":
        # Sources commit independently. Reconcile these from the channel log.
        return plugins.pull(store, x.get("keys"), version=x.get("v"))
    with store.session(not read) as tx:
        if read or not request_id:
            return apply_change(tx, path, x, lang)
        receipts = tx.meta("receipts", {})
        require(request_id not in receipts, "操作已登记，请重读本机数据")
        result = apply_change(tx, path, x, lang)
        receipts[request_id] = {
            k: result[k] for k in ("id", "v", "created", "added", "duplicates") if k in result
        }
        while len(receipts) > 128:
            del receipts[next(iter(receipts))]
        tx.put("receipts", receipts)
        return result


def create(store, port=8877, *, lang=None):
    csrf = secrets.token_urlsafe(24)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def setup(self):
            super().setup()
            self.connection.settimeout(20)

        def send(self, code, body, mime="application/json"):
            if mime == "application/json":
                if self.headers.get("X-Language") == "en" and urlsplit(self.path).path.startswith(
                    "/api/"
                ):
                    from .localization import view

                    body = view(urlsplit(self.path).path, body)
                body = dump(body).encode()
            self.send_response(code)
            if (
                self.path == "/api/state"
                and len(body) > 32000
                and "gzip" in self.headers.get("Accept-Encoding", "").replace(" ", "").split(",")
            ):
                body = gzip.compress(body, compresslevel=1)
                self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Type", mime + "; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; base-uri 'none'",
            )
            # A tab can disappear between the response headers and the body.
            # This is transport-only. Never retry or change an application write here.
            try:
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                self.close_connection = True

        def allowed(self):
            return self.headers.get("Host") == self.server.hostport

        def session_ok(self):
            return secrets.compare_digest(self.headers.get("X-Solo", "").encode(), csrf.encode())

        def deny(self):
            self.send(403, dict(error="请在本机重新打开工作台，或重新配对扩展"))

        def do_GET(self):
            if not self.allowed():
                return self.deny()
            path = urlsplit(self.path).path
            if path in FILES:
                name, mime = FILES[path]
                data = (ROOT / "web" / name).read_bytes()
                if path == "/":
                    data = opening_page(
                        data,
                        urlsplit(self.path).query,
                        self.server.default_english,
                    )
                    data = data.replace(b"__SOLO_TOKEN__", csrf.encode()).replace(
                        b"__SOLO_VERSION__", __version__.encode()
                    )
                return self.send(200, data, mime)
            if path == "/health":
                nonce = self.headers.get("X-Solo-Capture")
                if nonce is None:
                    return self.send(200, dict(app="SoloRadar", demo=store.demo))
                # The desktop launcher may move to a free port. Prove that
                # this listener is the paired one before the extension posts.
                origin = self.headers.get("Origin", "")
                if (origin and not origin.startswith("chrome-extension://")) or not re.fullmatch(
                    "[0-9a-f]{32}", nonce
                ):
                    return self.deny()
                with store.session() as tx:
                    key = tx.meta("clip", "")
                if not isinstance(key, str) or not re.fullmatch("[0-9a-f]{64}", key):
                    return self.deny()
                message = f"SoloRadar/capture/v1:{self.server.server_port}:{nonce}"
                proof = hmac.digest(bytes.fromhex(key), message.encode(), "sha256").hex()
                return self.send(200, dict(proof=proof))
            if path == "/api/state":
                if not self.session_ok():
                    return self.deny()
                with store.session() as tx:
                    opts = settings.read(tx)
                    return self.send(
                        200,
                        dict(
                            desk.snapshot(
                                tx,
                                self.headers.get("X-Revision", ""),
                                self.headers.get("X-Focus", ""),
                            ),
                            demo=store.demo,
                            version=__version__,
                            receipt=tx.meta("receipts", {}).get(
                                self.headers.get("X-Read-Operation", "")
                            ),
                            services=settings.catalog(opts),
                            radar=settings.public(opts),
                            ai=assistant.public(tx),
                            checks=CHECKS,
                            reviews=REVIEWS,
                            sample=projects.SAMPLE,
                            stages=projects.STAGES,
                            losses=projects.LOSSES,
                            plugins=plugins.describe(opts),
                        ),
                    )
            self.send(404, dict(error="链接不存在"))

        def do_POST(self):
            if not self.allowed():
                return self.deny()
            capture = self.path == "/api/capture"
            origin = self.headers.get("Origin", "")
            if capture:
                if origin and not origin.startswith("chrome-extension://"):
                    return self.deny()
            elif origin != self.server.url or not self.session_ok():
                return self.deny()
            try:
                size = int(self.headers.get("Content-Length", "0"))
                require(
                    0 < size <= (48000 if capture else 1_000_000)
                    and self.headers.get_content_type() == "application/json",
                    "请提交大小合规的 JSON 数据",
                )
                try:
                    payload = self.rfile.read(size)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    self.close_connection = True
                    return
                # Even a syntactically valid JSON prefix is not a complete request.
                require(len(payload) == size, "数据字段或格式有误")
                x = mapping(json.loads(payload.decode("utf8")))
                if capture:
                    with store.session(True) as tx:
                        auth = self.headers.get("Authorization", "")
                        if not auth.startswith("Bearer ") or not tx.token(auth[7:]):
                            return self.deny()
                        require(x.get("url"), "页面地址不可用")
                        r, created = projects.add(
                            tx,
                            dict(
                                source="网页收藏",
                                text=x.get("text"),
                                url=x["url"],
                                title=x.get("title", ""),
                            ),
                        )
                        result = dict(id=r["id"], created=created)
                else:
                    result = dispatch(
                        store,
                        self.path,
                        x,
                        self.headers.get("X-Operation", ""),
                        lang=self.headers.get("X-Language", "zh"),
                    )
                self.send(200, result)
            except Conflict as exc:
                self.send(409, dict(error=str(exc)))
            except (
                json.JSONDecodeError,
                UnicodeError,
                RecursionError,
                AttributeError,
                KeyError,
                TypeError,
                IndexError,
                OverflowError,
            ):
                self.send(400, dict(error="数据字段或格式有误"))
            except ValueError as exc:
                self.send(400, dict(error=str(exc)[:160]))
            except sqlite3.Error:
                self.send(503, dict(error="写入失败，请稍后重试"))

    class LoopbackServer(ThreadingHTTPServer):
        allow_reuse_address = not hasattr(socket, "SO_EXCLUSIVEADDRUSE")

        def server_bind(self):
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            super().server_bind()

    server = LoopbackServer(("127.0.0.1", port), Handler)
    # The bare loopback URL follows the launcher's choice, not a database preference.
    server.default_english = (lang or getattr(store, "demo_language", "zh")) == "en"
    server.hostport = f"127.0.0.1:{server.server_port}"
    server.url = "http://" + server.hostport
    return server
