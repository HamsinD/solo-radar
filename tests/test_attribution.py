"""First-touch attribution uses synthetic records and stubbed sources only."""

import sqlite3
from decimal import Decimal as D
from unittest.mock import patch

from soloradar import attribution, desk, plugins, projects
from soloradar.model import now
from soloradar.store import SCHEMA, Store, dump
from tests import test_options as opt
from tests.test_store import PAID


class Attribution(opt.Fixture):
    def setUp(self):
        super().setUp()
        self.feed = self.change("channel", value=opt.FEED)
        self.api = self.change("channel", value=opt.API)
        self.plan = self.change(
            "plan", value=dict(name="找播客", query="podcast", include=["后期", "播客", "音频"])
        )

    def pull(self, keys=None, *rows, dry=False):
        body = opt.pack(*(rows or [opt.data()]))
        xml = opt.rss()
        return plugins.pull(
            self.db,
            keys or [self.api],
            dry=dry,
            provider=lambda _: lambda path: xml if path == "/jobs" else body,
        )

    def stats(self):
        with self.db.session() as tx:
            d = projects.dashboard(tx)
        return d["stats"]["attribution"]

    def settle(self, key, **changes):
        with self.db.session(True) as tx:
            row = tx.one(key)
            if not row.get("sale"):
                row = projects.change(
                    tx,
                    dict(
                        id=key,
                        v=row["v"],
                        op="won",
                        direct="合成直接成交",
                        amount=1800,
                        reason="合成凭证",
                    ),
                )
            projects.change(
                tx,
                dict(
                    PAID,
                    id=key,
                    v=row["v"],
                    difference="合成差额",
                    on=now().date().isoformat(),
                    **changes,
                ),
            )

    def test_multi_channel_words_and_revised_payments(self):
        a, b = self.pull([self.api, self.feed])
        key = a["ids"][0]
        self.assertEqual((a["added"], b["duplicates"]), (1, 1))
        self.assertEqual(a["batch"], b["batch"])
        self.change("plan", self.plan, value=dict(name="找配音", query="配音"))
        self.pull()
        self.change("remove-plan", self.plan)
        self.change("remove-channel", self.api)
        self.settle(key)
        self.settle(key, amount=1900)
        with self.db.session(True) as tx:
            tx.track(dict(source=opt.API["name"], v=0, hours=2))
            self.assertEqual(len(tx.history(key)), 4)
            t = attribution.trace(tx, dict(id=key))
            self.assertEqual(t["total"], 2)
            self.assertEqual(t["first"]["strategy"], "找播客")
            self.assertEqual(t["first"]["words"], ["后期", "播客"])
            self.assertEqual(t["first"]["query"], "podcast")
            self.assertEqual(t["assists"][0]["strategy"], "找配音")
            self.assertEqual(t["assists"][1]["sourceKey"], self.feed)
            self.assertFalse(t["assists"][1]["query"])
            self.assertEqual(tx.pulls()[0]["sourceKey"], self.api)
            for raw in ["https://", "去杂音", "杭州", "合成凭证", "share="]:
                self.assertNotIn(raw, dump(t))
        report = self.stats()
        self.assertEqual((report["events"], report["unknown"]), (3, 0))
        for dim, expected in [
            ("channels", opt.API["name"]),
            ("plans", "找播客"),
            ("terms", "后期"),
        ]:
            groups = report[dim]
            first = groups[0]
            self.assertEqual(first["name"], expected)
            self.assertEqual(
                (first["won"], first["agreed"], first["settled"], first["gross"]),
                (1, 1800, 1, 1900),
            )
            self.assertEqual(
                (first["net"], first["hours"], first["extra"], first["allHourly"]),
                (1670, 8, 2, 167),
            )
            self.assertEqual(sum(g["count"] for g in groups), 1)
            self.assertTrue(
                all(g["assists"] and not g["net"] and g["allHourly"] is None for g in groups[1:])
            )
        self.assertEqual(
            {g["name"] for g in report["terms"]}, {"后期", "播客", "音频", "podcast", "配音"}
        )

    def test_dry_run_and_atomicity(self):
        self.pull(dry=True)
        plugins.preview_plan(self.db, dict(include=["播客"]))
        plugins.check_source(self.db, dict(v=self.v, key=self.api, sample=opt.pack(opt.data())))
        with self.assertRaises(ValueError), self.db.session(True) as tx:
            plugins.ingest(tx, '[{"text":"合法行"},{}]', "json")
        with self.db.session() as tx:
            self.assertFalse(tx.all())
            self.assertFalse(tx.pulls())
            self.assertEqual(self.stats()["events"], 0)
            self.assertEqual(tx.con.execute("SELECT count(*) FROM discoveries").fetchone()[0], 0)

    def test_mapping_is_never_guessed_during_upgrade(self):
        # Build a pre-C4 store without the discovery table, then open it normally.
        root = self.db.file.parent / "old"
        root.mkdir()
        old = projects.new(
            dict(text="求播客后期", source="旧渠道", url="https://work.example.test/jobs/99")
        )
        old["v"] = 1
        con = sqlite3.connect(root / "solo.sqlite3")
        try:
            con.executescript(SCHEMA.split("CREATE TABLE IF NOT EXISTS discoveries")[0])
            con.execute(
                "INSERT INTO leads VALUES(?,?,?)", (old["id"], projects.identity(old), dump(old))
            )
            con.execute(
                "INSERT INTO history VALUES(?,?,?,?,?)",
                (old["id"], 1, old["created"], "录入", dump(old)),
            )
            con.commit()
        finally:
            con.close()
        self.db = Store(root)
        self.v = 0
        self.feed = self.change("channel", value=opt.FEED)
        self.assertEqual(self.pull([self.feed])[0]["duplicates"], 1)
        with self.db.session() as tx:
            t = attribution.trace(tx, dict(id=old["id"]))
            self.assertIsNone(t["first"])
            self.assertEqual(t["total"], 1)
            self.assertEqual(tx.history(old["id"])[0]["row"], old)
        self.settle(old["id"])
        report = self.stats()
        self.assertEqual(report["unknown"], 1)
        self.assertEqual(report["channels"][0]["name"], "旧渠道")
        for dim in ["terms", "plans"]:
            self.assertEqual(report[dim][0]["name"], attribution.UNKNOWN)
            self.assertEqual(report[dim][0]["net"], 1580)
            self.assertEqual(report[dim][1]["assists"], 1)

    def test_manual_and_import_assists_are_paged_without_editing_history(self):
        x = self.add("求做 Excel 对账")
        with self.db.session(True) as tx:
            for _ in range(24):
                plugins.ingest(tx, dump([dict(text=x["text"], source=x["source"])]), "json")
            t = attribution.trace(tx, dict(id=x["id"]))
            self.assertFalse(t["first"]["strategy"])
            self.assertEqual((t["total"], len(t["assists"])), (24, 20))
            t = attribution.trace(tx, dict(id=x["id"], offset=20))
            self.assertEqual(len(t["assists"]), 4)
            self.assertEqual(len(tx.history(x["id"])), 1)
            for offset in [True, -1, 1.5, 10**30]:
                with self.assertRaises(ValueError):
                    attribution.trace(tx, dict(id=x["id"], offset=offset))
        self.assertEqual(self.stats()["plans"][0]["name"], "未使用策略")
        self.assertEqual(self.stats()["unknown"], 0)

    def test_split_channel_search_time_and_preserve_exact_totals(self):
        ids = []
        for i in range(3):
            self.change("plan", self.plan, value=dict(name="相同名称", query=str(i)))
            ids.append(self.pull([self.api], opt.data(link="/jobs/" + str(i)))[0]["ids"][0])
        # One unpaid lead still gets a share of the channel acquisition time.
        self.settle(ids[0], amount=10.05, cost=0)
        self.settle(ids[1], amount=10.05, cost=30)
        with self.db.session(True) as tx:
            tx.track(dict(source=opt.API["name"], hours=1, v=0))
        report = self.stats()
        self.assertEqual(len(report["plans"]), 3)
        self.assertEqual(len({p["version"] for p in report["plans"]}), 3)
        self.assertEqual(report["terms"][0]["allHourly"], 1.09)
        self.assertEqual(sorted(g["extra"] for g in report["plans"]), [0.33, 0.33, 0.34])
        for dim in ["terms", "plans", "channels"]:
            for field, total in [
                ("extra", "1"),
                ("net", "-11.91"),
                ("gross", "20.1"),
                ("hours", "16"),
                ("count", "3"),
            ]:
                self.assertEqual(sum(D(str(g[field])) for g in report[dim]), D(total))

        with self.db.session(True) as tx:
            tx.track(dict(source=opt.API["name"], hours=0.01, v=1))
        report = self.stats()
        self.assertEqual([g["extraSeconds"] for g in report["plans"]], [12, 12, 12])
        self.assertEqual(sorted(g["extra"] for g in report["plans"]), [0, 0, 0.01])

    def test_delta_invalidated_on_repeat_without_history_write(self):
        key = self.pull()[0]["ids"][0]
        self.settle(key)
        with patch.object(desk, "LIMIT", 0):
            with self.db.session() as tx:
                before = desk.snapshot(tx)
            self.pull()
            with self.db.session() as tx:
                after = desk.snapshot(tx, before["revision"])
            self.assertTrue(after["delta"])
            self.assertFalse(after["items"])
            self.assertNotEqual(before["revision"], after["revision"])
            self.assertEqual(after["stats"]["attribution"], self.stats())
            self.assertEqual(after["stats"]["attribution"]["terms"][0]["assists"], 1)

    def test_remote_and_local_casefold_once(self):
        self.change(
            "plan",
            self.plan,
            value=dict(
                name="重合关键词", query="podcast", include=["PODCAST", "Podcast", "后期"]
            ),
        )
        self.pull([self.api], opt.data(name="Podcast 后期"))
        words = {w["name"]: w for w in self.stats()["terms"]}
        self.assertEqual(set(words), {"PODCAST", "后期"})
        self.assertEqual(words["PODCAST"]["hits"], 1)
        self.assertEqual(words["后期"]["assists"], 1)

    def test_ambiguous_manual_link_does_not_create_false_assist(self):
        with self.db.session(True) as tx:
            for i in range(2):
                projects.add(
                    tx,
                    dict(
                        url="https://work.example.test/jobs/99", text=f"同一订单列表，不同项目{i}"
                    ),
                )
        info = self.pull()[0]
        self.assertEqual((info["duplicates"], info["unresolved"]), (1, 1))
        self.assertEqual(self.stats()["events"], 2)
        with self.db.session() as tx:
            self.assertEqual(len(tx.all()), 2)

    def test_demo_is_explicitly_synthetic_without_a_pull(self):
        from soloradar import demo

        store = Store(self.db.file.parent, demo=True)
        demo.seed(store)
        demo.seed(store)
        with store.session() as tx:
            d = projects.dashboard(tx)
            self.assertEqual(len(d["items"]), 12)
            self.assertFalse(tx.pulls())
            self.assertEqual(d["stats"]["total"]["net"], 5100)
            report = d["stats"]["attribution"]
            self.assertEqual((report["events"], report["unknown"]), (13, 0))
            self.assertTrue(
                any(g["name"].startswith("演示") and g["assists"] for g in report["plans"])
            )

    def test_explicit_default_port_cross_feed_one_payment(self):
        a, b = self.pull(
            [self.api, self.feed], opt.data(link="https://WORK.example.test:443/jobs/99")
        )
        self.assertEqual((a["added"], b["added"], b["duplicates"]), (1, 0, 1))
        key = a["ids"][0]
        self.settle(key)
        self.assertEqual(len(self.items()), 1)
        self.assertEqual(self.items()[0]["url"], "https://work.example.test/jobs/99")
        report = self.stats()
        self.assertEqual((report["events"], report["unknown"]), (2, 0))
        for dim in ("channels", "plans", "terms"):
            self.assertEqual(sum(g["settled"] for g in report[dim]), 1)
            self.assertEqual(sum(g["gross"] for g in report[dim]), 1800)

    def test_historical_default_ports_remain_immutable_and_searchable(self):
        with self.db.session(True) as tx:
            for old, new in (
                ("https://work.example.test:443/jobs/99", "https://work.example.test/jobs/99"),
                ("http://site.example.test:80/jobs/77", "http://site.example.test/jobs/77"),
                ("https://www.v2ex.com:443/t/7788", "https://www.v2ex.com/t/7788"),
            ):
                x = dict(text="委托音频后期", url=old)
                legacy = dict(projects.new(x), url=old)
                tx.add(legacy, projects.identity(legacy))
                history = tx.history(legacy["id"])
                if "v2ex" in old:
                    x["text"] = "平台稳定项目链接，标题已改"
                for url in (old, new):
                    row, created = projects.add(tx, dict(x, url=url + "?share=test"))
                    self.assertFalse(created)
                    self.assertEqual(row["id"], legacy["id"])
                    self.assertEqual(row["url"], old)
                    self.assertEqual(tx.history(row["id"]), history)
        info = self.pull([self.feed])[0]
        self.assertEqual((info["added"], info["duplicates"]), (0, 1))
        self.assertEqual(self.stats()["unknown"], 3)

    def test_nondefault_ports_distinct_paths_and_generic_briefs_are_not_aliases(self):
        with self.db.session(True) as tx:
            for url in [
                "https://work.example.test/jobs/99",
                "https://work.example.test:8443/jobs/99",
                "https://work.example.test:80/jobs/99",
                "https://work.example.test:443/jobs/100",
                "http://work.example.test/jobs/99",
                "http://work.example.test:443/jobs/99",
            ]:
                _, created = projects.add(tx, dict(text="委托音频后期", url=url))
                self.assertTrue(created, url)
            for url in [
                "https://work.example.test:443/jobs/99",
                "http://work.example.test:80/jobs/99",
            ]:
                _, created = projects.add(tx, dict(text="委托音频后期", url=url))
                self.assertFalse(created)
            _, created = projects.add(
                tx, dict(text="同一列表中的另一项目", url="https://work.example.test:443/jobs/99")
            )
            self.assertTrue(created)
            self.assertEqual(len(tx.all()), 7)

    def test_old_ambiguous_link_requires_unique_exact_evidence(self):
        with self.db.session(True) as tx:
            old = "https://work.example.test:443/jobs/99"
            brief = dict(projects.new(dict(text="委托音频后期", url=old)), url=old)
            tx.add(brief, projects.identity(brief))
            other, _ = projects.add(
                tx, dict(text="同一网址另一个委托", url="https://work.example.test/jobs/99")
            )
        unknown, exact = self.pull([self.api, self.feed])
        self.assertEqual(unknown["unresolved"], 1)
        self.assertEqual(exact["duplicates"], 1)
        with self.db.session() as tx:
            self.assertEqual(attribution.trace(tx, dict(id=brief["id"]))["total"], 1)
            self.assertEqual(attribution.trace(tx, dict(id=other["id"]))["total"], 0)
