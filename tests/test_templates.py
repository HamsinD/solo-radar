"""All URLs and model inputs here run against synthetic data only."""

import json
import tempfile
import unittest
from datetime import timedelta
from unittest.mock import patch

from soloradar import httpd, network, plugins, projects, settings
from soloradar.model import now
from soloradar.store import Conflict, Store

SOURCE = dict(
    url="https://list.example.test/private-list",
    postHost="work.example.test",
    kind="json",
    name="合成订阅",
)


class Templates(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.db = Store(home.name)
        self.v = 0
        self.day = now()
        request = patch("soloradar.network.request", side_effect=AssertionError("no network"))
        self.addCleanup(request.stop)
        self.network = request.start()

    def change(self, op, key="", **changes):
        reply = httpd.dispatch(
            self.db, "/api/settings", dict(v=self.v, op=op, key=key, **changes)
        )
        self.v = reply["v"]
        return reply["id"]

    def view(self, op="report", **args):
        return httpd.dispatch(self.db, "/api/templates", dict(v=self.v, op=op, **args))

    def row(self, key):
        return next(r for r in self.view()["rows"] if r["key"] == key)

    def sample(self, items=None):
        return json.dumps(
            dict(
                items=[
                    dict(
                        title="委托做Excel订单对账 · " + title,
                        url="/jobs/" + str(i),
                        published=self.day.isoformat(),
                    )
                    for i, title in enumerate(
                        ["整单预算10000元", "预算最多4000元", "整单预算50元"]
                        if items is None
                        else items
                    )
                ]
            )
        )

    def test_all_templates_use_local_fixtures_and_import_is_disabled(self):
        shelf = self.view("shelf")
        self.assertEqual(set(shelf["examples"]), {"rss", "atom", "json", "github"})
        for k in shelf["examples"]:
            result = self.view("preview", key=k)
            self.assertIn("合成委托", result["mapped"]["title"])
            self.assertIn("published", result["mapped"])
            self.assertEqual(
                self.view("preview", content=json.dumps(result["pack"]))["pack"], result["pack"]
            )
        result = self.view("preview", key="json")
        self.assertEqual(result["mapped"]["region"], "上海")
        self.assertEqual(result["mapped"]["language"], "zh-CN")
        with self.db.session() as tx:
            self.assertFalse(settings.read(tx)["channels"])
            self.assertFalse(tx.all())
        with self.assertRaises(ValueError):
            self.change("import-channel", value=SOURCE)
        for raw in (
            dict(SOURCE, headers={}),
            dict(SOURCE, postHost={"a": "b"}),
            dict(SOURCE, fields={"secret": "token"}),
        ):
            with self.assertRaises(ValueError):
                self.change("import-channel", value=raw, confirm=True)
        key = self.change("import-channel", value=SOURCE, confirm=True)
        with self.db.session() as tx:
            self.assertIn(key, settings.read(tx)["disabled"])
        with self.assertRaises(ValueError):
            self.change("import-channel", key, value=SOURCE, confirm=True)
        with self.assertRaises(ValueError):
            plugins.pull(self.db, [key])
        with self.assertRaises(Conflict):
            httpd.dispatch(self.db, "/api/templates", dict(op="export", key=key, v=0))
        self.network.assert_not_called()

    def test_export_strips_local_data_and_excludes_private_paths(self):
        key = self.change("channel", value=dict(SOURCE, url=SOURCE["url"] + "?q={query}"))
        exported = self.view("export", key=key)["pack"]
        self.assertEqual(exported["url"], "")
        for token in ("private-list", "example.test", "query", "合成订阅", "sourceKey"):
            self.assertNotIn(token, json.dumps(exported, ensure_ascii=False))
        self.assertEqual(exported["fields"], settings.FIELDS)
        self.change(
            "channel", key, value=dict(SOURCE, fields=dict(title="internalCustomerField"))
        )
        with self.assertRaises(ValueError):
            self.view("export", key=key)
        github = self.view("preview", key="github")
        self.assertEqual(github["postHost"], "github.com")
        self.assertIn("github.com/example/", github["mapped"]["url"])
        gh = github["pack"]
        ghkey = self.change(
            "channel",
            value=dict(
                name="合成议题",
                kind="json",
                url=gh["url"],
                postHost=github["postHost"],
                fields=gh["fields"],
            ),
        )
        self.assertEqual(self.view("export", key=ghkey)["pack"], gh)
        for mode in ("rss", "atom"):
            template = self.view("preview", key=mode)["pack"]
            src = self.change("channel", value=dict(name=mode, kind="feed", url=template["url"]))
            self.assertEqual(self.view("export", key=src)["pack"], template)
        self.network.assert_not_called()

    def test_unsupported_or_unsafe_files_cannot_be_imported(self):
        base = self.view("preview", key="json")["pack"]
        for edit in (
            {"url": "https://127.0.0.1/feed"},
            {"url": "https://public.example.test/?auth=secret"},
            {"url": "https://www.v2ex.com/feed/outsourcing.xml?token=test"},
            {"url": "https://www.v2ex.com/feed/outsourcing.xml"},
            {"headers": {"cookie": "token"}},
            {"name": "不共享"},
            {"fields": dict(base["fields"], secret="id")},
            {"fields": dict(base["fields"], text="__proto__.name")},
            {"fields": dict(base["fields"], title="body")},
            {"fields": dict(base["fields"], title="body.text")},
            {"fields": dict(base["fields"], text="function(){}")},
            {"sample": "private"},
            {"version": 2},
            {"version": True},
            {"format": "js"},
        ):
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                self.view("preview", content=json.dumps(dict(base, **edit)))
        for broken in ("", "x" * 8193, '{"url":"a","url":"b"}', "[[]]", "{"):
            with self.assertRaises(ValueError):
                self.view("preview", content=broken)
        self.network.assert_not_called()

    def test_dry_simulated_samples_and_unknown_receipts_are_not_formal_reads(self):
        key = self.change("channel", value=SOURCE)
        plugins.check_source(self.db, dict(key=key, v=self.v, sample=self.sample()))
        plugins.pull(self.db, [key], dry=True, provider=lambda host: lambda path: self.sample())
        plugins.pull(self.db, [key], provider=lambda host: lambda path: self.sample())
        with self.db.session(True) as tx:
            tx.record("合成订阅", dict(sourceKey=key, status="已读当前页", read=100))
        row = self.row(key)
        self.assertEqual(self.view()["ignored"], 2)
        self.assertEqual((row["legacy"], row["previous"]), (1, 0))
        for k in (
            "new",
            "lastRead",
            "latest",
            "targetShare",
            "paid",
            "received",
            "sales",
            "agreed",
        ):
            self.assertIsNone(row[k])
        self.network.assert_not_called()

    def test_formal_path_uses_first_touch_and_latest_payment(self):
        a = self.change("channel", value=SOURCE)
        b = self.change("channel", value=dict(SOURCE, name="第二来源"))
        self.network.side_effect = None
        self.network.return_value = self.sample()
        one, two = plugins.pull(self.db, [a, b])
        self.assertEqual((one["added"], two["duplicates"]), (3, 3))
        plugins.pull(self.db, [a])
        first = one["ids"][0]
        with self.db.session(True) as tx:
            projects.add(tx, dict(text="手动委托，整单预算9000元", source="合成订阅"))
            projects.change(
                tx,
                dict(id=first, v=1, op="won", amount=2900.75, reason="已确认", direct="未关联"),
            )
            for v in (2, 3):
                projects.change(
                    tx,
                    dict(
                        id=first,
                        v=v,
                        op="settled",
                        amount=2400.10 + v,
                        difference="合成调整",
                        on=self.day.date().isoformat(),
                        cost=100,
                        fee=10,
                        production=3,
                        acquisition=1,
                        rework=0,
                        meeting=0,
                        reason="最新回款",
                    ),
                )
        row = self.row(a)
        self.assertEqual((row["new"], row["priced"], row["meets"]), (3, 2, 1))
        self.assertEqual((row["budgetShare"], row["targetShare"]), (66.67, 50))
        self.assertEqual(
            (row["sales"], row["agreed"], row["paid"], row["received"]), (1, 2900.75, 1, 2403.1)
        )
        self.assertEqual((self.row(b)["new"], self.row(b)["received"]), (0, 0))
        self.assertIsNone(self.row(b)["targetShare"])
        self.assertNotIn("最新回款", str(self.view()))
        self.assertNotIn("订单对账", str(self.view()))
        self.change("channel", a, value=dict(SOURCE, name="新名称"))
        self.assertEqual(self.row(a)["received"], 2403.1)
        self.change("channel", a, value=dict(SOURCE, url="https://list.example.test/another"))
        self.assertIsNone(self.row(a)["lastRead"])
        self.assertIsNone(self.row(a)["received"])

    def test_pre_versioned_receipts_stay_separate_after_duplicate_and_recreation(self):
        key = self.change("channel", value=SOURCE)
        self.network.side_effect = None
        self.network.return_value = self.sample(["整单预算2400元"])
        original = plugins.pull(self.db, [key])[0]
        pid = original["ids"][0]
        with self.db.session(True) as tx:
            projects.change(
                tx,
                dict(id=pid, v=1, op="won", amount=2100.91, reason="合成成交", direct="线下确认"),
            )
            projects.change(
                tx,
                dict(
                    id=pid,
                    v=2,
                    op="settled",
                    amount=2100.91,
                    on=self.day.date().isoformat(),
                    cost=7.5,
                    fee=10,
                    production=4,
                    rework=1,
                    meeting=0.5,
                    acquisition=0.5,
                    reason="合成回款",
                ),
            )
            # A 0.6 receipt retains sourceKey and batch but lacks proof of endpoint revision.
            old = json.loads(tx.con.execute("SELECT detail FROM pulls").fetchone()[0])
            old.pop("sourceRevision")
            old.pop("origin")
            tx.con.execute("UPDATE pulls SET detail=?", (json.dumps(old),))
            tx.record(SOURCE["name"], dict(status="已读当前页", read=22))
        before = self.row(key)
        self.assertEqual((before["legacy"], before["previous"], before["received"]), (1, 0, None))
        self.assertEqual(plugins.pull(self.db, [key])[0]["duplicates"], 1)
        current = self.row(key)
        self.assertEqual((current["legacy"], current["previous"], current["received"]), (1, 0, 0))
        self.assertEqual(self.view()["ignored"], 2)
        self.change("channel", key, value=dict(SOURCE, url="https://list.example.test/other"))
        changed = self.row(key)
        self.assertEqual(
            (changed["legacy"], changed["previous"], changed["received"]), (1, 1, None)
        )
        self.change("remove-channel", key)
        fresh = self.change("channel", value=SOURCE)
        recreated = self.row(fresh)
        self.assertEqual(
            (recreated["legacy"], recreated["previous"], recreated["received"]), (0, 0, None)
        )
        with self.db.session() as tx:
            channels = projects.dashboard(tx)["stats"]["attribution"]["channels"]
        self.assertEqual((channels[0]["settled"], channels[0]["gross"]), (1, 2100.91))

    def test_windows_use_three_independent_dates(self):
        key = self.change("channel", value=SOURCE)
        self.network.side_effect = None
        self.network.return_value = self.sample(["整单预算10000元"])
        past = (self.day - timedelta(days=30)).isoformat()
        with patch("soloradar.attribution.stamp", return_value=past):
            result = plugins.pull(self.db, [key])[0]
        pid = result["ids"][0]
        with self.db.session(True) as tx:
            with patch("soloradar.projects.stamp", return_value=past):
                projects.change(
                    tx, dict(id=pid, v=1, op="won", amount=1100, reason="测试", direct="直接")
                )
            for days, version in ((29, 2), (30, 3)):
                projects.change(
                    tx,
                    dict(
                        id=pid,
                        v=version,
                        op="settled",
                        amount=1100,
                        on=(self.day - timedelta(days=days)).date().isoformat(),
                        cost=0,
                        fee=0,
                        production=1,
                        acquisition=0,
                        rework=0,
                        meeting=0,
                        reason="测试",
                    ),
                )
                # Date of payment is independent from discovery and sale.
                from soloradar.plugins.health import report

                g = next(x for x in report(tx, settings.read(tx))["rows"] if x["key"] == key)
                self.assertEqual((g["new"], g["sales"], g["paid"]), (0, 0, int(days == 29)))

    def test_failed_pull_does_not_fabricate_zero_or_erase_last_read(self):
        key = self.change("channel", value=SOURCE)
        self.network.side_effect = network.RemoteError("HTTP 403")
        plugins.pull(self.db, [key])
        failed = self.row(key)
        self.assertIsNone(failed["latest"]["read"])
        self.assertIsNone(failed["lastRead"])
        self.assertIsNone(failed["new"])
        self.network.side_effect = None
        self.network.return_value = self.sample([])
        plugins.pull(self.db, [key])
        self.network.side_effect = network.RemoteError("HTTP 403")
        plugins.pull(self.db, [key])
        after = self.row(key)
        self.assertEqual(after["lastRead"]["read"], 0)
        self.assertEqual(after["latest"]["status"], "未覆盖")
        self.assertEqual(after["new"], 0)
        self.assertIsNone(after["budgetShare"])
