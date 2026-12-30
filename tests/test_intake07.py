"""Public, synthetic fixtures for privacy and fail-closed model diagnostics."""

import tempfile
import unittest
from unittest.mock import patch

from soloradar import assistant, httpd, intake, model, network, offers, plugins, projects
from soloradar.store import Store, dump


class Intake(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Store(tmp.name)

    def test_redaction_preserves_business_context(self):
        for sample in (
            "我是甲方，找人做微信小程序，增加微信公众号和微信支付。",
            "需要导出联系人姓名和手机号，收货地址自动识别，预算2000元",
            "开发联系人管理、地址字段校验、单位名称识别、联系人和地址导出。",
            "我是找兼职做剪辑的，已有字幕无需处理",
            "甲方：提供原始素材。客户：需要微信小程序，预算2000元",
            "新增联系方式字段、地址清洗和姓名去重",
            "求帮忙制作 Excel 对账脚本，3 天交付。",
        ):
            with self.subTest(sample=sample):
                self.assertEqual(model.clean(sample), sample)
        for private in (
            "我是李小明",
            "联系人：夏小风",
            "联系人是夏小风",
            "对接人：赵女士",
            "住在春风街道梅花路15号",
            "联系地址：测试大道66号",
            "收件人：Amber Grey",
            "公司名称：演示科技公司",
            "微信：test123456",
            "QQ：123456",
            "电话：010-12345678",
            "手机：138 0000 0000",
            "邮箱：demo@example.test",
        ):
            with self.subTest(private=private):
                text = private + "，找人做微信小程序，预算2000元。"
                row = intake.preview(dict(text=text))
                self.assertNotIn(private, dump(row))
                self.assertEqual(row["hidden"], 1)
                self.assertEqual(row["title"], "找人做微信小程序")
                self.assertIn("预算2000元", row["text"])
                self.assertEqual(row["text"], model.clean(row["text"]))

    def test_wechat_features_and_handles_are_distinct_in_local_ai_and_quotes(self):
        for feature in (
            "交付企业微信应用",
            "接入企业微信审批和考勤",
            "企业微信机器人通知",
            "微信小程序 wx.login 及 wx.request",
            "接入 WX SDK 和 WX API文档",
        ):
            with self.subTest(feature=feature):
                self.assertEqual(model.clean(feature), feature)
                self.assertEqual(assistant.redact(feature), feature)
                self.assertEqual(offers.public_text(feature), feature)
                advice = dict(summary=feature, evidence=[feature], uncertainty="确认交期")
                self.assertEqual(
                    assistant.output(dump(advice), "buyer", {"委托节选": feature}, ""), advice
                )
        for handle in (
            "wx:buyer_demo",
            "WX号：buyer_demo",
            "wx buyer_demo",
            "wxid_fake_33",
            "ｗｘ：ｂｕｙｅｒ＿ｄｅｍｏ",
        ):
            with self.subTest(handle=handle):
                raw = "交付企业微信应用，加我 " + handle
                self.assertEqual(intake.preview(dict(text=raw))["hidden"], 1)
                self.assertEqual(model.clean(raw), "交付企业微信应用，加我 [已隐藏]")
                self.assertEqual(assistant.redact(raw), "交付企业微信应用,加我 [已隐藏]")
                with self.assertRaises(ValueError):
                    offers.public_text(raw)
                with self.assertRaises(ValueError):
                    assistant.output(
                        dump(
                            dict(summary=raw, evidence=["企业微信应用"], uncertainty="确认交期")
                        ),
                        "buyer",
                        {"委托节选": raw},
                        "",
                    )

    def test_identity_and_audit_keep_pre07_handles_private(self):
        raw = "交付企业微信应用，加我 wx:buyer_demo"
        self.assertEqual(model.legacy_clean(raw, 80), raw)
        with self.db.session(True) as tx:
            prior = dict(projects.new(dict(text=raw)), text=raw, title=raw)
            prior, _ = tx.add(prior, projects.identity(prior))
            repeated, created = projects.add(tx, dict(text=raw))
            self.assertFalse(created)
            self.assertEqual(repeated, prior)
            audit = intake.inspect(tx, {})
            self.assertEqual(audit["hits"][0]["fields"], ["标题", "委托"])
            self.assertNotIn("buyer_demo", dump(audit))

    def test_preview_matches_all_entries(self):
        raw = dict(
            text="联系人：李小明，住在春风街道梅花路15号，求开发微信小程序，预算5000元",
            title="微信小程序，联系人：夏小风",
            url="https://orders.example.test/one?invite=123#user",
        )
        projected = httpd.dispatch(self.db, "/api/preview", raw)["intake"]
        self.assertTrue(projected["stripped"])
        self.assertEqual(projected["hidden"], 3)
        with self.db.session(True) as tx:
            self.assertFalse(tx.all())
            row, created = projects.add(tx, raw)
            self.assertTrue(created)
            for name in ("title", "text", "url", "source"):
                self.assertEqual(row[name], projected[name])
            for fmt, data in (
                ("json", dump([dict(raw, url="", source="合成 JSON")])),
                ("csv", "text,source\n" + raw["text"] + ",合成 CSV\n"),
            ):
                self.assertEqual(plugins.ingest(tx, data, fmt)["added"], 1)
            records = tx.all()
            self.assertEqual(len(records), 3)
            self.assertNotRegex(dump(records), "李小明|夏小风|梅花路|invite=123")
            self.assertEqual(intake.inspect(tx, {})["hits"], [])
            with self.assertRaises(ValueError):
                projects.add(tx, dict(text="联系人：测试员"))
            with self.assertRaises(ValueError):
                projects.add(tx, dict(raw, url="https://orders.example.test/花园路11号"))

    def test_auto_title_obeys_short_display_constraint(self):
        example = "需要合并 12 份 Excel，每周按门店对账。项目预算 2000 元。联系人：样例甲，邮箱 buyer@example.test"
        self.assertEqual(projects.new(dict(text=example))["title"], "需要合并 12 份 Excel")
        self.assertEqual(
            projects.new(dict(text="请给十个小组整理订单周报和售后数据，交付工作明细和说明文档"))[
                "title"
            ],
            "请给十个小组整理订单周报和售后数据",
        )
        self.assertLessEqual(len(projects.new(dict(text="测试项目" * 7 + "表"))["title"]), 28)

    def test_natural_title_and_pre07_identity(self):
        text = "联系人：测试员，求将门店Excel账单自动合并，每周按地区分别导出五十份汇总表和图表，预算2000元。"
        generic = dict(text=text, url="https://orders.example.test:443/orders/one")
        self.assertEqual(projects.new(generic)["title"], "求将门店Excel账单自动合并")
        self.assertEqual(
            projects.new(dict(text="我想做一套" + "批量" * 40 + "微信小程序开发"))["title"],
            "微信小程序开发",
        )
        self.assertEqual(
            projects.new(dict(text=text, title="自定交付标题"))["title"], "自定交付标题"
        )
        with self.db.session(True) as tx:
            prior = dict(
                projects.new(generic),
                text=text,
                title=text[:45],
                url=generic["url"],
                note="保留备忘",
            )
            prior, _ = tx.add(prior, projects.identity(prior))
            previous = tx.history(prior["id"])
            repeated, created = projects.add(tx, generic)
            self.assertFalse(created)
            self.assertEqual(repeated, prior)
            self.assertEqual(previous, tx.history(prior["id"]))
            self.assertTrue(projects.add(tx, dict(generic, title="独立命名"))[1])
            self.assertTrue(projects.add(tx, dict(text=text))[1])
            self.assertFalse(projects.add(tx, dict(text=text, title="新标题"))[1])

    def test_legacy_inspection_is_bounded_read_only_and_private(self):
        with self.db.session(True) as tx:
            project = projects.new(dict(text="企业表格合并"))
            project["note"] = "测试委托，联系人：夏小风"
            project, _ = tx.add(project, projects.identity(project))
            project["note"] = ""
            for _ in range(100):
                project["facts"]["scope"] = "正常录入"
                tx.save(project, "测试")
            original = tx.history(project["id"])
        first = httpd.dispatch(self.db, "/api/privacy", {})
        self.assertEqual(first["checked"], 100)
        self.assertTrue(first["more"])
        self.assertEqual(
            first["hits"],
            [dict(id=project["id"], v=1, fields=["备注"], kinds={"姓名": 1}, count=1)],
        )
        self.assertNotRegex(dump(first), "夏小风|测试委托|企业表格合并")
        second = httpd.dispatch(
            self.db, "/api/privacy", dict(after=first["after"], end=first["end"])
        )
        self.assertFalse(second["hits"] or second["more"])
        self.assertEqual(second["checked"], 1)
        with self.db.session() as tx:
            self.assertEqual(tx.history(project["id"]), original)
            self.assertIsNone(tx.meta("receipts"))
        for invalid in (True, -1, "0", 100000):
            with self.assertRaises(ValueError):
                httpd.dispatch(self.db, "/api/privacy", dict(after=invalid))

    def test_local_model_failures_have_distinct_safe_hints(self):
        with self.db.session(True) as tx:
            assistant.save(tx, dict(v=0, provider="ollama", features=["buyer", "extract"]))
        request = dict(text="求做Excel表格合并，预算2000元。")
        token = assistant.assist(self.db, request)["preview"]["token"]
        good = dict(summary="合并报表", uncertainty="核对期限", evidence=["Excel"])
        leak = "private-payload-must-not-appear"
        for result, kind in (
            (network.RemoteError("HTTP 401，" + leak), "credentials"),
            (network.RemoteError("HTTP 429，" + leak), "busy"),
            (network.RemoteError("连接超时"), "timeout"),
            (network.RemoteError("网络异常 " + leak), "connection"),
            (OSError(leak), "connection"),
            ("invalid " + leak, "format"),
            (dump(dict(good, evidence=["编造的证据"])), "evidence"),
            (dump(dict(good, summary="已授权")), "boundary"),
            (dump(dict(good, ready=True)), "boundary"),
            (dump(dict(good, price=1999)), "boundary"),
            (dump(good), "model"),
        ):
            raw = (
                result
                if isinstance(result, Exception)
                else dump(dict(choices=[dict(message=dict(content=result))]))
            )
            with self.subTest(kind=kind), patch.object(network, "request", side_effect=[raw]):
                answer = assistant.assist(self.db, dict(request, confirm=token))
                self.assertNotIn(leak, dump(answer))
                if kind == "model":
                    self.assertEqual(answer["mode"], "model")
                else:
                    self.assertEqual(answer["mode"], "local")
                    self.assertIn("已回退本地规则", answer["status"])
                    self.assertEqual(answer["cause"], kind)
                    self.assertIsNone(answer["advice"])
        with patch.object(assistant.vault, "load", side_effect=ValueError(leak)):
            answer = assistant.assist(self.db, dict(request, confirm=token))
            self.assertNotIn(leak, dump(answer))
            self.assertEqual(answer["cause"], "credentials")
