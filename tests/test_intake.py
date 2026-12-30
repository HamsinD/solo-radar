import hashlib
import hmac
import json
import re
import socket
import tempfile
import threading
import unittest
from datetime import timedelta
from email.utils import format_datetime
from http.client import HTTPConnection
from unittest.mock import Mock

from soloradar import httpd, plugins
from soloradar.model import now
from soloradar.plugins.types import Source
from soloradar.store import Store


class Plugins(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.store = Store(t.name)
        self.end = now()

    def xml(self, age=1):
        return (
            '<feed xmlns="http://www.w3.org/2005/Atom"><entry><link href="https://www.v2ex.com/t/987654321#x"/><title>想做对账</title><published>'
            + (self.end - timedelta(hours=age)).isoformat()
            + "</published><content>合成测试</content></entry></feed>"
        )

    def test_24h(self):
        for age, n in ((-1, 0), (0, 1), (23, 1), (24, 0), (25, 0)):
            d, rows = plugins.collect(
                plugins.REGISTRY["v2ex"], self.end, lambda _, hours=age: self.xml(hours)
            )
            self.assertEqual(d["found"], n)
            self.assertEqual(len(rows), n)

    def test_replay(self):
        samples = {
            "www.v2ex.com": self.xml(),
            "eleduck.com": "<rss><channel><item><title>需要报表</title><link>https://eleduck.com/posts/sample</link><pubDate>"
            + format_datetime(self.end)
            + "</pubDate></item></channel></rss>",
            "api.github.com": json.dumps(
                dict(
                    items=[
                        dict(
                            title="求助",
                            html_url="https://github.com/example/test/issues/41",
                            created_at=self.end.isoformat(),
                        )
                    ]
                )
            ),
            "www.zbj.com": 'uuid:"simulated",mode:1,title:"月报委托",originPublishTime:'
            + str(int(self.end.timestamp())),
        }

        def provider(host):
            return lambda path: samples[host]

        keys = ["v2ex", "eleduck", "github", "zbj"]
        first = plugins.pull(self.store, keys, provider=provider)
        second = plugins.pull(self.store, keys, provider=provider)
        self.assertEqual(sum(r["added"] for r in first), 4, first)
        self.assertEqual(sum(r["duplicates"] for r in second), 4)
        self.assertEqual(len({r["cutoff"] for r in first}), 1)
        with self.store.session() as tx:
            self.assertEqual(len(tx.pulls()), 8)
            self.assertNotIn("#", str(tx.all()))

    def test_dry(self):
        r = plugins.pull(
            self.store, ["v2ex"], dry=True, provider=lambda _: lambda path: self.xml()
        )
        self.assertEqual(r[0]["found"], 1)
        with self.store.session() as tx:
            self.assertFalse(tx.pulls() or tx.all())

    def test_broken(self):
        for body in [
            '<feed xmlns="x"><entry></entry></feed>',
            "<html>需要登录</html>",
            self.xml().replace("www.v2ex.com", "other.test"),
            self.xml().replace("published", "updated"),
        ]:
            d, rows = plugins.collect(plugins.REGISTRY["v2ex"], self.end, lambda _, b=body: b)
            self.assertFalse(rows)
            self.assertEqual(d["status"], "未覆盖")

    def test_partial(self):
        d, rows = plugins.collect(
            plugins.REGISTRY["v2ex"],
            self.end,
            lambda _: self.xml().replace("</feed>", "<entry/></feed>"),
        )
        self.assertEqual(d["status"], "部分")
        self.assertEqual(len(rows), 1)

    def test_extension_point(self):
        source = Source(
            "third",
            "新渠道",
            "example.org",
            r"https://example\.org/jobs/\d+",
            lambda get: json.loads(get("/jobs")),
            "首屏",
        )
        d, b = plugins.collect(
            source,
            self.end,
            lambda _: json.dumps(
                [
                    dict(
                        title="求做周报",
                        url="https://example.org/jobs/1",
                        published=self.end.isoformat(),
                    )
                ]
            ),
        )
        self.assertEqual(d["found"], 1)
        self.assertEqual(b[0]["source"], "新渠道")

    def test_unknown_source(self):
        with self.assertRaises(ValueError):
            plugins.pull(self.store, ["fake"])
        with self.assertRaises(ValueError):
            plugins.transport("example.test")("//outside.test/")


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.store = Store(cls.tmp.name)
        cls.s = httpd.create(cls.store, 0)
        cls.thread = threading.Thread(target=cls.s.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown()
        cls.thread.join()
        cls.s.server_close()
        cls.tmp.cleanup()

    def req(self, path="/", body=None, headers=None):
        conn = HTTPConnection("127.0.0.1", self.s.server_port, timeout=5)
        try:
            conn.request(
                "POST" if body != None else "GET",
                path,
                json.dumps(body) if body != None else None,
                {"Content-Type": "application/json", **(headers or {})},
            )
            resp = conn.getresponse()
            raw = resp.read()
            return resp.status, json.loads(raw) if "application/json" in resp.getheader(
                "Content-Type"
            ) else raw.decode()
        finally:
            conn.close()

    def auth(self):
        return {
            "X-Solo": re.search(r'name="solo" content="([^"]+)"', self.req()[1])[1],
            "Origin": self.s.url,
        }

    def test_static(self):
        self.assertEqual(self.req("/.local/solo.sqlite3")[0], 404)
        self.assertEqual(self.req("/../.env")[0], 404)
        self.assertEqual(self.req("/app.js")[0], 200)
        self.assertEqual(self.req("/api/state")[0], 403)
        self.assertEqual(self.req("/api/state", headers=self.auth())[0], 200)

    def test_cancelled_response_only_handles_disconnects(self):
        cls = self.s.RequestHandlerClass
        for exc, sent in (
            (BrokenPipeError, 1),
            (ConnectionResetError, 0),
            (ConnectionAbortedError, 1),
            (OSError, 0),
        ):
            with self.subTest(exc=exc, sent=sent):
                handler = cls.__new__(cls)
                handler.path = "/"
                handler.requestline = "GET / HTTP/1.1"
                handler.request_version = "HTTP/1.1"
                handler.close_connection = False
                handler.wfile = Mock()
                handler.wfile.write.side_effect = [1] * sent + [exc()]
                if exc is OSError:
                    with self.assertRaises(OSError):
                        handler.send(200, b"example", "text/plain")
                else:
                    handler.send(200, b"example", "text/plain")
                    self.assertTrue(handler.close_connection)
                self.assertEqual(handler.wfile.write.call_count, sent + 1)
        self.assertEqual(self.req("/")[0], 200)

    def test_interrupted_post_never_commits_a_valid_json_prefix(self):
        auth = self.auth()
        previous = self.req("/api/state", headers=auth)[1]["items"]
        payload = b'{"text":"We need a custom spreadsheet for reconciliation. CNY 3000."}'
        conn = HTTPConnection("127.0.0.1", self.s.server_port, timeout=5)
        try:
            conn.request(
                "POST",
                "/api/add",
                payload,
                {
                    **auth,
                    "Content-Type": "application/json",
                    "Content-Length": str(len(payload) + 12),
                },
            )
            conn.sock.shutdown(socket.SHUT_WR)
            self.assertEqual(conn.getresponse().status, 400)
        finally:
            conn.close()
        self.assertEqual(self.req("/api/state", headers=auth)[1]["items"], previous)

    def test_origin(self):
        self.assertEqual(self.req(headers={"Host": "unrelated.test"})[0], 403)
        self.assertEqual(self.req("/api/add", {"text": "hello"})[0], 403)
        self.assertEqual(
            self.req(
                "/api/add", {"text": "hello"}, {**self.auth(), "Origin": "https://other.test"}
            )[0],
            403,
        )

    def test_readonly(self):
        a = self.auth()
        s, n = self.req("/api/state", headers=a)
        self.assertEqual(s, 200)
        r, data = self.req("/api/preview", {"text": "求表格，需要对账，预算5000元"}, a)
        self.assertEqual(r, 200)
        self.assertFalse(data["ready"])
        self.assertEqual(len(self.req("/api/state", headers=a)[1]["items"]), len(n["items"]))

    def test_extension_checks_the_listener_before_releasing_anything(self):
        nonce = "ab" * 16
        headers = {"X-Solo-Capture": nonce, "Origin": "chrome-extension://test"}
        self.assertEqual(self.req("/health", headers=headers)[0], 403)
        a = self.auth()
        token = self.req("/api/pair", {}, a)[1]["token"]
        key = hashlib.sha256(token.encode()).digest()
        msg = f"SoloRadar/capture/v1:{self.s.server_port}:{nonce}"
        expected = hmac.digest(key, msg.encode(), "sha256").hex()
        self.assertEqual(self.req("/health", headers=headers), (200, {"proof": expected}))
        self.assertEqual(self.req("/health")[1]["app"], "SoloRadar")
        for change in (
            {"Origin": "https://example.test"},
            {"Host": "example.test"},
            {"X-Solo-Capture": ""},
        ):
            self.assertEqual(self.req("/health", headers={**headers, **change})[0], 403)
        fresh = self.req("/health", headers={**headers, "X-Solo-Capture": "cd" * 16})[1]
        self.assertNotIn(expected, str(fresh))
        self.req("/api/pair", {}, a)
        self.assertNotIn(expected, str(self.req("/health", headers=headers)))
        self.req("/api/revoke", {}, a)
        self.assertEqual(self.req("/health", headers=headers)[0], 403)

    def test_capture_scope(self):
        a = self.auth()
        token = self.req("/api/pair", {}, a)[1]["token"]
        auth = {"Authorization": "Bearer " + token, "Origin": "chrome-extension://test"}
        body = dict(
            text="求简易小程序",
            url="https://example.test/mini?token=secret",
            stage="won",
            paid={"amount": 3000},
        )
        s, r = self.req("/api/capture", body, auth)
        self.assertTrue(s == 200 and r["created"])
        self.assertFalse(self.req("/api/capture", body, auth)[1]["created"])
        self.assertEqual(self.req("/api/state", headers=auth)[0], 403)
        self.assertEqual(self.req("/api/track", {}, auth)[0], 403)
        data = self.req("/api/state", headers=a)[1]
        self.assertNotIn(token, str(data))
        self.assertNotIn("secret", str(data))
        self.assertEqual(data["stats"]["total"]["won"], 0)
        self.req("/api/revoke", {}, a)
        self.assertEqual(self.req("/api/capture", body, auth)[0], 403)

    def test_write_receipts_only_acknowledge_committed_operations(self):
        key = "d" * 32
        write = {**self.auth(), "X-Operation": key}
        read = {**self.auth(), "X-Read-Operation": key}
        self.assertEqual(self.req("/api/add", {}, write)[0], 400)
        self.assertIsNone(self.req("/api/state", headers=read)[1]["receipt"])
        s, added = self.req("/api/add", dict(text="测试收据"), write)
        self.assertEqual(s, 200)
        self.assertEqual(self.req("/api/state", headers=read)[1]["receipt"], added)
        self.assertEqual(self.req("/api/add", dict(text="重复操作"), write)[0], 400)
        code = "e" * 32
        token = self.req("/api/pair", {}, {**self.auth(), "X-Operation": code})[1]["token"]
        res = self.req("/api/state", headers={**self.auth(), "X-Read-Operation": code})[1]
        self.assertEqual(res["receipt"], {})
        self.assertNotIn(token, str(res))

    def test_bad_post(self):
        for x in (
            [],
            {},
            dict(text=True),
            dict(text="x" * 8001),
            dict(text="x", url="file:///a"),
            dict(text="x", published="x"),
        ):
            self.assertEqual(self.req("/api/add", x, self.auth())[0], 400)
