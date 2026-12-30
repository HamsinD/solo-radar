"""Independent synthetic first-contact examples, evaluated without persistence."""

import unittest
from datetime import timedelta

from soloradar.decision import evaluate, evidence
from soloradar.model import now, profile
from soloradar.projects import new


class FirstQuestion(unittest.TestCase):
    def assess(self, text, *, facts=None, **changes):
        row = new(dict(text=text))
        row.update(facts=evidence(facts or {}), **changes)
        config = profile(dict(skills={"sheets": dict(status="已实测", sample="合成对账")}))
        return evaluate(row, config, {})

    def test_reconciliation_first_contact(self):
        result = self.assess(
            "找人用 Excel 每周对账，现有订单表和退款表，首期预算2000至2600元，希望周五前交付。"
        )
        message = result["draft"]
        for term in ("周五前", "一次对账结果", "模板", "后续对账服务", "脱敏样表", "匹配规则"):
            self.assertIn(term, message)
        self.assertLessEqual(message.count("？"), 3)
        self.assertTrue(any("验收" in q for q in result["followups"]))
        self.assertFalse(result["confirmed"] or result["ready"])
        self.assertEqual(result["checks"]["scope"], "pending")

    def test_only_a_clear_delivery_day_is_used(self):
        request = "每月需要用Excel对账，整单预算2600元。"
        self.assertIn("下星期三前", self.assess(request + "下星期三前交稿。")["draft"])
        for when in (
            "不要求周五前交付。",
            "周五前不方便，请周四交。",
            "上周五前交付的是上一批。",
            "周五前交付，后来改期了。",
            "周五前交付还是周六前交付待定。",
            "周五前交定金。",
            "周五前有空请联系。",
        ):
            with self.subTest(when=when):
                draft = self.assess(request + when)["draft"]
                self.assertNotIn("周五", draft)
                self.assertIn("一次对账", draft)

    def test_template_does_not_imply_a_recurring_service(self):
        draft = self.assess(
            "需要每周自动对账的Excel模板，只做模板不要每周服务，整单预算2600元。"
        )["draft"]
        self.assertIn("未匹配", draft)
        self.assertNotIn("一次对账", draft)
        self.assertNotIn("后续对账服务", draft)

    def test_pdf_questions_depend_on_each_missing_detail(self):
        def ask(source, field):
            return self.assess(
                f"有偿找人从30份{source}PDF提取合同{field}日期，三天内交付，预算1200到1800元。"
            )["draft"]

        for source, field in (("", ""), ("扫描件", ""), ("", "签订"), ("文字版", "签署")):
            with self.subTest(source=source, field=field):
                draft = ask(source, field)
                self.assertEqual("文字版还是扫描件" in draft, not source)
                self.assertEqual("签署日期还是生效日期" in draft, not field)
                self.assertIn("预算区间", draft)
        draft = self.assess(
            "需要提取扫描件PDF合同的生效日期，预算1200至1800元，价格上限不能改。"
        )["draft"]
        self.assertIn("字段缺失", draft)
        self.assertNotIn("商量", draft)

    def test_subtitle_count_duration_timing_and_deadline_are_independent(self):
        sparse = self.assess("求字幕校对，每条280元，希望长期合作。")["draft"]
        for question in ("几条", "多长", "时码", "总预算", "交付时间"):
            self.assertIn(question, sparse)
        partial = self.assess("找人做字幕，共12条，单价280元，已有时间轴。")["draft"]
        self.assertIn("多长", partial)
        self.assertNotIn("几条", partial)
        self.assertNotIn("时码", partial)
        timed = self.assess("求字幕校对，首批6条，单价280元，24小时内交付。")["draft"]
        self.assertIn("多长", timed)
        self.assertNotIn("最晚交付时间", timed)
        full = self.assess(
            "找人做两条视频的中英字幕，每条10分钟，单价280元，包含时码调整。两天内交付。"
        )
        self.assertIn("首批总预算", full["draft"])
        for repeated in ("几条", "多长", "时码", "交付时间", "560"):
            self.assertNotIn(repeated, full["draft"])
        self.assertEqual(full["budget"]["kind"], "单价")
        self.assertFalse(full["confirmed"] or full["ready"])
        periodic = self.assess("求字幕校对，2000元一周。")["draft"]
        self.assertIn("周期", periodic)
        self.assertNotIn("首批", periodic)

    def test_privacy_and_manual_evidence_are_preserved(self):
        text = "需要Excel每周对账，预算2600元，周三前交付。联系人：小明，电话13800138000。"
        result = self.assess(
            text,
            facts=dict(rights="已签保密协议", verdicts={"rights": "已授权"}),
            note="内部成本",
        )
        output = result["draft"] + "".join(result["followups"])
        self.assertIn("周三前", output)
        for private in ("小明", "13800138000", "已隐藏", "内部成本", "协议", "2600", "试做"):
            self.assertNotIn(private, output)
        self.assertEqual(self.assess(text, facts=dict(rights="未授权"))["draft"], "")
        stale = self.assess(text, created=(now() - timedelta(days=2)).isoformat())
        self.assertIn("还在征集", stale["draft"])
        self.assertNotIn("周三", stale["draft"])
