"""0.3.1 decision, scope, projection and historical compatibility invariants."""

import json
import tempfile
import unittest
from datetime import timedelta
from unittest.mock import patch

from soloradar import (
    assistant,
    decision,
    demo,
    desk,
    httpd,
    intent,
    model,
    plugins,
    pricing,
    projects,
    settings,
)
from soloradar.store import Conflict, Store, dump
from tests import test_options as opt
from tests.test_assistant import answer, reply
from tests.test_pricing import CONFIG, FACTS, QUOTE
from tools.evaluate import measure


class Decisions(unittest.TestCase):
    def test_buyer_context(self):
        for text in (
            "找人做Excel对账工具，我提供原始表格，整单预算3000元",
            "希望有团队承接Excel项目，整单预算3000元",
            "找人做Excel对账，非全职，不用坐班，预算3000元",
            "需视频剪辑，不要求无限修改，预算3000元",
        ):
            self.assertEqual(decision.classify(text)[0], "意向", text)
            self.assertFalse(plugins.feeds.match({}, text, settings.PRESETS["priced"]))
        for text in ("不需要驻场，支持远程", "不用到岗，线上完成"):
            self.assertFalse(plugins.feeds.match({}, text, settings.PRESETS["remote"]))
        self.assertEqual(
            plugins.feeds.match({}, "线上沟通，须驻场", settings.PRESETS["remote"]), "exclude"
        )
        for text in ("承接小程序项目", "找人代考", "已结单", "招聘全职员工", "要求无限修改"):
            self.assertEqual(decision.classify(text)[0], "排除", text)

    def test_caps_units_and_bounds(self):
        for word in ("不到", "不足", "低于", "不高于", "不能超过"):
            b = pricing.detect("预算" + word + "2000元")
            self.assertEqual((b["kind"], b["low"], b["high"]), ("上限", None, 2000))
            self.assertIn(word, b["proof"])
        self.assertEqual(pricing.detect("预算1.5w内")["high"], 15000)
        for text in (
            "预算1.5w内",
            "按每条视频2000元",
            "2000元一周",
            "预算大概2000元",
            "预算1500元，预算3000元",
            "请先报价",
        ):
            self.assertEqual(
                plugins.feeds.match({}, text, settings.PRESETS["priced"]), "budget", text
            )
            self.assertFalse(pricing.detect(text)["low"])
        self.assertEqual(pricing.detect("2000元一周")["period"], "周")
        self.assertEqual(pricing.detect("按每条视频2000元")["unit"], "条")
        self.assertEqual(pricing.detect("预算不低于2000元")["low"], 2000)
        c = pricing.calculate(dict(QUOTE, price=1000), pricing.detect("预算低于1000元"))
        self.assertTrue(c["over"])
        self.assertLess(c["reference"], 1000)

    def test_recommendation_requires_reserve(self):
        e = decision.evidence(
            dict(FACTS, budget=dict(kind="定额", low=2000, proof="买方已确认总额"))
        )
        for hours, flag, floor, rate, minutes in (
            (4, True, 1523, 263.70, 129),
            (7, False, 2189, 182.56, -51),
        ):
            plan = dict(QUOTE, price=2000, production=hours, rework=0.75, cost=20)
            r = dict(projects.new(dict(text="找人做Excel对账，预算2000元")), facts=e, plan=plan)
            a = decision.evaluate(r, model.profile(CONFIG), {})
            self.assertTrue(a["ready"])
            self.assertEqual(a["robust"], flag)
            self.assertEqual(a["quoteStatus"], "推荐报价" if flag else "可报价有风险")
            c = a["calc"]
            self.assertEqual(
                (c["suggested"], c["quote"]["safe"], c["quote"]["remaining"] - c["quote"]["gap"]),
                (floor, rate, minutes),
            )
            if not flag:
                self.assertEqual(c["quote"]["hourly"], 203.43)
        for b in (
            None,
            dict(kind="上限", high=2000, proof="最高两千元"),
            dict(kind="请报价", proof="对方要询价"),
        ):
            self.assertFalse(
                decision.evaluate(
                    dict(
                        r,
                        plan=dict(plan, production=4),
                        facts=dict(e, budget=pricing.budget(b) if b else None),
                    ),
                    model.profile(CONFIG),
                    {},
                )["robust"]
            )
        self.assertEqual(
            decision.evaluate(dict(r, plan=dict(plan, production=12)), model.profile(CONFIG), {})[
                "quoteStatus"
            ],
            "需调整范围",
        )

    def test_biz_corpus(self):
        r = measure()
        self.assertGreaterEqual(r["size"], 520)
        for key in ("leak", "falseFloor", "excluded"):
            self.assertEqual(r["scores"][key][0], 0, key)
        for key in ("service", "budget", "precision", "recall", "role"):
            correct, total = r["scores"][key]
            self.assertGreaterEqual(correct / total, 0.95, key)


