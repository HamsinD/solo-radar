import csv
import json
import tempfile
import unittest
from decimal import Decimal as D

from soloradar import desk, earnings, httpd, insights, offers, projects
from soloradar.model import now
from soloradar.store import Conflict, Store
from tests.test_pricing import CONFIG, FACTS, QUOTE
from tests.test_store import PAID


class Commercial(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.db = Store(home.name)
        with self.db.session(True) as tx:
            tx.configure(dict(CONFIG, v=0))
            r, _ = projects.add(
                tx, dict(text="求Excel对账，预算1800元。仅内部文本", source="=不可导出")
            )
        r = self.change(r, "facts", facts=FACTS)
        r = self.change(r, "plan", plan=QUOTE)
        r = self.change(r, "memo", note="我的隐藏备忘")
        r = self.change(r, "quoted")
        self.row = self.change(r, "won", quote=1, reason="接受", amount=1800)
        self.x = dict(
            hours=2,
            cost=20,
            scope="新增两份交叉核对",
            amount=500,
            confirmed=True,
            reason="买方书面确认",
        )

    def change(self, r, op, **data):
        return httpd.dispatch(self.db, "/api/change", dict(id=r["id"], v=r["v"], op=op, **data))

    def pay(self, r, **kwargs):
        return self.change(
            r, **dict(PAID, on=now().date().isoformat(), customer="企业", **kwargs)
        )

    def test_verification_and_versions(self):
        with self.assertRaises(ValueError):
            self.change(self.row, "amend", **dict(self.x, confirmed=False))
        with self.assertRaises(ValueError):
            self.change(self.row, "amend", **dict(self.x, amount=10))
        base = offers.amendment(self.row, self.x)
        self.assertEqual((base["minimum"], base["whole"]), (467, 267))
        a = self.change(self.row, "amend", **self.x)
        with self.assertRaises(Conflict):
            self.change(self.row, "amend", **self.x)
        b = self.change(a, "amend", **dict(self.x, amount=0, acceptRisk=True))
        self.assertEqual(b["sale"]["amount"], 2300)
        self.assertEqual(b["sale"]["originalAmount"], 1800)
        self.assertEqual(b["quotes"], self.row["quotes"])
        self.assertEqual(b["extras"][1]["whole"], 234)
        with self.assertRaises(ValueError):
            self.pay(b)
        paid = self.pay(b, amount=2300)
        with self.assertRaises(ValueError):
            self.change(paid, "amend", **self.x)
        self.assertEqual(insights.learn([paid]), {})
        actual = insights.realized(paid)
        self.assertEqual(actual["expected"], 10)
        self.assertEqual(actual["expected_hourly"], 199)
        with self.db.session(True) as tx:
            self.assertEqual(tx.history(b["id"])[3]["row"]["sale"]["amount"], 1800)
            for i in range(85):
                projects.add(tx, dict(text="求 Excel 对账 工单 " + str(i)))
            fresh = projects.dashboard(tx)["stats"]
            compact = desk.snapshot(tx)["stats"]
            self.assertEqual(fresh["total"], compact["total"])
            self.assertEqual(fresh["trends"], compact["trends"])
            self.assertEqual(fresh["total"]["won"], 1)
            self.assertEqual(fresh["total"]["gross"], 2300)

    def test_separate_reserve_and_cumulative_limit(self):
        with self.assertRaisesRegex(ValueError, "成本合计"):
            self.change(self.row, "amend", **dict(self.x, cost=10_000_000, acceptRisk=True))
        a = self.change(self.row, "amend", **dict(self.x, reserve=1, amount=700))
        extra = a["extras"][0]
        self.assertEqual((extra["minimum"], extra["whole"]), (689, 489))
        self.assertEqual(offers.amendment(a, self.x)["whole"], 256)
        self.assertEqual(insights.realized(self.pay(a, amount=2500))["expected"], 8)
        self.assertEqual(a["quotes"], self.row["quotes"])

    def test_delivery_periods_are_advisory(self):
        for term, days, use_workdays in [
            ("三天", 3, False),
            ("两天内", 2, False),
            ("3个自然日后", 3, False),
            ("十个工作日", 10, True),
            ("二十五个工作日", 25, True),
            ("１２天", 12, False),
        ]:
            value = (days, use_workdays)
            self.assertEqual(offers._period(term, scope=False), value)
            self.assertEqual(offers._period("制作表格，" + term + "交付", scope=True), value)
        for term in [
            "3到5天交付",
            "三至五天交付",
            "1.5天交付",
            "约两个星期",
            "首版两天交付，三天完成",
            "不含3天交付",
            "0天交付",
            "周五前交付",
        ]:
            self.assertIsNone(offers._period(term, scope=True), term)
        self.assertIsNone(offers._period("3-5个工作日", scope=False))

    def test_output_allowlist(self):
        x = dict(
            mode="offer",
            id=self.row["id"],
            v=self.row["v"],
            title="对账工具",
            tax="税费另议",
            term="三天",
            options=[dict(price=2100, scope="交付表格")],
            acceptance="与样本一致",
            revisions="一轮",
            payment="验收付款",
            note="备忘",
        )
        result = httpd.dispatch(self.db, "/api/offer", x)
        text = json.dumps(result, ensure_ascii=False)
        for word in (
            "隐藏备忘",
            "接受",
            "预留",
            "内部",
            "不可导出",
            "1800",
            "时薪",
            "备忘",
            "fee",
        ):
            self.assertNotIn(word, text)
        for value in (
            "联系人：小梅",
            "时薪 200",
            "扣费 12%",
            "内部成本",
            "净额 123",
            "200 元/小时",
            "WX:example_07",
            "<script>",
            "foo@example.com",
            "margin 11",
        ):
            with self.assertRaises(ValueError):
                httpd.dispatch(self.db, "/api/offer", dict(x, term=value))
        with self.db.session() as tx:
            self.assertEqual(tx.one(x["id"]), self.row)
        with self.assertRaises(ValueError):
            httpd.dispatch(self.db, "/api/offer", dict(x, options=x["options"] * 4))

    def test_csv_latest_only_and_reconcile(self):
        paid = self.pay(self.row)
        self.pay(paid, cost=1801, amount=1800)
        x = httpd.dispatch(self.db, "/api/earnings", dict(mode="csv"))
        self.assertEqual(x["net"], -181)
        self.assertTrue(x["csv"].startswith("\ufeff"))
        self.assertEqual(x["count"], 1)
        self.assertNotIn("不可导出", x["csv"])
        self.assertNotIn(self.row["id"], x["csv"])
        many = [
            dict(paid, id=str(i), paid=dict(paid["paid"], amount=115.15 + i, fee=3.33))
            for i in range(1001)
        ]
        result = earnings.spreadsheet(many)
        exported = list(csv.reader(result["csv"].splitlines()))[1:]
        self.assertEqual(sum(D(n[15]) for n in exported), D(str(result["net"])))
        self.assertEqual(
            result["net"],
            round(
                sum(D(str(r["paid"]["amount"])) * D("0.9667") - 40 for r in many), 2
            ).__float__(),
        )

    def test_grouped_and_unlinked(self):
        self.pay(self.row)
        with self.db.session() as tx:
            review = earnings.report(tx, dict(mode="compare"))
        self.assertIn("企业", [g["name"] for g in review["items"]])
        self.assertEqual(review["totals"]["hoursDelta"], 2)
        self.assertIn("不足", review["totals"]["cue"])
        direct = dict(self.row, sale=dict(self.row["sale"], quote=0))
        with self.assertRaises(ValueError):
            offers.amendment(direct, self.x)
        self.assertIsNone(offers.amendment(direct, dict(self.x, fee=8, target=220))["whole"])
