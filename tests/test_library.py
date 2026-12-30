"""Independent fixtures for safe sharing and opt-in, future-only feedback."""

import tempfile
import unittest
from unittest.mock import patch

from soloradar import library, packs, projects, settings
from soloradar.httpd import dispatch
from soloradar.store import Conflict, Store, dump


class Library(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Store(tmp.name)
        self.session = self.db.session(True)
        self.tx = self.session.__enter__()
        self.addCleanup(self.session.__exit__, None, None, None)

    def run_task(self, write=False, **x):
        return library.handle(self.tx, x, write=write)

    def bundle(self, key="sheets", mode="skip"):
        return self.run_task(task="pack", example=key, mode=mode)

    def adopt(self, data):
        return self.run_task(True, task="pack", op="import", **data)

    def undo(self):
        state = self.run_task(task="list")
        return self.run_task(
            True, task="pack", op="undo", token=state["latest"]["token"], v=state["v"]
        )

    def test_example_roundtrip(self):
        for key in packs.EXAMPLES:
            before = settings.read(self.tx)
            with patch("socket.create_connection", side_effect=AssertionError):
                p = self.bundle(key)
                self.assertEqual(before, settings.read(self.tx))
                self.assertEqual(self.adopt(p)["added"], 2)
                opts = settings.read(self.tx)
                self.assertEqual(opts["selected"], before["selected"])
                output = self.run_task(
                    task="pack",
                    export=True,
                    services=list(opts["services"]),
                    plans=list(opts["plans"]),
                )
                self.assertEqual(output["pack"], p["pack"])
                self.undo()
                after = settings.read(self.tx)
                self.assertFalse(after["plans"] or after["services"])

    def test_stale_preview_and_conflict(self):
        old = self.bundle()
        with self.assertRaises(ValueError):
            self.adopt(dict(old, pack=self.bundle("video")["pack"]))
        self.adopt(old)
        with self.assertRaises(Conflict):
            self.adopt(old)
        self.assertFalse(any(r["name"] for r in self.bundle()["items"]))
        self.adopt(self.bundle(mode="rename"))
        s = self.run_task(task="list")
        self.assertEqual(len(s["services"]), 2)
        self.run_task(task="pack", export=True, services=list(s["services"]))
        self.undo()
        self.assertEqual(len(self.run_task(task="list")["services"]), 1)

    def test_mixed_conflicts_redacted_diff_and_undo(self):
        settings.change(
            self.tx,
            dict(
                v=0,
                op="service",
                value=dict(
                    name="表格自动化专项",
                    words=["本机业务私词"],
                    tools="本机样件说明",
                    production=9,
                ),
            ),
            {},
        )
        settings.change(
            self.tx,
            dict(
                v=1,
                op="plan",
                value=dict(
                    name="表格自动化委托",
                    include=["不公开词"],
                    query="不外发查询",
                    regions=["不公开地区"],
                ),
            ),
            {},
        )
        before = settings.read(self.tx)
        request = dict(task="pack", example="sheets", choices={"services:0": "rename"})
        data = self.run_task(**request)
        self.assertEqual(before, settings.read(self.tx))
        self.assertEqual(data["summary"]["services"], dict(new=0, renamed=1, skipped=0))
        self.assertEqual(data["summary"]["plans"], dict(new=0, renamed=0, skipped=1))
        svc, plan = data["items"]
        self.assertEqual((svc["name"], plan["name"]), ("表格自动化专项导入1", ""))
        values = {f["field"]: f for f in svc["fields"]}
        self.assertTrue(values["words"]["hidden"])
        self.assertEqual((values["production"]["before"], values["production"]["after"]), (9, 5))
        self.assertFalse(values["rework"]["changed"])
        for private in ("本机业务私词", "本机样件说明", "不公开词", "不外发查询", "不公开地区"):
            self.assertNotIn(private, dump(data))
        with self.assertRaises(ValueError):
            self.adopt(dict(data, choices={"plans:0": "rename"}))
        for wrong in ({"plans:0": "overwrite"}, {"services:9": "skip"}):
            with self.assertRaises(ValueError):
                self.run_task(**dict(request, choices=wrong))
        result = self.adopt(data)
        self.assertEqual(result["summary"], data["summary"])
        self.assertEqual(result["added"], 1)
        self.assertEqual(self.run_task(task="list")["latest"]["summary"], data["summary"])
        self.assertEqual(self.undo()["removed"], 1)
        after = settings.read(self.tx)
        for k in ("services", "plans", "selected"):
            self.assertEqual(before[k], after[k])

    def test_alias_does_not_steal_an_incoming_name(self):
        data = self.bundle()
        self.adopt(data)
        raw = data["pack"]
        raw["services"].append(dict(raw["services"][0], name="表格自动化专项导入1"))
        preview = self.run_task(task="pack", pack=raw, mode="rename")
        svc = [item for item in preview["items"] if item["group"] == "services"]
        self.assertEqual(svc[0]["name"], "表格自动化专项导入2")
        self.assertEqual(svc[1]["action"], "new")

    def test_reject_data_and_scripts(self):
        for bad in (
            "顾客王某",
            "中央街道七号",
            "https://invalid.test",
            "export cmd",
            "token",
            "<img>",
            "ＡＩ",
            "Excel\\n对账",
            "企业工作室",
            "API电话",
            "周报 · 6789",
        ):
            obj = self.bundle()["pack"]
            obj["services"][0]["words"] = [bad]
            with self.assertRaises(ValueError, msg=bad):
                packs.validate(obj)
        for field in (
            "api_key",
            "channels",
            "query",
            "callback",
            "skills",
            "tool",
            "regions",
            "address",
            "sample",
            "match",
            "tools",
        ):
            obj = self.bundle()["pack"]
            obj["services"][0][field] = "hidden"
            with self.assertRaises(ValueError):
                packs.validate(obj)
        with self.assertRaises(ValueError):
            packs.validate(dict(self.bundle()["pack"], version=True))
        self.assertFalse(settings.read(self.tx)["services"])

    def test_no_export_of_notes_or_endpoint(self):
        row = settings.change(
            self.tx,
            dict(
                v=0,
                op="service",
                value=dict(
                    name="脚本",
                    words=["对账"],
                    tools="本机单独存储的公司地址",
                    question="客户联系人",
                ),
            ),
            {},
        )
        data = self.run_task(task="pack", export=True, services=[row["id"]])
        for private in ("地址", "客户", "联系人", row["id"]):
            self.assertNotIn(private, dump(data))
        self.assertFalse(self.tx.all())

    def test_protect_reference_and_user_edits(self):
        self.adopt(self.bundle())
        key = next(iter(settings.read(self.tx)["services"]))
        row, _ = projects.add(self.tx, dict(text="找人做数据清洗，预算3000元"))
        self.assertEqual(key, row["route"]["service"])
        self.undo()
        self.assertIn(key, settings.read(self.tx)["paused"])
        self.assertEqual(self.tx.one(row["id"]), row)
        self.adopt(self.bundle("video"))
        s = self.run_task(task="list")
        settings.change(
            self.tx,
            dict(op="plan", v=s["v"], key=next(iter(s["plans"])), value=dict(name="自己修改")),
            {},
        )
        with self.assertRaises(ValueError):
            self.undo()
        self.assertIn("自己修改", self.run_task(task="list")["plans"].values())

    def learn(self, field="budget", word="集合镜头"):
        row, _ = projects.add(self.tx, dict(text="集合镜头，请看预算2300元", source=field))
        row = projects.change(
            self.tx,
            dict(
                id=row["id"],
                v=1,
                op="facts",
                facts=dict(
                    role="买方",
                    buyer="收到发单委托",
                    service="video",
                    budget=dict(kind="单价", proof="每个镜头"),
                ),
            ),
        )
        req = dict(task="rule", field=field, word=word, id=row["id"], projectV=row["v"])
        return row, req, self.run_task(**req)

    def enable(self, req, r):
        return self.run_task(True, **req, op="enable", v=r["v"], token=r["token"])

    def test_literal_replay_and_history(self):
        source, req, r = self.learn()
        self.assertEqual((r["read"], r["hits"], r["changed"]), (1, 1, 1))
        result = self.enable(req, r)
        self.assertEqual(self.tx.one(source["id"]), source)
        other, _ = projects.add(self.tx, dict(text="集合镜头，预算7800元"))
        a = projects.preview(self.tx, dict(id=other["id"]))
        self.assertEqual((a["budget"]["kind"], a["budget"]["amount"]), ("单价", 7800))
        self.assertFalse(a["ready"] or a["robust"] or a["budget"]["low"])
        for text in (
            "集合镜头，整单预算最多300元",
            "集合镜头，预算不超过300元",
            "集合镜头，整单预算300元",
        ):
            self.assertEqual(projects.preview(self.tx, dict(text=text))["budget"]["high"], 300)
        key = result["id"]
        self.run_task(True, task="rule", op="disable", v=1, key=key)
        self.assertEqual(
            projects.preview(self.tx, dict(text="集合镜头，预算3100元"))["budget"]["low"], 3100
        )
        request = dict(task="rule", key=key)
        self.enable(request, self.run_task(**request))
        self.run_task(True, task="rule", op="revoke", v=3, key=key)
        self.assertFalse(self.run_task(task="list")["hints"]["rules"])
        self.assertEqual(self.tx.one(other["id"]), other)

    def test_personal_unit_rule_preserves_background_and_total(self):
        _, req, r = self.learn()
        self.enable(req, r)
        for text in (
            "无需集合镜头，只做Excel对账，预算3000元",
            "已有集合镜头结果，求做微信小程序，预算3000元",
            "集合镜头，项目总费用3000元",
            "集合镜头，合计预算3000元",
            "集合镜头，总金额3000元",
        ):
            with self.subTest(text=text):
                self.assertEqual(
                    projects.preview(self.tx, dict(text=text))["budget"]["low"], 3000
                )

    def test_replay_all_matches_and_unchanged_fields(self):
        _, request, _ = self.learn()
        for i in range(12):
            projects.add(self.tx, dict(text=f"集合镜头，预算{2000 + i}元"))
        for i in range(9):
            projects.add(self.tx, dict(text=f"集合镜头，整单预算{2000 + i}元"))
        projects.add(self.tx, dict(text="不含所选关键词的发单"))
        before = self.tx.all()
        data = self.run_task(**request)
        self.assertEqual(
            (data["read"], data["hits"], data["changed"], data["unchanged"]), (23, 22, 13, 9)
        )
        self.assertEqual(len(data["examples"]), 22)
        for item in data["examples"]:
            delta = [
                (f["field"], f["before"], f["after"]) for f in item["fields"] if f["changed"]
            ]
            self.assertEqual(delta, [("budget", "定额", "单价")] if item["changed"] else [])
        self.assertEqual(before, self.tx.all())
        self.enable(request, data)
        self.assertEqual(before, self.tx.all())

    def test_buyer_service_and_boundaries(self):
        for field in ("role", "service"):
            _, q, r = self.learn(field)
            self.enable(q, r)
        a = projects.preview(self.tx, dict(text="集合镜头两组"))
        self.assertEqual((a["role"], a["service"]), ("意向", "video"))
        self.assertFalse(a["ready"])
        for text in ("无限修改", "已结单", "招聘全职"):
            blocked = projects.preview(self.tx, dict(text=text + "，集合镜头"))
            self.assertEqual(blocked["role"], "排除")
        self.assertFalse(projects.prepared(self.tx, dict(text="普通视频")).get("personal"))

    def test_never_promote_ads_or_prioritize_input_material(self):
        for field in ("role", "service"):
            row, _ = projects.add(self.tx, dict(text="需要整理Excel对账", source=field))
            row = projects.change(
                self.tx,
                dict(
                    id=row["id"],
                    v=1,
                    op="facts",
                    facts=dict(role="买方", buyer="委托邮件已收到", service="sheets"),
                ),
            )
            q = dict(task="rule", field=field, word="Excel", id=row["id"], projectV=row["v"])
            self.enable(q, self.run_task(**q))
        for text in ("求开发微信小程序，已有Excel文件供参考", "不需要Excel，只做小程序"):
            a = projects.preview(self.tx, dict(text=text))
            self.assertEqual(a["service"], "mini")
        ad = projects.preview(self.tx, dict(text="专业承接Excel对账，在线接单，明码标价2000元"))
        self.assertTrue(ad["skip"])
        row = projects.prepared(self.tx, dict(text="求开发微信小程序，Excel整理"))
        self.assertEqual(row["route"]["service"], "mini")

    def test_concurrent_or_forged(self):
        row, q, r = self.learn()
        with self.assertRaises(ValueError):
            self.run_task(**dict(q, word="任意短语"))
        with self.assertRaises(ValueError):
            self.enable(dict(q, field="service"), r)
        projects.add(self.tx, dict(text="集合镜头，预算100元"))
        with self.assertRaises(ValueError):
            self.enable(q, r)
        self.assertFalse(self.run_task(task="list")["hints"]["rules"])


class Receipts(unittest.TestCase):
    def test_atomic_request(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            request = dict(task="pack", example="image")
            p = dispatch(store, "/api/library", request)
            data = dict(request, v=p["v"], token=p["token"], op="import")
            dispatch(store, "/api/library-save", data, "e" * 32)
            with self.assertRaises(ValueError):
                dispatch(store, "/api/library-save", data, "e" * 32)
            with store.session() as tx:
                self.assertEqual(tx.meta("receipts")["e" * 32], dict(v=2, added=2))
                self.assertEqual(len(settings.read(tx)["services"]), 1)
