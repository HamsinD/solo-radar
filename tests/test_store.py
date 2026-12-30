import tempfile
import unittest
from datetime import timedelta

from soloradar import demo, plugins, projects
from soloradar.model import now
from soloradar.store import Conflict, Store
from tests.test_pricing import CONFIG, FACTS, QUOTE

PAID = dict(
    op="settled",
    amount=1800,
    production=5,
    rework=1,
    acquisition=1,
    meeting=1,
    cost=40,
    fee=10,
    reason="已核对合成回单",
)


class Ledger(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(tmp.name)
        with self.store.session(True) as tx:
            tx.configure(dict(CONFIG, v=0))

    def add(self, text="求做 Excel 对账，预算1800元", **kw):
        with self.store.session(True) as tx:
            return projects.add(tx, dict(text=text, **kw))[0]

    def change(self, row, op, **kw):
        with self.store.session(True) as tx:
            return projects.change(tx, dict(id=row["id"], v=row["v"], op=op, **kw))

    def stats(self):
        with self.store.session() as tx:
            return projects.dashboard(tx)

    def sent(self, i=1, source="A", quote=QUOTE):
        r = self.add("需要 Excel 对账，项目编号 " + str(i), source=source)
        r = self.change(r, "facts", facts=FACTS)
        r = self.change(r, "plan", plan=quote)
        r = self.change(r, "quoted")
        return r

    def pay(self, r, **kw):
        return self.change(r, **dict(dict(PAID, on=now().date().isoformat()), **kw))

    def full(self, i=1, source="A", **overrides):
        r = self.sent(i, source)
        r = self.change(r, "won", amount=1800, reason="合成验收", quote=1)
        return self.pay(r, **overrides)

    def test_idempotence(self):
        r = self.add(url="https://www.v2ex.com/t/999991#reply3")
        r = self.change(r, "memo", note="保留")
        x = self.add("同一地址再出现", url="https://www.v2ex.com/t/999991?token=secret")
        self.assertEqual(x, r)
        y = self.add(url="https://www.v2ex.com/t/999992")
        self.assertNotEqual(x["id"], y["id"])
        self.assertEqual(len(self.stats()["items"]), 2)

    def test_rounded_earnings_do_not_cross_the_goal(self):
        self.full(cost=20.01)
        actual = self.stats()["stats"]["total"]
        self.assertEqual(actual["hourly"], 200)
        self.assertFalse(actual["meetsTarget"])
        self.assertFalse(actual["allMeetsTarget"])
        with self.store.session(True) as tx:
            tx.configure(dict(CONFIG, target=199.99, v=1))
            tx.track(dict(v=0, source="A", hours=0.01))
        actual = self.stats()["stats"]["total"]
        self.assertTrue(actual["meetsTarget"])
        self.assertFalse(actual["allMeetsTarget"])
        self.assertEqual(actual["hourlyDifference"], 0.25)

    def test_stale(self):
        r = self.add()
        self.change(r, "memo", note="新版")
        with self.assertRaises(Conflict):
            self.change(r, "memo", note="旧版")
        with self.store.session() as tx:
            self.assertEqual(tx.one(r["id"])["note"], "新版")
            self.assertEqual(len(tx.history(r["id"])), 2)

    def test_explicit_freshness(self):
        old = (now() - timedelta(days=79)).isoformat()
        r = self.add(published=old)
        r = self.change(r, "facts", facts=FACTS)
        r = self.change(r, "plan", plan=QUOTE)
        r = self.change(r, "replied", reason="收到既往回复")
        self.assertFalse(self.stats()["items"][0]["analysis"]["ready"])
        for why in ("", "待确认", "已结单"):
            with self.assertRaises(ValueError):
                self.change(r, "facts", facts=FACTS, confirmActive=True, confirmReason=why)
        r = self.change(
            r, "facts", facts=FACTS, confirmActive=True, confirmReason="买方今天确认仍开放"
        )
        self.assertEqual(r["plan"]["price"], 1800)
        self.assertEqual(r["published"], old)
        self.assertTrue(r["verifiedAt"])
        a = self.stats()["items"][0]["analysis"]
        self.assertTrue(a["ready"] and a["robust"])
        self.assertFalse(a["recent"] or a["stale"])
        self.assertEqual(self.change(r, "quoted")["stage"], "quoted")

    def test_profile_conflict(self):
        with self.assertRaises(Conflict), self.store.session(True) as tx:
            tx.configure(dict(CONFIG, v=0))

    def test_draft_and_sent(self):
        r = self.add()
        with self.assertRaises(ValueError):
            self.change(r, "quoted")
        r = self.change(r, "plan", plan=QUOTE)
        self.assertEqual(self.stats()["stats"]["total"]["quoted"], 0)
        with self.assertRaises(ValueError):
            self.change(r, "quoted")
        r = self.change(r, "quoted", reason="已有报价补录")
        self.assertEqual(self.stats()["stats"]["total"]["quoted"], 1)
        with self.assertRaises(ValueError):
            self.change(r, "quoted", reason="同一版")
        self.assertEqual(self.stats()["stats"]["total"]["settled"], 0)

    def test_direct_requires_reason(self):
        r = self.add()
        with self.assertRaises(ValueError):
            self.change(r, "won", amount=0.01, reason="测试")
        r = self.change(r, "won", amount=1800, reason="模拟确认", direct="电话直接约定")
        self.pay(r)
        g = self.stats()
        self.assertEqual(g["stats"]["total"]["direct"], 1)
        self.assertEqual(g["stats"]["total"]["accepted"], 0)
        self.assertFalse(g["calibration"])

    def test_changes(self):
        r = self.sent()
        r = self.change(r, "facts", facts=dict(FACTS, scope="全新范围"))
        self.assertIsNone(r["plan"])
        with self.assertRaises(ValueError):
            self.change(r, "won", amount=1800, quote=1, reason="已同意")
        with self.assertRaises(ValueError):
            self.change(r, "won", amount=1800, quote=99, reason="不存在")

    def test_organizational_tag_uses_same_basis_at_all_three_gates(self):
        r = self.sent()
        first = r["quotes"][0]
        r = self.change(r, "facts", facts=dict(FACTS, niche="门店账单"))
        self.assertEqual(r["plan"], first["plan"])
        self.assertEqual(r["quotes"], [first])
        with self.assertRaisesRegex(ValueError, "相同版本"):
            self.change(r, "quoted")
        r = self.change(r, "won", quote=1, amount=1800, reason="接受原方案")
        self.pay(r)
        self.assertEqual(self.stats()["calibration"]["sheets"]["n"], 1)
        self.assertEqual(self.stats()["items"][0]["quotes"][0], first)

    def test_material_changes_and_legacy_reviews(self):
        old = dict(FACTS)
        old.pop("verdicts")
        self.assertEqual(
            projects.quote_basis(old),
            projects.quote_basis(dict(old, verdicts={}, niche="改标签")),
        )
        for i, edit in enumerate(
            (
                dict(accept="验收改为三轮"),
                dict(rights="需增加授权"),
                dict(pilot="改为新版软件试做"),
                dict(budget=dict(kind="上限", high=2400, proof="新上限")),
                dict(service="ai"),
            )
        ):
            r = self.sent(i)
            r = self.change(r, "facts", facts=dict(FACTS, **edit))
            self.assertIsNone(r["plan"])
            with self.assertRaises(ValueError):
                self.change(r, "won", quote=1, amount=1800, reason="委托已经变化")

    def test_sample_never_claims_a_link(self):
        url = "https://www.v2ex.com/t/99889988"
        with self.assertRaisesRegex(ValueError, "示例"):
            self.add(projects.SAMPLE, url=url)
        with self.assertRaisesRegex(ValueError, "示例"):
            self.add("试用", sample=True, url=url)
        self.assertEqual(len(self.stats()["items"]), 0)
        self.assertEqual(self.add("真实委托测试", url=url)["text"], "真实委托测试")

    def test_accept_specific_version(self):
        r = self.sent()
        r = self.change(r, "plan", plan=dict(QUOTE, price=2150, production=5))
        r = self.change(r, "quoted")
        r = self.change(r, "won", amount=1800, quote=1, reason="选第一版")
        self.pay(r)
        g = self.stats()
        self.assertEqual(g["stats"]["total"]["quoted"], 1)
        self.assertEqual(g["stats"]["total"]["expected"], 6)
        self.assertEqual(g["calibration"]["sheets"]["actual"], 8)

    def test_fix_and_time(self):
        r = self.full()
        with self.assertRaises(ValueError):
            self.pay(r, amount=2000)
        with self.assertRaises(ValueError):
            self.pay(r, on=(now().date() + timedelta(days=1)).isoformat())
        r = self.pay(r, amount=2000, difference="加做一份")
        with self.assertRaises(ValueError):
            self.change(r, "contacted")
        g = self.stats()
        self.assertEqual((g["stats"]["total"]["net"], g["stats"]["total"]["settled"]), (1760, 1))
        self.assertEqual(g["calibration"]["sheets"]["n"], 1)
        with self.store.session() as tx:
            self.assertEqual(tx.history(r["id"])[1]["row"]["paid"]["amount"], 1800)
            self.assertEqual(tx.con.execute("pragma integrity_check").fetchone()[0], "ok")

    def test_channels(self):
        self.full(1, "甲")
        self.full(2, "乙", production=3)
        with self.store.session(True) as tx:
            tx.track(dict(hours=2, v=0, source="甲"))
        g = self.stats()["stats"]
        self.assertEqual(g["total"]["allHourly"], 197.5)
        self.assertEqual(g["total"]["hourly"], 225.71)
        self.assertEqual(next(c["allHourly"] for c in g["channels"] if c["name"] == "甲"), 158)
        self.assertEqual(g["products"][0]["n"], 2)
        with self.assertRaises(Conflict), self.store.session(True) as tx:
            tx.track(dict(hours=1, v=0, source="甲"))

    def test_calibration(self):
        self.full(1)
        self.full(2, production=6)
        self.assertIsNone(self.stats()["calibration"]["sheets"]["factor"])
        self.full(3, production=50)
        self.assertEqual(self.stats()["calibration"]["sheets"]["factor"], 1.5)
        r = self.add()
        a = self.stats()["items"][0]["analysis"]
        self.assertEqual(a["plan"]["production"], 4.5)
        self.assertEqual(a["plan"]["n"], 3)
        r = self.change(r, "plan", plan=dict(a["plan"], price=2050, basis="合成案例"))
        with self.store.session(True) as tx:
            tx.configure(dict(CONFIG, v=1, auto=False))
        self.add("求做 Excel 对账，第四组")
        a, b = self.stats()["items"][:2]
        self.assertEqual(a["analysis"]["plan"]["production"], 3)
        self.assertEqual(b["plan"]["production"], 4.5)

    def test_ability_links(self):
        r = self.full(1)
        self.add("想找人做Excel对账，预算5000元")
        data = self.stats()
        g = data["abilities"][0]
        self.assertEqual((g["active"], g["ask"], g["settled"], g["hourly"]), (1, 1, 1, 197.5))
        self.assertIn(r["id"], g["ids"])
        self.assertEqual(g["median"], 5000)
        self.assertEqual(g["advice"], "复核返工与定价")
        a = next(d["realized"] for d in data["items"] if d["id"] == r["id"])
        self.assertFalse(a["met"])
        self.assertEqual((a["hours"], a["expected"], a["expected_hourly"]), (8, 6, 263.33))

    def test_extremes(self):
        for i in range(3):
            self.full(i, production=100)
        self.assertEqual(self.stats()["calibration"]["sheets"]["factor"], 2)
        self.assertFalse(self.stats()["items"][0]["analysis"]["robust"])

    def test_loss(self):
        r = self.add()
        with self.assertRaises(ValueError):
            self.change(r, "lost")
        self.change(r, "lost", loss="价格不合")
        self.assertEqual(self.stats()["stats"]["losses"], {"价格不合": 1})

    def test_import_rollback(self):
        with self.assertRaises(ValueError), self.store.session(True) as tx:
            plugins.ingest(tx, '[{"text":"一条需求"},{"url":"invalid"}]', "json")
        self.assertFalse(self.stats()["items"])

    def test_separate_demo(self):
        with self.assertRaises(ValueError):
            demo.seed(self.store)
        s = Store(self.store.file.parent, True)
        demo.seed(s)
        demo.seed(s)
        with s.session() as tx:
            self.assertEqual(len(tx.all()), 12)
        self.assertFalse(self.stats()["items"])
        with self.assertRaises(ValueError):
            plugins.pull(s, ["v2ex"])
