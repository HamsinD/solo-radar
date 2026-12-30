import itertools
import math
import unittest
from datetime import timedelta
from decimal import Decimal as D

from soloradar.decision import evaluate, evidence, matches
from soloradar.model import CAT, clean, link, now, profile
from soloradar.plugins import feeds
from soloradar.pricing import budget, calculate, detect, plan
from soloradar.projects import new
from soloradar.settings import PRESETS

QUOTE = dict(
    price=1800,
    production=4,
    rework=1,
    meeting=0.5,
    acquisition=0.5,
    cost=40,
    fee=10,
    target=200,
    reserve=1,
    basis="按试做清单",
)
FACTS = dict(
    role="买方",
    verdicts=dict(accept="已约定", rights="已授权", pilot="通过"),
    buyer="原帖注明需要采购对账脚本",
    scope="两张表三天",
    accept="抽样复核含一轮返工",
    rights="已授权试用合成数据",
    pilot="合成样件跑通",
    cost="已记录本地工时",
    budget=dict(kind="区间", low=1800, high=2200, proof="按项目确认"),
)
CONFIG = dict(skills={"sheets": dict(status="已实测", sample="合成表双向核对")})


class Prices(unittest.TestCase):
    def test_explicit_currency_on_both_ends(self):
        b = detect("预算人民币2000到人民币3000元")
        self.assertEqual((b["low"], b["high"]), (2000, 3000))
        for suffix in ("港元", "韩元", "新币", "新加坡元", "泰铢", "SGD", "加元"):
            self.assertIsNone(detect("预算2000" + suffix)["low"])
        self.assertIsNone(detect("订单流水合计3000元")["low"])

    def test_strict_caps_survive_confirmation_and_duplicates(self):
        for text in (
            "预算低于2000元",
            "整单预算上限2000元，低于2000元",
            "预算不足2000元，上限2000元",
        ):
            with self.subTest(text=text):
                b = budget(detect(text))
                c = calculate(dict(QUOTE, price=2000), b)
                self.assertEqual(
                    (b["strict"], c["ceilingPrice"], c["over"]), (True, 1999.99, True)
                )
        for bad in ("true", 1):
            with self.assertRaises(ValueError):
                budget(dict(kind="上限", high=2000, strict=bad, proof="买方确认"))

    def test_numbers(self):
        for text, lo, hi in [
            ("需做表格，1000元以内", None, 1000),
            ("费用不超过¥1,200", None, 1200),
            ("预算最高 3 千元", None, 3000),
            ("预算￥1,500-￥2,600", 1500, 2600),
            ("预算1-2万元", 10000, 20000),
            ("预算1.5k", 1500, 1500),
            ("整单 1w", 10000, 10000),
            ("总价900元", 900, 900),
            ("有偿求助，预算1500，三天内完成", 1500, 1500),
            ("费用 1200元到 1600元", 1200, 1600),
            ("打包价3000元，每条50元", 3000, 3000),
            ("定金300元，整单5000元", 5000, 5000),
            ("每周Excel对账预算2000元", 2000, 2000),
            ("一个小程序预算8000元", 8000, 8000),
            ("预算2000～3000", 2000, 3000),
            ("预算 300.50 元", 300.5, 300.5),
        ]:
            with self.subTest(text):
                p = detect(text)
                self.assertEqual((p["low"], p["high"]), (lo, hi))

    def test_comparison_direction_and_exclusive_cents(self):
        for text, low in [
            ("整单预算超过2000元", 2000.01),
            ("费用大于 2300.45 元", 2300.46),
            ("预算高于2.5k", 2500.01),
            ("预算 > 两千元", 2000.01),
        ]:
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["kind"], b["low"], b["high"]), ("下限", low, None))
                self.assertIn(b["proof"], text)
                self.assertTrue(calculate(dict(QUOTE, price=b["exclusiveLow"]), b)["below"])
                self.assertFalse(calculate(dict(QUOTE, price=low), b)["below"])
        for text in (
            "全部费用不能高于3800元",
            "总价不得超过3800元",
            "费用不可以大于3800元",
            "预算不应高于3800",
        ):
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["kind"], b["low"], b["high"]), ("上限", None, 3800))
                self.assertFalse(calculate(dict(QUOTE, price=3800), b)["over"])
                self.assertTrue(calculate(dict(QUOTE, price=3800.01), b)["over"])
        for text in (
            "费用不低于3800元",
            "总价不能小于3800元",
            "预算不得少于3800元",
            "预算>=3800",
        ):
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["kind"], b["low"], b["high"]), ("下限", 3800, None))
                self.assertNotIn("exclusiveLow", b)
        for text in ("行数超过2万行", "交付时间不得超过48小时", "预算10亿元"):
            self.assertEqual(detect(text)["kind"], "未知")

    def test_cny_prefix_and_comparison_filter(self):
        plan = PRESETS["priced"]
        for text, strict in [
            ("整单费用不超过人民币2000元", False),
            ("总预算小于等于2000元", False),
            ("费用小于或等于 CNY 2000", False),
            ("总价小于人民币2000元", True),
            ("总价低于RMB 2000", True),
        ]:
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["kind"], b["low"], b["high"]), ("上限", None, 2000))
                self.assertEqual(calculate(dict(QUOTE, price=2000), b)["over"], strict)
                self.assertIn(b["proof"], text)
                self.assertEqual(feeds.match({}, text, plan), "budget")
        for text, low in [
            ("项目费用不小于人民币2000元", 2000),
            ("预算大于等于2000元", 2000),
            ("整单不低于人民币2000", 2000),
            ("预算大于 CNY 2000", 2000.01),
        ]:
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["kind"], b["low"], b["high"]), ("下限", low, None))
                self.assertEqual(feeds.match({}, text, plan), "")
                self.assertEqual(
                    feeds.match({}, text, dict(plan, minimum=2000.01)),
                    "" if low > 2000 else "budget",
                )

    def test_rate_multipliers_in_prefix_and_suffix(self):
        for text, unit, period in [
            ("每两周支付2000元", "两周", "两周"),
            ("每两份文档2000元", "两份", ""),
            ("每 2 份文档收费人民币 2000 元", "2份", ""),
            ("2000元每三个月", "三个月", "三个月"),
            ("2000元/十张商品图", "十张", ""),
        ]:
            with self.subTest(text):
                b = detect(text)
                self.assertEqual(
                    (b["kind"], b["amount"], b["unit"], b["period"]), ("单价", 2000, unit, period)
                )
                self.assertEqual(b["meaning"], "周期价" if period else "单价")
                self.assertEqual(b["proof"], text)
                self.assertEqual(feeds.match({}, text, PRESETS["priced"]), "budget")
        self.assertEqual(detect("两份文档共2000元")["kind"], "定额")

    def test_half_read_range_never_becomes_fixed_price(self):
        for text in (
            "整单预算2300到两千八元",
            "项目预算两千八到3200元",
            "预算2300元至两千八元",
            "总预算一千五到两千元",
        ):
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["kind"], b["low"], b["high"]), ("未知", None, None))
                self.assertIn("到" if "到" in text else "至", b["proof"])
        b = detect("整单预算2300到两千八百元")
        self.assertEqual((b["low"], b["high"]), (2300, 2800))

    def test_unit_before_deliverable_and_payment(self):
        for text, unit in [
            ("一集配音给200元", "集"),
            ("一段旁白付200元", "段"),
            ("每期剪辑收费200元", "期"),
            ("按条口播报价200元", "条"),
        ]:
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["kind"], b["unit"], b["amount"]), ("单价", unit, 200))
                self.assertIsNone(b["low"])
                self.assertIsNone(b["high"])
        total = detect("一集配音给200元，整单预算2000元")
        self.assertEqual((total["kind"], total["low"]), ("定额", 2000))

    def test_explicit_chinese_amounts(self):
        for text, lo, hi in [
            ("预算一千五百元", 1500, 1500),
            ("找人开发，两万元以内", None, 20000),
            ("费用两千到三千元", 2000, 3000),
            ("参考图预算五百元", 500, 500),
            ("上次成交8000元，本次预算三千元", 3000, 3000),
        ]:
            with self.subTest(text):
                b = detect(text)
                self.assertEqual((b["low"], b["high"]), (lo, hi))
                self.assertIn(b["proof"], text)

    def test_quantities_and_other_money(self):
        for text in (
            "求做 Excel 对账，最高2万行",
            "预算2-3万字",
            "预算三千张图",
            "最多 8 千条",
            "门店营业额5000元",
            "利润三千元",
            "客单价700元",
            "上周营收 12000 元",
            "之前报价5000元，太贵了",
            "预算一千五",
            "预算1万5",
            "预算1万多",
            "预算3k+",
            "预算两千余元",
            "两三千元",
            "预算四百五千元",
            "一千多元",
            "每条五百元",
            "三千元/项目",
        ):
            with self.subTest(text):
                b = detect(text)
                self.assertIsNone(b["high"])
                self.assertIsNone(b["low"])

    def test_ambiguous(self):
        for text in (
            "预算未知",
            "预算 10 天",
            "2027年做10个报表",
            "预算几千",
            "免费",
            "每期费用待定",
            "200美元",
            "预算约1500元",
            "300元起",
            "总价3000元或总价5000元",
            "样例 6000元",
            "发票合计 1300 元",
            "账单流水50000元",
            "合计出来是 2000元",
            "公司上一单5000元",
            "报价 $2000",
            "日薪面议",
            "资料含2000个数字",
            "预算2027年",
            "预算0元",
            "预算8000美金",
            "押金100元",
            "定金500元",
            "佣金2000元",
        ):
            with self.subTest(text):
                self.assertIsNone(detect(text)["high"])

    def test_unit(self):
        for text in (
            "一条 80 元，长期",
            "每条报价50元",
            "月薪 1.2 万元",
            "一张200元",
            "300元/条，先10条",
            "200 元一个",
            "每 2 条 100 元",
            "6000元/人",
            "一个月3000元",
            "2000-5000元/月",
            "每小时 200 元",
            "费用1000元每期",
        ):
            with self.subTest(text):
                b = detect(text)
                self.assertEqual(b["kind"], "单价")
                self.assertIsNone(b["low"])
                self.assertIsNone(b["high"])

    def test_arithmetic(self):
        c = calculate(QUOTE, detect("预算1500-2500元"))
        self.assertEqual((c["hours"], c["minimum"], c["suggested"]), (6, 1378, 1600))
        self.assertEqual(c["quote"]["hourly"], 263.33)
        self.assertEqual(c["quote"]["safe"], 225.71)
        self.assertFalse(c["conservative"]["robust"])
        self.assertTrue(c["ceiling"]["robust"])

    def test_scope_comparison(self):
        c = calculate(QUOTE, detect("预算1600元以内"))
        self.assertEqual(
            [(r["price"], r["over"]) for r in c["scenarios"]],
            [(1378, False), (1600, False), (1823, True)],
        )
        self.assertEqual(c["saving"], 222)

    def test_no_underquote(self):
        self.assertEqual(calculate(QUOTE, detect("预算 2000 至 3000 元"))["reference"], 2000)
        c = calculate(QUOTE, detect("预算1000元以内"))
        self.assertEqual(c["reference"], 1000)
        self.assertTrue(c["over"])
        self.assertIsNone(c["conservative"])
        self.assertEqual((c["ceiling"]["minutes"], c["ceiling"]["available"]), (258, 198))

    def test_fractional_capacity(self):
        p = dict(
            QUOTE, production=1.01, cost=0, acquisition=0, meeting=0, rework=0, reserve=0, fee=0
        )
        for price in (201.99, 202, 202.01):
            c = calculate(dict(p, price=price), detect(""))
            q = c["quote"]
            self.assertEqual(c["plannedSeconds"], 3636)
            self.assertEqual(q["subMinute"], price != 202)
            self.assertEqual(q["robust"], price >= 202)
            self.assertEqual(q["gap"], int(price < 202))
            self.assertAlmostEqual(q["balanceSeconds"], (price - 202) * 18)
        self.assertEqual(
            calculate(dict(p, price=202), detect(""))["quote"]["capacitySeconds"], 3636
        )
        c = calculate(dict(p, price=0.01, cost=999, fee=99.99), detect("预算100元"))
        self.assertEqual(c["quote"]["capacitySeconds"], 0)
        self.assertEqual(c["quote"]["gap"], 61)
        self.assertTrue(c["capped"])

    def test_decimal_matrix(self):
        # Independent integer-cent / hundredth-hour check across 384 cases.
        cases = itertools.product(
            (1, 101, 400, 700),
            (0, 25, 100),
            (0, 100),
            (0, 10, 50, 99.99),
            (0, 4000),
            (20200, 200000),
        )
        count = 0
        for hours, extra, buffer, fee, cost, cents in cases:
            count += 1
            p = dict(
                QUOTE,
                production=hours / 100,
                rework=extra / 100,
                meeting=0,
                acquisition=0,
                reserve=buffer / 100,
                fee=fee,
                cost=cost / 100,
                price=cents / 100,
            )
            c = calculate(p, detect("预算2000元"))
            q = c["quote"]
            keep = 10000 - round(100 * fee)
            net = cents * keep - cost * 10000
            needed = (hours + extra + buffer) * 200 * 10000
            self.assertEqual(q["robust"], net >= needed)
            self.assertAlmostEqual(
                q["balanceSeconds"], (max(net, 0) - needed) * 36 / (200 * 10000)
            )
            self.assertEqual(c["suggested"], math.ceil((needed + cost * 10000) / (keep * 100)))
            self.assertEqual(q["gap"] > 0, not q["robust"])
        self.assertEqual(count, 384)

    def test_price_property(self):
        for target, h, fee, reserve, cost in itertools.product(
            (1, 200, 333.3), (0.1, 1, 7, 32.25), (0, 10, 14.32, 95), (0, 0.33, 1), (0, 22, 1220)
        ):
            p = plan(
                dict(QUOTE, target=target, fee=fee, reserve=reserve, cost=cost, production=h)
            )
            c = calculate(p, detect(""))
            for k, extra in (("minimum", 0), ("suggested", reserve)):
                required = (D(str(h)) + D(2) + D(str(extra))) * D(str(target)) + D(str(cost))
                keep = 1 - D(str(fee)) / 100
                self.assertGreaterEqual(c[k] * keep, required)
                self.assertLess((c[k] - 1) * keep, required)

    def test_bad_values(self):
        for k, v in (
            ("cost", -1),
            ("fee", 100),
            ("price", True),
            ("production", 0),
            ("meeting", math.nan),
            ("reserve", math.inf),
            ("price", 0.001),
            ("price", "95"),
        ):
            with self.subTest(k=k), self.assertRaises(ValueError):
                plan(dict(QUOTE, **{k: v}))
        for data in (
            {"kind": "定额", "low": 900},
            {"kind": "区间", "low": 500, "high": 50, "proof": "确认"},
        ):
            with self.assertRaises(ValueError):
                budget(data)