class Evidence(opt.Fixture):
    def test_reversible_review_and_blocker(self):
        record = self.add("承接Excel，客户实际委托待核")
        risk = self.add("找人代考，预算2000元")
        self.assertTrue(self.items()[1]["analysis"]["reviewable"])
        with self.db.session(True) as tx:
            for r in (record, risk):
                projects.change(tx, dict(id=r["id"], op="facts", v=1, facts=FACTS))
        risk, record = [r["analysis"] for r in self.items()]
        self.assertFalse(record["skip"] or record["reviewable"])
        self.assertEqual(record["role"], "买方")
        self.assertTrue(risk["skip"])

    def test_frozen_service_and_ambiguity(self):
        custom = dict(opt.CUSTOM, production=8, cost=0, support=["降噪"], exclusions=["不接音频"])
        sid = self.change("service", value=custom)
        with self.db.session(True) as tx:
            tx.configure(dict(v=0, skills={sid: dict(status="已实测", sample="合成双声道通过")}))
        for suffix in ("", "，已有字幕，无需处理字幕"):
            self.add("求播客后期和降噪，预算5000元" + suffix)
            a = self.items()[0]["analysis"]
            self.assertEqual(
                (a["service"], a["plan"]["production"], a["calc"]["suggested"]), (sid, 8, 2445)
            )
        self.assertEqual(
            intent.route("求制作微信小程序，已有操作教程供参考，预算2万元")["service"], "mini"
        )
        r = self.add("求做播客后期，求做字幕")
        a = self.items()[0]["analysis"]
        self.assertTrue(a["ambiguous"])
        self.assertIn("确认主要交付方向", a["missing"])
        self.assertEqual(a["service"], sid)
        self.change("service", sid, value=dict(custom, priority=25, production=12))
        self.assertEqual(self.items()[0]["analysis"], a)
        with self.db.session(True) as tx:
            projects.change(tx, dict(id=r["id"], v=1, op="facts", facts=dict(service="subtitle")))
            picked = projects.preview(tx, dict(id=r["id"]))
            self.assertEqual(picked["service"], "subtitle")
            self.assertFalse(picked["ambiguous"])
            self.assertFalse(
                projects.preview(tx, dict(text="求做播客后期，求做字幕"))["ambiguous"]
            )
            self.assertNotEqual(
                projects.preview(tx, dict(text="求做播客后期，不接音频"))["service"], sid
            )

    def test_region_and_language_parity(self):
        channel = self.change(
            "channel", value=dict(opt.API, fields=dict(opt.API["fields"], language="lang"))
        )
        plan = dict(name="城市测试", language="en", regions=["上海"], hours=48, query="播客")
        self.change("plan", value=plan)
        data = opt.data(place={"city": "上海"}, lang="en-US", private="内部内容")
        pull = plugins.pull(self.db, [channel], provider=lambda h: lambda path: opt.pack(data))[0]
        self.assertEqual(pull["found"], 1)
        with self.db.session(True) as tx:
            row = tx.all()[0]
            self.assertEqual(set(row["sourceFields"]), {"language", "region"})
            self.assertNotIn("内部内容", dump(row))
            projects.add(tx, dict(text="找人改播客", published=model.stamp()))
        before = self.db.file.read_bytes()
        with patch("soloradar.network.request") as fetch:
            out = plugins.preview_plan(self.db, plan)
            self.assertEqual(out["found"], 1)
            self.assertEqual(out["filters"], {"unverified": 1})
            fetch.assert_not_called()
        self.assertEqual(before, self.db.file.read_bytes())

    def test_edited_scope_round_trip(self):
        text = "找人开发微信小程序实现预约，预算5000元。我是小明，住在春风街道梅花路15号"
        self.assertIn("微信小程序开发", assistant.redact("微信小程序开发，预算2000元"))
        self.assertIn("微信支付", assistant.redact("微信支付和微信公众号"))
        row = self.add(text)
        httpd.dispatch(
            self.db, "/api/ai-config", dict(provider="ollama", v=0, features=["buyer", "risk"])
        )

        def use(**kwargs):
            return assistant.assist(self.db, dict(id=row["id"], v=1, **kwargs))

        with patch(
            "soloradar.network.request", return_value=reply(answer(evidence=["微信小程序"]))
        ) as network:
            initial = use()["preview"]
            self.assertIn("预约", dump(initial))
            for word in ("小明", "春风", "梅花"):
                self.assertNotIn(word, dump(initial))
            scope = {"委托节选": "微信小程序，负责人：石雪，家住模拟路11号"}
            self.assertEqual(use(scope=scope, confirm=initial["token"])["mode"], "local")
            final = use(scope=scope)["preview"]
            for word in ("石雪", "模拟路", "5000"):
                self.assertNotIn(word, dump(final))
            reduced = use(task="risk", scope={"待核条件": [0]})["preview"]
            self.assertEqual(len(reduced["values"]["待核条件"]), 1)
            with self.assertRaises(ValueError):
                use(scope={"不存在": []})
            network.assert_not_called()
            result = use(scope=scope, confirm=final["token"])
            self.assertEqual(result["mode"], "model")
            request = network.call_args.kwargs["body"]["messages"]
            self.assertEqual(request[0]["content"], final["system"])
            self.assertEqual(json.loads(request[1]["content"]), final["values"])
            self.assertEqual(network.call_count, 1)
        self.assertEqual(row, self.original(row))

    def original(self, row):
        with self.db.session() as tx:
            return tx.one(row["id"])


