"""Only synthetic documents and local stubs. No external requests."""

import json
import socket
import tempfile
import unittest
from datetime import timedelta
from email.utils import format_datetime
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from soloradar import httpd, network, plugins, projects, settings
from soloradar.model import now
from soloradar.store import Conflict, Store

FEED = dict(
    name="示例频道",
    kind="feed",
    url="https://feed.example.test/jobs",
    postHost="work.example.test",
)
API = dict(
    name="项目列表",
    kind="json",
    url="https://feed.example.test/list?q={query}&page=1",
    postHost="work.example.test",
    fields=dict(
        items="data.rows",
        title="name",
        url="link",
        published="date.first",
        text="body",
        region="place.city",
        budget="price",
    ),
)
CUSTOM = dict(
    name="播客后期",
    words=["播客后期", "去杂音", "a.+b"],
    tools="音频编辑器",
    production=3.5,
    cost=38,
    rework=1,
)


def rss():
    return (
        "<rss><channel><item><title>委托音频后期</title><link>https://work.example.test/jobs/99?share=1</link><pubDate>"
        + format_datetime(now())
        + "</pubDate></item></channel></rss>"
    )


def data(**change):
    return dict(
        dict(
            name="求播客后期",
            link="/jobs/99",
            date=dict(first=now().isoformat()),
            body="需要去杂音",
            place=dict(city="杭州"),
            price=2400,
        ),
        **change,
    )


def pack(*rows):
    return json.dumps(dict(data=dict(rows=rows)))


