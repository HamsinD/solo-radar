"""Illustrative quote comparisons never set a buyer budget or a sent price."""

import unittest
from decimal import Decimal as D

from soloradar.pricing import calculate, detect

BASE = dict(
    production=7,
    rework=0.75,
    acquisition=0.5,
    meeting=0.5,
    fee=10,
    reserve=1,
    target=200,
    cost=20,
    price=None,
)


class QuoteScenarios(unittest.TestCase):
    def options(self, term="整单预算2000至2600元", **edits):
        original = dict(BASE, **edits)
        result = calculate(original, detect(term))
        self.assertEqual(original, dict(BASE, **edits))
        return {r["key"]: r for r in result["comparison"]}

    def test_four_prices_use_same_basis(self):
        rows = self.options()
        self.assertNotIn("quote", rows)
        for key, price, hourly in (
            ("budget", 2000, 182.56),
            ("floor", 2189, 200.01),
            ("rounded", 2200, 201.03),
            ("cap", 2600, 237.95),
        ):
            with self.subTest(key=key):
                row = rows[key]
                self.assertEqual(row["price"], price)
                self.assertEqual(row["result"]["safe"], hourly)
                net = D(price) * D(".90") - 20
                self.assertEqual(D(str(row["result"]["net"])), net)
                self.assertEqual(row["result"]["robust"], net >= D("9.75") * 200)
                self.assertEqual(row["fee"], price / 10)
        self.assertEqual(rows["budget"]["result"]["gap"], 51)
        self.assertTrue(rows["floor"]["result"]["subMinute"])

    def test_rounding_excludes_unavailable_or_tight_budgets(self):
        for term in (
            "尚未报价",
            "每套2000元",
            "预算最多2600元",
            "预算不到2200元",
            "整单预算2000至2199.99元",
            "预算大约2300元",
            "整单预算2198元",
        ):
            with self.subTest(term=term):
                self.assertNotIn("rounded", self.options(term))
        narrow = self.options("预算2200至2600元")
        self.assertEqual(narrow["rounded"]["price"], 2200)
        self.assertTrue(narrow["floor"]["below"])
        self.assertEqual(self.options("预算2200.01至2600元")["rounded"]["price"], 2300)
        self.assertEqual(self.options("整单预算2000至2200元")["rounded"]["price"], 2200)

    def test_summary_uses_identical_net_rate(self):
        term = detect("预算2000至2600元")
        for price in (None, 2000, 2189, 2200, 2600):
            plan = dict(BASE, price=price)
            brief = calculate(plan, term, brief=True)
            full = calculate(plan, term)
            for name in ("quote", "conservative", "ceiling"):
                if full[name]:
                    self.assertEqual(brief[name]["safe"], full[name]["safe"])
                else:
                    self.assertIsNone(brief[name])

    def test_separate_user_price_and_costs(self):
        rows = self.options(price=2800)
        self.assertTrue(rows["quote"]["over"])
        self.assertFalse(rows["rounded"]["over"])
        self.assertEqual(rows["quote"]["price"], 2800)
        self.assertTrue(self.options(price=1500)["quote"]["below"])
        self.assertNotIn("rounded", self.options(fee=99.99, production=10000))
        self.assertNotIn("comparison", calculate(BASE, detect("预算2000元"), brief=True))
