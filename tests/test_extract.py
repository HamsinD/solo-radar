"""Candidate extraction never persists projects or makes financial decisions."""

import json
import tempfile
import unittest
from unittest.mock import patch

from soloradar import assistant, projects
from soloradar.store import Conflict, Store, dump
from tests.test_assistant import reply
from tests.test_pricing import QUOTE

BRIEF = "我方委托整理Excel账单，输出三份汇总表，周五交付，验收核对余额，暂未授权，预算6000元。我叫柚小星，家住梓林街48号。"
REPLY = "改为两份表，周六完成，只修改一次，不允许使用真实资料，预算不超过4000元。"


def selection(key="scope", quote="输出三份汇总表", hint="交期有没有变化？"):
    return dict(key=key, evidence=[quote], uncertainty=hint)


class CandidateExtraction(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(tmp.name)
        with self.store.session(True) as tx:
            row, _ = projects.add(tx, dict(text=BRIEF))
            self.key = row["id"]
            projects.change(
                tx, dict(id=self.key, op="facts", v=1, facts=dict(scope="手工记录范围"))
            )
            projects.change(tx, dict(id=self.key, op="plan", v=2, plan=QUOTE))
            projects.change(tx, dict(id=self.key, op="quoted", v=3, reason="已发方案"))
            projects.change(tx, dict(id=self.key, op="replied", v=4, reason=REPLY))

    def enable(self):
        with self.store.session(True) as tx:
            assistant.save(tx, dict(v=0, provider="ollama", features=["extract"]))

    def read(self, **kwargs):
        return assistant.assist(
            self.store, dict(dict(task="extract", id=self.key, v=5), **kwargs)
        )

    def test_offline_separate_sources(self):
        before = self.store.file.read_bytes()
        with patch("soloradar.network.request") as outbound:
            brief = self.read()
            response = self.read(source="reply")
            self.assertNotIn("preview", brief)
            self.assertNotIn("preview", response)
            self.assertIn("三份", dump(brief))
            self.assertNotIn("周六", dump(brief))
            self.assertNotIn("周五", dump(response))
            self.assertIn("两份", dump(response))
            self.assertEqual(brief["local"]["budget"]["low"], 6000)
            self.assertEqual(response["local"]["budget"]["kind"], "上限")
            rows = {x["key"]: x for x in brief["local"]["candidates"]}
            self.assertEqual(set(rows), {"buyer", "scope", "accept", "rights"})
            self.assertIn("暂未授权", rows["rights"]["value"])
            self.assertTrue(all(x["evidence"] and x["uncertainty"] for x in rows.values()))
            self.assertNotIn("6000", dump(rows))
            self.assertNotIn("柚小星", dump(brief))
            self.assertNotIn("梓林街", dump(brief))
            outbound.assert_not_called()
        self.assertEqual(before, self.store.file.read_bytes())

    def test_consent_bound_to_source_and_content(self):
        self.enable()
        scope = {"委托节选": "输出三份汇总表，家住银谷路3号"}
        with patch(
            "soloradar.network.request", return_value=reply(dict(candidates=[selection()]))
        ) as outbound:
            initial = self.read()["preview"]
            self.assertEqual(self.read(source="reply", confirm=initial["token"])["mode"], "local")
            self.assertEqual(self.read(scope=scope, confirm=initial["token"])["mode"], "local")
            final = self.read(scope=scope)["preview"]
            self.assertNotEqual(final["token"], initial["token"])
            self.assertNotIn("银谷", dump(final))
            outbound.assert_not_called()
            result = self.read(scope=scope, confirm=final["token"])
            self.assertEqual(result["mode"], "model")
            self.assertEqual(result["advice"]["candidates"][0]["value"], "输出三份汇总表")
            body = outbound.call_args.kwargs["body"]
            self.assertEqual(json.loads(body["messages"][1]["content"]), final["values"])
            for s in ("周五", "周六", "银谷路", "授权", "手工记录范围", "柚小星", "6000", "1800"):
                self.assertNotIn(s, body["messages"][1]["content"])
            self.assertEqual(outbound.call_count, 1)
        with self.store.session() as tx:
            self.assertEqual(len(tx.history(self.key)), 5)
            self.assertEqual(tx.one(self.key)["quotes"][0]["facts"]["scope"], "手工记录范围")

    def test_model_cannot_invent_evidence_prices_or_verdicts(self):
        self.enable()
        token = self.read()["preview"]["token"]
        for candidate in (
            selection("role"),
            selection("pilot"),
            selection("price"),
            selection("budget"),
            selection("rights", "已授权"),
            selection("scope", "三份汇总表"),
            selection("scope", "预算6000元"),
            selection("buyer", "[已隐藏]"),
            selection("accept", hint="验收已确认？"),
            selection("buyer", hint="费用1000元？"),
            dict(selection(), value="擅自改写"),
        ):
            with (
                self.subTest(candidate=candidate),
                patch(
                    "soloradar.network.request", return_value=reply(dict(candidates=[candidate]))
                ),
            ):
                result = self.read(confirm=token)
                self.assertEqual(result["mode"], "local")
                self.assertFalse(result["advice"])
                self.assertTrue(result["local"]["candidates"])
        with patch(
            "soloradar.network.request",
            return_value=reply(dict(candidates=[selection(quote="下个月交付")])),
        ):
            scope = {"委托节选": "下个月交付"}
            view = self.read(scope=scope)["preview"]
            self.assertEqual(self.read(scope=scope, confirm=view["token"])["mode"], "local")

    def test_party_names_do_not_reach_the_model_or_draft(self):
        self.enable()
        text = (
            "甲方：虞小墨，乙方：熊小霖，联络人李小云，素材收件 林小田，"
            "业务咨询陆小棠 13800000000。甲方要求保密，客户：需要微信小程序，周五交付。"
        )
        request = dict(task="extract", text=text)
        view = assistant.assist(self.store, request)
        for name in ("虞小墨", "熊小霖", "李小云", "林小田", "陆小棠", "13800000000"):
            self.assertNotIn(name, dump(view))
        self.assertIn("甲方要求保密", dump(view))
        self.assertIn("需要微信小程序", dump(view))
        with patch("soloradar.network.request", return_value=reply(dict(candidates=[]))) as send:
            final = assistant.assist(self.store, dict(request, confirm=view["preview"]["token"]))
            self.assertEqual(final["mode"], "model")
            sent = json.loads(send.call_args.kwargs["body"]["messages"][1]["content"])
            self.assertEqual(sent, view["preview"]["values"])

    def test_money_shorthand_never_fills_candidates(self):
        self.enable()
        for phrase in (
            "请按2k每条制作",
            "按100每条交付",
            "每张200制作",
            "整单制作给2.5w",
            "剪辑3000RMB",
        ):
            with self.subTest(phrase=phrase):
                request = dict(task="extract", text=f"{phrase}，输出2K视频，周五交付。")
                view = assistant.assist(self.store, request)
                fields = dump(view["local"]["candidates"])
                self.assertNotIn(phrase, fields)
                self.assertIn("输出2K视频", fields)
                for suggestion in (
                    selection(quote=phrase),
                    selection(quote="周五交付", hint="按2k每条？"),
                ):
                    with patch(
                        "soloradar.network.request",
                        return_value=reply(dict(candidates=[suggestion])),
                    ):
                        result = assistant.assist(
                            self.store, dict(request, confirm=view["preview"]["token"])
                        )
                        self.assertEqual(result["mode"], "local")

    def test_late_result_not_applied(self):
        self.enable()
        token = self.read()["preview"]["token"]

        def change(*args, **kwargs):
            with self.store.session(True) as tx:
                projects.change(tx, dict(id=self.key, v=5, op="memo", note="已在其他标签页改过"))
            return reply(dict(candidates=[selection()]))

        with patch("soloradar.network.request", side_effect=change):
            result = self.read(confirm=token)
            self.assertEqual(result["mode"], "local")
            self.assertIsNone(result["advice"])
        with self.assertRaises(Conflict):
            self.read()

    def test_unknown_or_empty_source(self):
        with self.assertRaises(ValueError):
            self.read(source="note")
        with self.assertRaises(ValueError):
            assistant.assist(self.store, dict(text=BRIEF, task="extract", source="reply"))
        result = assistant.assist(self.store, dict(text="家住幻城街道12号", task="extract"))
        self.assertNotIn("preview", result)
        self.assertFalse(result["local"]["candidates"])
