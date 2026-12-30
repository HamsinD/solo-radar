"""Synthetic, date-controlled tests of the rolling settlement view."""

import tempfile
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from soloradar import demo, desk, insights, model, projects
from soloradar.store import Store

DAY = date(2026, 1, 22)


def paid(ago, source="模拟来源", linked=True, **change):
    values = dict(
        amount=2000,
        fee=10,
        cost=40,
        production=5,
        acquisition=1,
        meeting=1,
        rework=1,
        on=(DAY - timedelta(days=ago)).isoformat(),
    )
    values.update(change)
    return dict(
        source=source,
        analysis={"service": "video"},
        sale={"service": "sheets", "quote": 1 if linked else 0},
        paid=values,
        quotes=[dict(plan=dict(values, production=3)), dict(plan=dict(values, production=6))],
    )


class Trends(unittest.TestCase):
    def roll(self, rows):
        return insights.rolling(rows, model.CAT, 200, DAY)

    def test_disjoint_days_and_missing_dates(self):
        rows = [paid(i) for i in [-1, 0, 29, 30, 59, 60]]
        rows.append(paid(2, on=""))
        t = self.roll(rows)
        self.assertEqual(t["start"], "2025-12-24")
        self.assertEqual(t["current"]["settled"], 2)
        self.assertEqual(t["previous"]["settled"], 2)
        self.assertEqual([d["index"] for d in t["days"]], [0, 29])
        self.assertIsNone(t["hourlyChange"])
        self.assertIn("不足", t["advice"])
        self.assertEqual(t["services"][0]["name"], model.CAT["sheets"]["name"])
        self.assertEqual(self.roll([])["current"]["hourly"], None)

    def test_accepted_estimate_only_and_weighted_change(self):
        rows = [
            paid(0),
            paid(0, linked=False, production=2),
            paid(1, "另一来源", amount=1000),
        ] + [paid(i) for i in range(30, 33)]
        t = self.roll(rows)
        c = t["current"]
        self.assertEqual((c["gross"], c["net"], c["hours"], c["rework"]), (5000, 4380, 21, 3))
        self.assertEqual(
            (c["quotesCompared"], c["actual"], c["expected"], c["bias"]), (2, 16, 12, 33.33)
        )
        self.assertEqual(t["hourlyChange"], -11.43)
        self.assertEqual(t["days"][-1]["settled"], 2)
        self.assertEqual(sum(g["net"] for g in t["channels"]), c["net"])
        self.assertIn("可比报价不足", t["advice"])

    def test_negative_and_thresholds(self):
        rows = [paid(i, cost=200.01) for i in range(3)]
        t = self.roll(rows)
        self.assertEqual(t["current"]["hourly"], 200)
        self.assertFalse(t["current"]["met"])
        self.assertIn("超出预估", t["advice"])
        self.assertIn("返工", self.roll([paid(i, rework=3) for i in range(3)])["advice"])
        self.assertIn("负", self.roll([paid(i, amount=1) for i in range(3)])["advice"])

    def test_direction_estimate_drill_is_paired_and_dated(self):
        now = model.now()
        items = []
        for i, ago in enumerate((0, 0, 1, 2, 3, 4, 6, 7, 10, 15)):
            item = paid(ago, linked=i != 8, production=2 if i == 3 else 4)
            item.update(id=f"case{i:02}", title="示例项目")
            item["paid"]["on"] = (now.date() - timedelta(days=ago)).isoformat()
            items.append(item)
        items[1]["extras"] = [dict(hours=1, cost=0)]
        items[1]["sale"]["amount"] = 2500
        items[-1]["sale"]["service"] = "video"
        with tempfile.TemporaryDirectory() as home:
            db = Store(home)
            with db.session() as tx, patch.object(tx, "paid", return_value=items):
                params = dict(period="week", days=7)
                group = insights.window(tx, params)["services"][0]
                self.assertEqual(group["service"], "sheets")
                self.assertEqual((group["underestimated"], group["quotesCompared"]), (5, 7))
                first = insights.window(tx, dict(params, service="sheets"))
                last = insights.window(tx, dict(params, service="sheets", offset=6))
                rows = first["items"] + last["items"]
                self.assertEqual(first["total"], 7)
                self.assertEqual({r["id"] for r in rows}, {r["id"] for r in items[:7]})
                self.assertEqual(sum(r["expected"] for r in rows), group["expected"])
                self.assertEqual(sum(r["hours"] for r in rows), group["actual"])
                self.assertEqual(insights.window(tx, dict(service="sheets"))["total"], 8)
                self.assertEqual(insights.window(tx, dict(service="video"))["total"], 1)
                for x in (
                    dict(service=[]),
                    dict(service="unknown"),
                    dict(service=None),
                    dict(service="sheets", on=now.date().isoformat()),
                    dict(service="sheets", dimension="plans"),
                ):
                    with self.assertRaises(ValueError):
                        insights.window(tx, x)

    def test_latest_example_uses_receipt_date_and_full_hours(self):
        items = []
        for i, ago in enumerate((1, 0, 0, 0)):
            item = paid(ago, production=i + 1)
            item.update(id=f"case{i}", stage="settled")
            item["analysis"]["skip"] = False
            items.append(item)
        items[-1]["paid"]["on"] = ""
        group = insights.capability_map(items, model.DEFAULT)[0]
        self.assertEqual(group["settled"], 4)
        self.assertEqual(
            group["latestPaid"], dict(id="case2", hours=6, on=DAY.isoformat(), sameDay=2)
        )
        self.assertIsNone(insights.capability_map(items[-1:], model.DEFAULT)[0]["latestPaid"])

    def test_large_cache_after_midnight_extra_and_payment_revision(self):
        with tempfile.TemporaryDirectory() as home:
            db = Store(home, demo=True)
            demo.seed(db)
            today = model.now()
            with db.session(True) as tx:
                for i in range(desk.LIMIT):
                    projects.add(tx, dict(text=f"合成对账批号{i}，预算2000元"))
                one = next(x for x in tx.all() if x.get("paid"))
                date_on = (today.date() - timedelta(days=29)).isoformat()
                revised = dict(one["paid"], on=date_on)
                projects.change(tx, dict(id=one["id"], v=one["v"], op="settled", **revised))
                tx.track(dict(v=0, source=one["source"], hours=8))
            with db.session() as tx:
                full = projects.dashboard(tx)["stats"]
                current = desk.snapshot(tx)["stats"]
                self.assertEqual(
                    [a["latestPaid"] for a in desk.snapshot(tx)["abilities"]],
                    [a["latestPaid"] for a in projects.dashboard(tx)["abilities"]],
                )
                self.assertEqual(current["trends"], full["trends"])
                self.assertEqual(current["trends"]["current"]["settled"], 3)
                self.assertEqual(current["trends"]["current"]["hourly"], 309.09)
                self.assertEqual(current["total"]["allHourly"], 208.16)
                with patch("soloradar.desk.now", return_value=today + timedelta(days=1)):
                    tomorrow = desk.snapshot(tx)["stats"]
                    self.assertEqual(tomorrow["total"]["settled"], 3)
                    self.assertEqual(tomorrow["trends"]["current"]["settled"], 2)
                    self.assertEqual(tomorrow["trends"]["previous"]["settled"], 1)

    def test_window_week_edges_and_fractional_fees(self):
        rows = [paid(i, amount=10.05, cost=0) for i in (0, 2, 4, 6, 7, 13, 14, 89, 90)]
        week = insights.rolling(rows, model.CAT, 200, DAY, days=7, period="week")
        self.assertEqual(week["start"], "2026-01-16")
        self.assertEqual(week["previousStart"], "2026-01-09")
        self.assertEqual((week["current"]["settled"], week["previous"]["settled"]), (4, 2))
        self.assertEqual(
            [(b["on"], b["until"]) for b in week["days"]],
            [("2026-01-16", "2026-01-18"), ("2026-01-19", "2026-01-22")],
        )
        self.assertEqual(week["days"][0]["net"], 18.09)
        self.assertEqual(week["current"]["net"], 36.18)
        self.assertIsNone(week["hourlyChange"])
        for span, n in [(7, 4), (30, 7), (90, 8)]:
            days = insights.rolling(rows, model.CAT, 200, DAY, days=span)
            weeks = insights.rolling(rows, model.CAT, 200, DAY, days=span, period="week")
            self.assertEqual(days["current"], weeks["current"])
            self.assertEqual(days["current"]["settled"], n)
            self.assertEqual(days["span"], span)
            self.assertEqual(sum(r["settled"] for r in weeks["days"]), n)

    def test_window_negative_and_subcent_target(self):
        for paid_row, net, met, gap in [
            (paid(1, amount=1, cost=2), -1.10, False, -1601.10),
            (paid(1, amount=1, cost=0.9), 0, False, -1600),
            (paid(1, cost=200.01), 1599.99, False, -0.01),
            (paid(1, cost=200), 1600, True, 0),
        ]:
            t = self.roll([paid_row])
            point = t["days"][0]
            self.assertEqual((point["net"], point["met"]), (net, met))
            self.assertEqual(t["current"]["targetGap"], gap)
            self.assertEqual(t["days"][0]["settled"], 1)
            self.assertIsNone(t["hourlyChange"])
        self.assertIsNone(self.roll([])["current"]["hourlyGap"])

    def test_drill_by_date_and_first_touch_never_credits_assists(self):
        from soloradar import httpd

        with tempfile.TemporaryDirectory() as home:
            db = Store(home, demo=True)
            demo.seed(db)
            with db.session() as tx:
                d = desk.snapshot(tx)

            def window(**args):
                return httpd.dispatch(db, "/api/trends", args)

            base = d["stats"]["trends"]
            self.assertEqual(base, window(days=30, period="day"))
            self.assertNotIn("items", base)
            self.assertNotIn("weeks", base)

            def ids(c):
                return {r["id"] for r in c["items"]}

            all_paid = {r["id"] for r in d["items"] if r.get("paid")}
            for period in ("day", "week"):
                roll = window(days=90, period=period)
                seen = set()
                for point in roll["days"]:
                    records = window(days=90, period=period, on=point["on"])
                    self.assertEqual(point["settled"], records["total"])
                    self.assertFalse(seen & ids(records))
                    seen.update(ids(records))
                self.assertEqual(seen, all_paid)
            for dimension in ("terms", "channels", "plans"):
                seen = set()
                for g in d["stats"]["attribution"][dimension]:
                    rows = window(dimension=dimension, ref=g["ref"])
                    self.assertFalse(seen & ids(rows))
                    self.assertEqual(rows["total"], g["settled"])
                    self.assertEqual(sum(r["gross"] for r in rows["items"]), g["gross"])
                    seen.update(ids(rows))
                self.assertEqual(seen, all_paid)

    def test_large_claim_pagination_and_validation(self):
        from soloradar import httpd

        with tempfile.TemporaryDirectory() as home:
            db = Store(home)
            today = model.now().date().isoformat()
            with db.session(True) as tx:
                for n in range(11):
                    row, _ = projects.add(
                        tx, dict(title=f"测试项目{n}", text=f"找人做Excel，内部委托{n}")
                    )
                    row = projects.change(
                        tx,
                        dict(
                            id=row["id"],
                            v=1,
                            op="won",
                            amount=2000,
                            reason="合成成交",
                            direct="内部凭证",
                        ),
                    )
                    projects.change(
                        tx,
                        dict(
                            id=row["id"],
                            v=2,
                            op="settled",
                            on=today,
                            amount=2000,
                            cost=0,
                            fee=10,
                            production=2,
                            meeting=0,
                            acquisition=0,
                            rework=0,
                            reason="内部凭证",
                        ),
                    )
                for n in range(desk.LIMIT + 1):
                    projects.add(tx, dict(text=f"未成交示例{n}"))
                tx.track(dict(source="手动录入", hours=11, v=0))

            def query(**params):
                return httpd.dispatch(db, "/api/trends", params)

            with db.session() as tx:
                d = desk.snapshot(tx)
                self.assertIn("revision", d)
                self.assertEqual(d["stats"]["trends"]["current"]["hourly"], 900)
                channels = d["stats"]["attribution"]["channels"]
                self.assertEqual((channels[0]["hourly"], channels[0]["allHourly"]), (900, 600))
            first = query(on=today)
            second = query(on=today, offset=first["pageSize"])
            self.assertEqual(first["total"], 11)
            self.assertEqual(len({r["id"] for r in first["items"] + second["items"]}), 11)
            self.assertNotIn("内部凭证", str(first))
            self.assertNotIn("内部委托", str(first))
            self.assertNotIn("quotes", str(first))
            for params in [
                dict(days=6),
                dict(days="90"),
                dict(period="month"),
                dict(on="2010-12-31"),
                dict(on=today, offset=True),
                dict(dimension="channels", ref=channels[0]["ref"], days=7),
                dict(dimension="other", ref="a" * 24),
            ]:
                with self.assertRaises(ValueError):
                    query(**params)