class Fixture(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = Store(self.temp.name)
        self.v = 0

    def change(self, op, key="", **values):
        result = httpd.dispatch(
            self.db, "/api/settings", dict(op=op, v=self.v, key=key, **values)
        )
        self.v = result["v"]
        return result["id"]

    def add(self, text):
        with self.db.session(True) as tx:
            ret, _ = projects.add(tx, dict(text=text))
            return ret

    def items(self):
        with self.db.session() as tx:
            return projects.dashboard(tx)["items"]


class Options(Fixture):
    def test_isolation_and_literal_terms(self):
        self.add("需要播客后期")
        key = self.change("service", value=CUSTOM)
        self.add("需要播客后期，三天内")
        new, old = self.items()
        self.assertEqual(new["analysis"]["service"], key)
        self.assertEqual(new["analysis"]["plan"]["production"], 3.5)
        self.assertFalse(old["analysis"]["service"])
        self.assertFalse(
            httpd.dispatch(self.db, "/api/preview", dict(text="需要axxxb"))["service"]
        )
        self.assertEqual(
            httpd.dispatch(self.db, "/api/preview", dict(text="需要a.+b"))["service"], key
        )
        with tempfile.TemporaryDirectory() as tmp:
            self.assertFalse(
                httpd.dispatch(Store(tmp), "/api/preview", dict(text="需要播客后期"))["service"]
            )
        self.change("service", key, value=dict(CUSTOM, name="新版", production=10))
        self.assertEqual(self.items()[0]["analysis"]["plan"]["production"], 3.5)
        self.assertEqual(
            httpd.dispatch(self.db, "/api/preview", dict(text="需要播客后期"))["plan"][
                "production"
            ],
            10,
        )
        self.change("switch-service", key, enabled=False)
        self.assertFalse(
            httpd.dispatch(self.db, "/api/preview", dict(text="需要播客后期"))["service"]
        )
        self.assertEqual(self.items()[0]["analysis"]["name"], "播客后期")
        with self.assertRaisesRegex(ValueError, "历史"):
            self.change("remove-service", key)
        with self.db.session() as tx:
            self.assertEqual(len(tx.history(new["id"])), 1)
            self.assertEqual(len(tx.history(old["id"])), 1)

    def test_switch_builtin_and_skills(self):
        original = self.add("需要 Excel 对账")
        self.change("switch-service", "sheets", enabled=False)
        self.assertFalse(
            httpd.dispatch(self.db, "/api/preview", dict(text="需要 Excel 对账"))["service"]
        )
        self.assertEqual(self.items()[0]["analysis"]["service"], "sheets")
        self.change("switch-service", "sheets", enabled=True)
        sid = self.change("service", value=CUSTOM)
        opts = dict(skills={sid: dict(status="已实测", sample="合成短片去噪导出")}, v=0)
        httpd.dispatch(self.db, "/api/profile", opts)
        with self.db.session(True) as tx:
            row = projects.change(
                tx, dict(op="facts", facts=dict(service=sid), v=1, id=original["id"])
            )
            self.assertTrue(projects.enriched(row, *tx.context())["analysis"]["validated"])
            self.assertEqual(projects.dashboard(tx)["abilities"][0]["name"], "播客后期")
        self.change("service", sid, value=dict(CUSTOM, production=2))
        self.assertEqual(self.items()[0]["analysis"]["plan"]["production"], 3.5)
        with self.assertRaises(ValueError):
            self.change("remove-service", sid)
        unused = self.change("service", value=dict(CUSTOM, name="备用"))
        self.change("remove-service", unused)

    def test_conflict_and_validation(self):
        self.change("finish")
        with self.assertRaises(Conflict):
            httpd.dispatch(self.db, "/api/settings", dict(op="finish", v=0))
        for invalid in (
            {"words": ""},
            {"production": 0},
            {"production": -1},
            {"name": "x" * 200},
            {"question": "vx: 12345678"},
        ):
            with self.assertRaises(ValueError):
                self.change("service", value=dict(CUSTOM, **invalid))
        for invalid in (
            dict(hours=0),
            dict(hours=721),
            dict(hours=0.1),
            dict(minimum=201, maximum=200),
            dict(mode="regex"),
            dict(query="https://private.example/test"),
        ):
            with self.assertRaises(ValueError):
                self.change("plan", value=dict(name="策略", **invalid))

    def test_preset_version_and_source_constraints(self):
        key = self.change("channel", value=FEED)
        with self.assertRaises(ValueError):
            self.change("channel", value=FEED)
        pk = self.change("plan", value=dict(name="除广告", exclude="广告、全职"))
        self.change("select", "priced")
        self.change("select", pk)
        self.change("remove-plan", pk)
        with self.db.session() as tx:
            self.assertEqual(settings.read(tx)["selected"], "recent")
        for source in (key, "v2ex"):
            self.change("switch-channel", source, enabled=False)
            with self.assertRaises(ValueError):
                plugins.pull(self.db, [source])
            self.change("switch-channel", source, enabled=True)
        with self.assertRaises(Conflict):
            plugins.pull(self.db, [key], version=0)
        with self.assertRaises(ValueError):
            self.change("remove-channel", "v2ex")
        self.change("remove-channel", key)
        with self.assertRaises(ValueError):
            plugins.pull(self.db, [key])

    def test_feeds_dedup_and_no_personal_data(self):
        key = self.change("channel", value=FEED)
        k2 = self.change("channel", value=API)
        self.change("plan", value=dict(name="音频", query="播客 or 旁白"))
        seen = []

        def reply(path):
            seen.append(path)
            return rss() if path == "/jobs" else pack(data())

        with patch(
            "soloradar.network.request",
            side_effect=lambda url, **opts: reply(url.removeprefix("https://feed.example.test")),
        ):
            details = plugins.pull(self.db, [key, key, k2])
        self.assertEqual(len(seen), 2)
        self.assertEqual(parse_qs(urlsplit(seen[1]).query)["q"], ["播客 or 旁白"])
        self.assertEqual(sum(r["added"] for r in details), 1)
        self.assertEqual(sum(r["duplicates"] for r in details), 1)
        self.assertFalse(details[0]["remote"])
        self.assertTrue(details[1]["remote"])
        self.assertNotIn("share=", str(self.items()))
        self.change("remove-channel", key)
        self.assertEqual(len(self.items()), 1)

    def test_probes_and_json_suggestion(self):
        check = lambda **p: plugins.check_source(self.db, dict(v=self.v, **p))
        with patch("soloradar.network.request") as fetch:
            item = dict(data(), created_at=now().isoformat())
            value = dict(API, fields={})
            r = check(value=value, sample=pack(item))
            self.assertEqual(r["status"], "未覆盖")
            self.assertEqual(r["suggestions"]["items"], "data.rows")
            mapped = check(value=dict(API, fields=r["suggestions"]), sample=pack(item))
            self.assertEqual(mapped["found"], 1)
            r = check(value=API, sample=pack(data()))
            self.assertEqual(r["found"], 1)
            self.assertFalse(r["remote"])
            with self.assertRaises(ValueError):
                check(value=API)
            with self.assertRaises(ValueError):
                check(value=API, consent=True)
            fetch.assert_not_called()
        with self.db.session() as tx:
            self.assertFalse(tx.pulls() or tx.all())

    def test_mapping_proposals_probe_only_once_and_require_usable_rows(self):
        cfg = dict(API, url="https://feed.example.test/jobs", fields={"budget": "price"})
        for url, show in (("/jobs/2", True), ("/verify/login", False)):
            payload = pack(dict(data(link=url), created_at=now().isoformat()))
            with patch("soloradar.network.request", return_value=payload) as fetch:
                result = plugins.check_source(self.db, dict(value=cfg, v=0, consent=True))
                self.assertEqual(show, bool(result["suggestions"]))
                if show:
                    self.assertEqual(result["suggestions"]["budget"], "price")
                self.assertEqual(fetch.call_count, 1)

    def test_search_reasons_and_time(self):
        key = self.change("channel", value=API)
        with patch("soloradar.network.request") as fetch:
            self.assertEqual(plugins.pull(self.db, [key])[0]["status"], "未覆盖")
            fetch.assert_not_called()
        self.change(
            "plan",
            value=dict(
                name="本地筛选",
                query="播客",
                mode="all",
                include=["播客", "去杂音"],
                exclude="全职",
                language="zh",
                minimum=1000,
                maximum=2800,
                regions="上海，杭州",
                hours=48,
            ),
        )
        rows = [
            data(),
            data(name="全职播客"),
            data(name="图片单"),
            data(place={"city": "合肥"}),
            data(price=800),
            data(price="9000元以内"),
            data(date={"first": (now() - timedelta(hours=72)).isoformat()}),
            data(date={"first": None}),
        ]
        r = plugins.pull(self.db, [key], provider=lambda h: lambda path: pack(*rows))[0]
        self.assertEqual(
            (r["read"], r["outside"], r["invalid"], r["found"], r["filtered"]), (8, 1, 1, 1, 5)
        )
        self.assertEqual(r["filters"], dict(exclude=1, include=1, regions=1, budget=2))
        self.assertEqual(self.items()[0]["analysis"]["budget"]["low"], 2400)
        self.assertFalse(self.items()[0]["analysis"]["confirmed"])
        self.assertTrue(
            plugins.feeds.match(
                {}, "中文", settings.strategy(dict(name="外文", language="en"), "t")
            )
        )
        self.assertFalse(
            plugins.feeds.match(
                {}, "Remote project", settings.strategy(dict(name="外文", language="en"), "t")
            )
        )

    def test_rehearsal_uses_historical_first_published_not_intake(self):
        end = now()
        with self.db.session(True) as tx:
            for i, (text, h) in enumerate(
                [
                    ("求播客后期，预算 3000 元", 1),
                    ("求播客后期，每期 2000 元", 2),
                    ("求播客后期，预算 800 元", 3),
                    ("求播客后期", 24),
                    ("全职播客制作", 1),
                    ("有偿剪辑", 1),
                    ("求播客后期，预算 9999 元", None),
                ]
            ):
                projects.add(
                    tx,
                    dict(
                        text=text,
                        title="旧样本" + str(i),
                        published=(end - timedelta(hours=h)).isoformat() if h else "",
                    ),
                )
        with (
            patch("soloradar.network.request") as fetch,
            patch("soloradar.plugins.now", return_value=end),
        ):
            result = httpd.dispatch(
                self.db,
                "/api/plan-preview",
                dict(include="播客", exclude="全职", hours=24, minimum=1000, query="ignored"),
            )
            self.assertEqual(
                (result["read"], result["found"], result["outside"], result["invalid"]),
                (7, 1, 1, 1),
            )
            self.assertEqual(result["examples"], ["旧样本0"])
            self.assertEqual(result["filters"], dict(include=1, exclude=1, budget=2))
            fetch.assert_not_called()
        with self.db.session() as tx:
            self.assertEqual(len(tx.all()), 7)
            self.assertEqual(settings.read(tx)["v"], 0)
            self.assertFalse(tx.pulls())

    def test_atom_and_invalid_responses(self):
        doc = (
            '<feed xmlns="urn:atom"><entry><title>招募播客后期</title><published>'
            + now().isoformat()
            + '</published><link href="/jobs/1"/></entry></feed>'
        )

        def test(value=FEED, sample=doc):
            return plugins.check_source(self.db, dict(v=0, value=value, sample=sample))

        self.assertEqual(test()["found"], 1)
        for sample in (
            doc.replace("published", "updated"),
            doc.replace("/jobs/1", "https://unknown.test/x"),
            "<!DOCTYPE feed>" + doc,
            "<html>登录</html>",
            "<rss/>",
        ):
            self.assertEqual(test(sample=sample)["status"], "未覆盖")
        for sample in (
            "not-json",
            pack(data(link="http://work.example.test/insecure")),
            pack(data(link="/")),
            pack(data(date=dict(first="2025-01-01"))),
            json.dumps(dict(code=403, data=dict(rows=[]))),
        ):
            self.assertEqual(test(API, sample)["status"], "未覆盖")
        self.assertEqual(test(API, pack())["status"], "当前页为空")

    def test_restricted_or_noncanonical_source_never_proposes_import(self):
        for blocked in [{"captcha": True}, {"status": 429}, {"requires_login": True}]:
            value = json.loads(pack(data()))
            value.update(blocked)
            x = plugins.check_source(self.db, dict(v=0, value=API, sample=json.dumps(value)))
            self.assertEqual(x["status"], "未覆盖")
            self.assertFalse(x["suggestions"] or x["examples"])
        for path in (
            "/jobs?id=2",
            "/job?projectId=4",
            "/login/start",
            "/jobs#/item/2",
            "/verify/123",
        ):
            result = plugins.check_source(
                self.db, dict(v=0, value=API, sample=pack(data(link=path)))
            )
            self.assertEqual(result["invalid"], 1)
            self.assertFalse(result["examples"] or result["suggestions"])

    def test_disabled_sample_and_fake_write(self):
        key = self.change("channel", value=API)
        self.change("plan", value=dict(name="模板", query="公开"))
        sample = pack(dict(data(), facts={"role": "买方"}, stage="won", paid={"amount": 999}))
        r = plugins.pull(self.db, [key], provider=lambda h: lambda p: sample)[0]
        self.assertEqual(r["added"], 1)
        x = self.items()[0]
        self.assertEqual(x["stage"], "open")
        self.assertFalse(x.get("paid"))
        self.assertFalse(x["analysis"]["ready"])


class Destinations(unittest.TestCase):
    def test_public_and_local_boundaries(self):
        for bad in (
            "http://domain.test/q",
            "https://x.y:8081",
            "https://127.0.0.1/x",
            "https://[::1]/",
            "file:///etc/hosts",
            "https://u:p@domain.test/x",
            "https://domain.test/a#private",
            "https://localhost/test",
            "https://domain.test/%2e%2e/a",
            "https://domain.test/q?api_key=private",
            "https://domain.test/q?token=x",
            "https://domain.test/?q=pre{query}",
            "https://domain.test/oauth/secret",
            "https://domain.test/x?session=private",
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                network.endpoint(bad, feed=True)
        for bad in (
            "http://localhost/v1",
            "http://127.0.0.1:22/v1",
            "http://model.test:1234/v1",
            "http://127.0.0.1:9000/v1?param=2",
        ):
            with self.assertRaises(ValueError):
                network.endpoint(bad, local=True)
        self.assertTrue(network.endpoint("http://127.0.0.1:11434/v1", local=True))
        with self.assertRaises(ValueError):
            network.request(
                "http://127.0.0.1:11434/v1/chat/completions", local=True, secret="never", body={}
            )

    def test_resolution_and_denial(self):
        for address in (
            "127.0.0.1",
            "::1",
            "192.168.0.14",
            "169.254.169.254",
            "fc00::1",
            "::ffff:127.0.0.1",
            "224.0.0.1",
            "0.0.0.0",
            "100.64.0.1",
            "64:ff9b::c000:201",
        ):
            self.assertFalse(network.safe_ip(address), address)

        def info(ip):
            return (socket.AF_INET, 1, 6, "", (ip, 443))

        with (
            patch("socket.getaddrinfo", return_value=[info("8.8.8.8"), info("127.0.0.1")]),
            patch("socket.create_connection") as connect,
        ):
            with self.assertRaisesRegex(network.RemoteError, "公网"):
                network.request("https://api.example.test/doc")
            connect.assert_not_called()

    def test_fixed_entry_addresses_pass_transport_without_external_access(self):
        paths = []

        def inspect(host):
            def fetch(path):
                checked = network.endpoint("https://" + host + path, feed=True)
                self.assertEqual(checked.hostname, host)
                paths.append(host)
                raise network.RemoteError("测试时停止")

            return fetch

        for src in plugins.REGISTRY.values():
            with self.assertRaises(network.RemoteError):
                list(src.read(inspect(src.host)))
        self.assertEqual(set(paths), {s.host for s in plugins.REGISTRY.values()})

    def test_public_transport_matches_dial_host_and_tls_and_caps_bytes(self):
        with (
            patch("soloradar.network.resolve", return_value="8.8.8.8") as resolve,
            patch("socket.create_connection") as connect,
            patch("ssl.create_default_context") as tls,
            patch("http.client.HTTPConnection") as http,
        ):
            response = http.return_value.getresponse.return_value.__enter__.return_value
            response.status = 200
            response.getheader.return_value = "identity"
            response.read.return_value = b'{"items":[]}'
            self.assertEqual(
                network.request("https://custom.example.test/jobs?p=5"), '{"items":[]}'
            )
            self.assertEqual(resolve.call_count, 1)
            self.assertEqual(connect.call_args.args[0], ("8.8.8.8", 443))
            tls.return_value.wrap_socket.assert_called_once_with(
                connect.return_value, server_hostname="custom.example.test"
            )
            args = http.return_value.request.call_args.args
            self.assertEqual(args[:3], ("GET", "/jobs?p=5", None))
            self.assertNotIn("Authorization", args[-1])
            self.assertNotIn("Cookie", args[-1])
            self.assertEqual(response.read.call_args.args[0], 2_000_001)
            response.status = 302
            with self.assertRaisesRegex(network.RemoteError, "302"):
                network.request(
                    "https://custom.example.test/v1/chat/completions",
                    body={"messages": []},
                    secret="temporary",
                )
            self.assertEqual(
                http.return_value.request.call_args.args[-1]["Authorization"], "Bearer temporary"
            )
            self.assertEqual(connect.call_count, 2)
            response.status = 200
            response.read.return_value = b"a" * 262145
            with self.assertRaisesRegex(network.RemoteError, "大小限制"):
                network.request("https://custom.example.test/v1/chat/completions", body={})
            response.getheader.return_value = "gzip"
            with self.assertRaisesRegex(network.RemoteError, "压缩响应"):
                network.request("https://custom.example.test/jobs")

    def test_invalid_parameter_does_not_echo(self):
        with self.assertRaises(ValueError) as exc:
            network.endpoint("https://custom.example.test/list?private-value", feed=True)
        self.assertNotIn("private-value", str(exc.exception))
        with self.assertRaises(ValueError):
            settings.channel(dict(API, fields=dict(items="q" * 45)), "bad")

    def test_network_failures_are_bounded(self):
        with patch("soloradar.network._exchange", side_effect=TimeoutError()):
            with self.assertRaisesRegex(network.RemoteError, "超时"):
                network.request("https://example.test/path")
        with patch("soloradar.network._exchange", side_effect=ValueError("sensitive")):
            with self.assertRaises(network.RemoteError) as err:
                network.request("https://example.test/path")
            self.assertNotIn("sensitive", str(err.exception))
