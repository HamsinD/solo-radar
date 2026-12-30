import unittest

from soloradar.pricing import calculate, detect
from tests.test_pricing import QUOTE


class Comparisons(unittest.TestCase):
    def rows(self, s, **changes):
        plan = dict(QUOTE, cost=20, rework=0.75, price=2000)
        plan.update(changes)
        result = calculate(plan, detect(s))
        return {r["key"]: r for r in result["comparison"]}

    def test_threshold_and_gaps(self):
        for h, low, rate, delta in [(4, 1523, 263.7, 129), (7, 2189, 182.56, -51)]:
            rows = self.rows("整单预算2000至2600元", production=h)
            self.assertEqual(rows["floor"]["price"], low)
            self.assertEqual(rows["budget"]["result"]["safe"], rate)
            self.assertEqual(rows["cap"]["price"], 2600)
            self.assertEqual(rows["quote"]["fee"], 200)
            self.assertEqual(rows["quote"]["result"]["balanceSeconds"], 60 * delta)
            self.assertEqual(rows["quote"]["result"]["robust"], h == 4)

    def test_cents_fit_even_when_whole_yuan_price_exceeds_limit(self):
        p = dict(QUOTE, cost=20, rework=0.75, price=1522.23)
        c = calculate(p, detect("整单预算1522.23元"))
        self.assertEqual((c["suggested"], c["displayFloor"], c["capped"]), (1523, 1522.23, False))
        self.assertTrue(c["quote"]["robust"])
        self.assertEqual(c["comparison"][-1]["price"], 1522.23)
        self.assertFalse(c["comparison"][-1]["over"])
        self.assertEqual(c["scenarios"][1]["price"], 1522.23)
        self.assertTrue(calculate(p, detect("预算不到1522.23元"))["capped"])
        self.assertTrue(calculate(p, detect("预算不超过1522.22元"))["capped"])

    def test_ceiling_and_unknown(self):
        rows = self.rows("预算不到2000元")
        self.assertNotIn("budget", rows)
        self.assertTrue(rows["quote"]["over"])
        self.assertEqual(rows["cap"]["price"], 1999.99)
        self.assertFalse(rows["cap"]["over"])
        self.assertEqual(set(self.rows("单价每条600元", price=None)), {"floor"})
        self.assertTrue(self.rows("整单预算800元")["floor"]["over"])