class Rules(unittest.TestCase):
    def setUp(self):
        self.p = profile(CONFIG)
        self.r = new(dict(text="想找人做Excel，按门店对账，预算1800至2200元。"))

    def assess(self, **changes):
        return evaluate(dict(self.r, **changes), self.p, {})

    def test_catalog(self):
        examples = [
            "Excel对账",
            "周报图表",
            "合同 PDF 提取",
            "剪辑口播",
            "抠图",
            "字幕校对",
            "培训课件",
            "软件操作教程",
            "小程序",
            "知识库问答",
        ]
        self.assertEqual(len(CAT), 10)
        for sid, v in zip(CAT, examples, strict=True):
            self.assertEqual(next(iter(matches(v))), sid)
        self.assertEqual(next(iter(matches("用 Excel 产出门店周报"))), "report")

    def test_ask_not_quote(self):
        a = self.assess()
        self.assertEqual(a["lane"], "优先询问")
        self.assertTrue(a["calc"]["conservative"]["robust"])
        self.assertFalse(a["ready"])
        self.assertFalse(a["robust"])
        self.assertEqual(a["parts"][3][1], 0)
        self.assertEqual(sum(x[2] for x in a["parts"]), 100)

    def test_facts(self):
        a = self.assess(facts=evidence(FACTS), plan=QUOTE)
        self.assertEqual(a["lane"], "可报价")
        self.assertTrue(a["robust"])
        for k in ("scope", "accept", "pilot", "rights", "cost"):
            with self.subTest(k):
                a = self.assess(facts=evidence(dict(FACTS, **{k: "待确认"})), plan=QUOTE)
                self.assertFalse(a["ready"])
                self.assertFalse(a["robust"])

    def test_cap_and_unit(self):
        for b in [dict(kind="上限", high=3000), dict(kind="单价"), dict(kind="请报价")]:
            a = self.assess(
                facts=evidence(dict(FACTS, budget=dict(b, proof="买方给价"))), plan=QUOTE
            )
            self.assertFalse(a["robust"])

    def test_explicit_status_and_negative_free_text(self):
        for key, text in (
            ("rights", "尚未取得授权"),
            ("pilot", "试做不通过"),
            ("accept", "暂未约定验收标准"),
            ("pilot", "试做还未通过"),
            ("rights", "没有取得授权"),
        ):
            a = self.assess(facts=evidence(dict(FACTS, **{key: text})), plan=QUOTE)
            self.assertNotEqual(a["checks"][key], "ok")
            self.assertFalse(a["ready"] or a["robust"])
        for key, status in (("rights", "未授权"), ("accept", "不接受"), ("pilot", "不通过")):
            a = self.assess(
                facts=evidence(dict(FACTS, verdicts={**FACTS["verdicts"], key: status})),
                plan=QUOTE,
            )
            self.assertTrue(a["skip"])
        with self.assertRaises(ValueError):
            evidence(dict(FACTS, verdicts=dict(pilot="其他")))

    def test_legacy_material_cannot_auto_verify(self):
        original = dict(FACTS)
        original.pop("verdicts")
        a = self.assess(facts=original, plan=QUOTE)
        self.assertFalse(a["ready"] or a["robust"])
        self.assertEqual(a["checks"]["accept"], "pending")
        self.assertNotIn("verdicts", original)

    def test_blockers(self):
        for k, v in (("pilot", "实测失败"), ("rights", "未授权"), ("rights", "没有授权")):
            a = self.assess(facts=evidence(dict(FACTS, **{k: v})), plan=QUOTE)
            self.assertTrue(a["skip"])
            self.assertFalse(a["ready"])

    def test_screen(self):
        for text in [
            "求做对账，已找到人",
            "已有人承接，感谢",
            "专业接单，预算两千",
            "我能帮你做Excel，有需要联系我",
            "全职招聘日报开发",
            "求代写论文",
            "我承接各类业务，专业接单，有没有接单的群",
            "有没有接单的朋友承接代写论文",
        ]:
            a = self.assess(text=text, title=text)
            self.assertEqual(a["lane"], "排除", text)
            self.assertFalse(a["draft"])
        for s in [
            "求 Excel 对账",
            "谁能承接一个对账脚本，预算1800元",
            "非全职，需要Excel脚本",
            "有没有人能承接Excel合并",
            "有没有接单的小伙伴，承接一个Excel项目",
        ]:
            self.assertEqual(self.assess(text=s, title=s)["lane"], "优先询问", s)

    def test_fresh(self):
        self.assertEqual(
            self.assess(published=(now() - timedelta(days=1)).isoformat())["lane"], "待核实"
        )

    def test_personal(self):
        p = profile(dict(skills={"ai": {}}))
        self.assertEqual(evaluate(self.r, p, {})["lane"], "待核实")
        a = self.assess(text="求对账，最多500元", title="求对账")
        self.assertEqual(a["lane"], "需缩范围")
        with self.assertRaises(ValueError):
            profile(dict(skills={"ai": dict(status="已实测", sample="尚未验证")}))
        with self.assertRaises(ValueError):
            profile(dict(skills={"ai": dict(status="已实测")}))

    def test_redaction(self):
        for s in (
            "微信号: testuser123",
            "13800138000",
            "token@example.test",
            "https://example.org?a=secret",
            "cookie: test",
            "xsec_token=abc",
        ):
            self.assertNotIn(s, clean("测试 " + s))
        self.assertEqual(
            link("https://example.test/orders/1?access_token=x#abc"),
            "https://example.test/orders/1",
        )
        for s in (
            "javascript:hello",
            "file:///data",
            "http://user:test@host/",
            "https://demo.test/invite/token",
            "http://x.test/a/13800138000",
        ):
            with self.assertRaises(ValueError):
                link(s)

    def test_question_sources(self):
        for scope in ("", "待确认", "尚未商定"):
            a = self.assess(
                facts=evidence(dict(FACTS, scope=scope, pilot="待确认", cost="待确认")),
                plan=QUOTE,
            )
            self.assertEqual({i["code"] for i in a["issues"]}, {"scope", "pilot", "cost"})
            self.assertEqual([i["label"] for i in a["issues"]], a["missing"])
            self.assertTrue(all(i["reason"] and i["owner"] and i["field"] for i in a["issues"]))
            self.assertIn("最晚交付时间", a["draft"])
            self.assertNotIn("成本", a["draft"])
            self.assertNotIn("工具", a["draft"])
            self.assertNotIn("授权", a["draft"])
        old = (now() - timedelta(days=31)).isoformat()
        a = self.assess(published=old, replied=old, stage="replied")
        self.assertTrue(a["stale"])
        self.assertFalse(a["recent"])
        self.assertEqual(len(a["followups"]), 1)
        self.assertEqual(a["draft"].count("1."), 1)
        self.assertEqual(a["lane"], "跟进中")
        self.assertFalse(a["ready"])
        a = self.assess(created=old, facts=evidence(FACTS), plan=QUOTE)
        self.assertTrue(a["stale"])
        self.assertFalse(a["ready"] or a["recent"])
        a = self.assess(
            published=old, verifiedAt=now().isoformat(), facts=evidence(FACTS), plan=QUOTE
        )
        self.assertTrue(a["ready"])
        self.assertFalse(a["recent"] or a["stale"])
        a = self.assess(
            facts=evidence(dict(FACTS, budget=dict(FACTS["budget"], proof="待确认"))), plan=QUOTE
        )
        self.assertFalse(a["confirmed"] or a["ready"] or a["robust"])
        self.assertEqual(a["parts"][3][1], 0)
        self.assertIn("预算区间", a["draft"])

    def test_prompt(self):
        a = self.assess(note="私密备注", title="测试", text="需要Excel对账，微信 demo123456")
        self.assertNotIn("demo", a["draft"])
        self.assertNotIn("私密备注", a["draft"])
        self.assertIn("预算", a["draft"])
        self.assertNotIn("预算", self.assess(facts=evidence(FACTS))["draft"])