class Projection(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Store(temp.name, demo=True)
        demo.seed(self.db)
        with self.db.session(True) as tx:
            for i in range(90):
                projects.add(
                    tx,
                    dict(
                        title="合成行" + str(i),
                        text=f"求做Excel，预算{i + 2000}元，内部私有正文{i}",
                    ),
                )
            self.row = tx.latest(1)[0]

    def test_projection_and_delta(self):
        with self.db.session() as tx:
            full = projects.dashboard(tx)
            first = desk.snapshot(tx)
            self.assertNotIn("内部私有正文", dump(first))
            self.assertEqual(full["stats"]["total"], first["stats"]["total"])
            self.assertEqual(full["calibration"], first["calibration"])
            for x, cells in zip(full["items"], first["items"], strict=True):
                self.assertEqual(
                    [
                        (
                            "人工复核"
                            if k == "why" and x["facts"].get("role", "自动") != "自动"
                            else x["analysis"].get(k)
                        )
                        for k in desk.FIELDS["analysis"]
                    ],
                    cells[1],
                )
            with patch("soloradar.desk.project", side_effect=AssertionError):
                self.assertEqual(desk.snapshot(tx, first["revision"])["items"], [])
        key = self.row["id"]
        with self.db.session(True) as tx:
            projects.change(tx, dict(id=key, v=1, op="memo", note="这段只能在详情看到"))
        with self.db.session() as tx:
            with patch("soloradar.desk.project", wraps=desk.project) as hit:
                diff = desk.snapshot(tx, first["revision"], key)
                self.assertTrue(diff["delta"])
                self.assertEqual(hit.call_count, 1)
            self.assertEqual(len(diff["items"]), 1)
            self.assertNotIn("这段只能", dump(diff["items"]))
            self.assertEqual(diff["focus"]["v"], 2)
            self.assertEqual(desk.search(tx, dict(query="这段只能"))["ids"], [key])
            with self.assertRaises(Conflict):
                desk.detail(tx, dict(id=key, v=1))
            self.assertEqual(desk.detail(tx, dict(id=key, v=2)), diff["focus"])
            self.assertFalse(desk.snapshot(tx, "invalid")["delta"])
        with self.db.session(True) as tx:
            tx.configure(dict(tx.meta("profile"), target=300))
        with self.db.session() as tx:
            fresh = desk.snapshot(tx, diff["revision"])
            self.assertFalse(fresh["delta"])
            self.assertEqual(fresh["profile"]["target"], 300)

    def test_expiry_and_second_process(self):
        with self.db.session() as tx:
            first = desk.snapshot(tx)
        with Store(self.db.file.parent, demo=True).session(True) as tx:
            projects.add(tx, dict(text="新项目同步到列表"))
        with self.db.session() as tx:
            delta = desk.snapshot(tx, first["revision"])
            self.assertTrue(delta["delta"])
            self.assertEqual(len(delta["items"]), 1)
            tomorrow = model.now() + timedelta(days=2)
            with (
                patch("soloradar.desk.now", return_value=tomorrow),
                patch("soloradar.decision.now", return_value=tomorrow),
            ):
                fresh = desk.snapshot(tx, delta["revision"])
                self.assertFalse(fresh["delta"])
                self.assertTrue(fresh["items"][0][1][desk.FIELDS["analysis"].index("stale")])
