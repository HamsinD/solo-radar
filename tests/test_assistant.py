"""Read-only assistance, ephemeral credentials and deterministic local fallbacks."""

import json
import os
import secrets
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

from soloradar import assistant, demo, httpd, network, projects, vault
from soloradar.store import Conflict, Store, dump

TEXT = "想找人做 Excel 对账，整单预算 3000 元。联系人：小明，手机 13800000000，客户名：样本公司。"


def reply(value="OK"):
    return dump(
        dict(
            choices=[
                dict(
                    message=dict(content=dump(value) if isinstance(value, dict) else value),
                    finish_reason="stop",
                )
            ]
        )
    )


def answer(**change):
    return dict(
        dict(
            summary="可能有订单合并需求",
            evidence=["Excel 对账"],
            uncertainty="需核实订单格式和数量",
        ),
        **change,
    )


class Safety(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = d.name
        self.store = Store(self.root)
        self.token = secrets.token_urlsafe(32)
        with self.store.session(True) as tx:
            row, _ = projects.add(tx, dict(text=TEXT, url="https://private.example.test/hidden"))
            self.row = projects.change(
                tx, dict(id=row["id"], v=1, op="memo", note="仅自己看的备注")
            )
            tx.configure(
                dict(
                    v=0,
                    skills=dict(
                        sheets=dict(status="已实测", sample="不外发样件", tools="不外发工具")
                    ),
                )
            )

    def cfg(self, **values):
        return dict(
            dict(
                provider="openai",
                storage="session",
                secret=self.token,
                v=0,
                features=list(assistant.TASKS),
            ),
            **values,
        )

    def save(self, **x):
        return httpd.dispatch(self.store, "/api/ai-config", self.cfg(**x))

    def status(self):
        with self.store.session() as tx:
            return assistant.public(tx)

    def use(self, task="buyer", **fields):
        return httpd.dispatch(
            self.store, "/api/assist", dict(dict(task=task, id=self.row["id"], v=2), **fields)
        )

    def test_zero_key_default(self):
        with patch("soloradar.network.request") as send:
            for task in assistant.TASKS:
                x = self.use(task)
                self.assertTrue(x["local"]["summary"])
                self.assertNotIn("preview", x)
                self.assertEqual(x["mode"], "local")
            self.assertEqual(self.status()["provider"], "offline")
            self.assertFalse(self.status()["ready"])
            self.assertIn("整单", self.use("questions")["local"]["summary"])
            send.assert_not_called()

    def test_save_replace_clear_and_no_echo(self):
        result = httpd.dispatch(self.store, "/api/ai-config", self.cfg(), "a" * 32)
        self.assertEqual(result, dict(v=1))
        self.assertTrue(self.status()["ready"])
        with self.store.session() as tx:
            stored = assistant.read(tx)
            self.assertEqual(vault.load(self.store, stored), self.token)
            self.assertNotIn("ref", self.status())
            self.assertEqual(tx.meta("receipts")["a" * 32], dict(v=1))
        self.assertNotIn(self.token, dump(self.status()))
        self.assertNotIn(self.token.encode(), self.store.file.read_bytes())
        another = Store(self.root)
        with another.session() as tx:
            self.assertFalse(assistant.public(tx)["ready"])
        with self.assertRaises(Conflict):
            self.save()
        new = secrets.token_hex(16)
        self.save(v=1, secret=new)
        self.assertEqual(list(self.store.secrets.values()), [new])
        self.assertNotIn(new.encode(), self.store.file.read_bytes())
        httpd.dispatch(self.store, "/api/ai-config", dict(provider="offline", v=2))
        self.assertFalse(self.store.secrets)
        self.assertFalse(self.status()["ready"])

    def test_keychain_scoped_mock(self):
        fake = {}

        def command(action, k, v=None):
            if action == "add":
                fake[k] = v
            elif action == "delete":
                fake.pop(k)
            else:
                return fake.get(k)

        with (
            patch.object(vault, "KEYCHAIN", True),
            patch.object(vault, "native", side_effect=command),
        ):
            self.save(storage="keychain")
            self.assertEqual(len(fake), 1)
            with self.store.session() as tx:
                cfg = assistant.read(tx)
                self.assertEqual(vault.load(self.store, cfg), self.token)
                with self.assertRaises(ValueError):
                    vault.load(self.store, dict(cfg, base="https://moved.example.test/v1"))
            self.save(v=1, storage="keychain", secret=secrets.token_hex(18))
            self.assertEqual(len(fake), 1)
            self.assertNotIn(self.token, list(fake.values()))
            httpd.dispatch(self.store, "/api/ai-config", dict(v=2, provider="offline"))
            self.assertFalse(fake)

    def test_failed_commit_does_not_orphan_session_or_previous_key(self):
        self.save()
        with self.assertRaisesRegex(ValueError, "模拟存储失败"), self.store.session(True) as tx:
            assistant.save(tx, self.cfg(v=1, secret=secrets.token_hex(16)))
            raise ValueError("模拟存储失败")
        self.assertEqual(list(self.store.secrets.values()), [self.token])
        self.assertEqual(self.status()["v"], 1)
        self.assertTrue(self.status()["ready"])

    def test_keychain_rollback_and_cleanup_denied_are_visible(self):
        fake = {}
        deny = False

        def native(action, k, value=""):
            if action == "add":
                fake[k] = value
            if action == "delete":
                if deny:
                    raise ValueError()
                fake.pop(k)

        with (
            patch.object(vault, "KEYCHAIN", True),
            patch.object(vault, "native", side_effect=native),
        ):
            self.save(storage="keychain")
            with self.assertRaises(ValueError), self.store.session(True) as tx:
                assistant.save(
                    tx, self.cfg(v=1, storage="keychain", secret=secrets.token_hex(16))
                )
                raise ValueError()
            self.assertEqual(list(fake.values()), [self.token])
            deny = True
            result = httpd.dispatch(self.store, "/api/ai-config", dict(v=1, provider="offline"))
            self.assertIn("解除绑定", result["warning"])
            self.assertNotIn(self.token, dump(result))
            self.assertEqual(self.status()["provider"], "offline")

    def test_environment_requires_explicit_binding(self):
        address = "https://custom.example.test/v1"
        with patch.dict(os.environ, {"SOLORADAR_CUSTOM_KEY": self.token}, clear=True):
            self.save(provider="custom", storage="env", model="test", base=address, secret="")
            self.assertFalse(self.status()["ready"])
            self.assertNotIn("preview", self.use())
            os.environ["SOLORADAR_CUSTOM_BASE"] = address
            self.assertTrue(self.status()["ready"])
            preview = self.use()["preview"]
            with patch("soloradar.network.request", return_value=reply(answer())) as send:
                self.assertEqual(self.use(confirm=preview["token"])["mode"], "model")
                self.assertEqual(send.call_args.kwargs["secret"], self.token)
                self.assertEqual(send.call_args.args, (address + "/chat/completions",))

    def test_invalid_import_cannot_redirect_bound_credentials(self):
        with (
            patch.dict(os.environ, {"SOLORADAR_OPENAI_KEY": self.token}, clear=True),
            patch("soloradar.network.request") as send,
        ):
            self.save(storage="env", secret="")
            self.assertTrue(self.status()["ready"])
            with self.store.session(True) as tx:
                cfg = assistant.read(tx)
                tx.put("assistant", dict(cfg, base="https://other.example.test/api"))
            self.assertFalse(self.status()["ready"])
            self.assertNotIn("other.example", dump(self.status()))
            self.assertNotIn("preview", self.use())
            with self.assertRaises(ValueError):
                assistant.test(self.store, dict(consent=True, v=1))
            send.assert_not_called()
            self.save(v=1)
            self.assertTrue(self.status()["ready"])
        other = Store(self.root)
        with self.assertRaises(ValueError):
            httpd.dispatch(other, "/api/ai-config", self.cfg(secret="", v=2))
        self.assertEqual(assistant.assist(other, dict(text=TEXT))["mode"], "local")

    def test_intent_and_deliverable_clauses_are_grounded(self):
        txt = "需要 15 份 Excel，每周对账，周五前交付。联系方式：示例用户。"
        for task in ("buyer", "deliverables"):
            local = assistant.assist(self.store, dict(task=task, text=txt))["local"]
            self.assertIn("需要 15 份 Excel", local["evidence"])
            self.assertTrue(all(t in txt for t in local["evidence"]))
            self.assertNotIn("示例用户", dump(local))
        self.assertIn("周五前交付", local["evidence"])
        for text in ("本人接单，在线接单", "全职招聘，月薪面谈", "无效说明", "已结单"):
            self.assertNotIn(
                "原文有委托意向",
                assistant.assist(self.store, dict(task="buyer", text=text))["local"]["summary"],
            )

    def test_fixed_presets_and_key_reuse(self):
        for provider in ("openai", "qwen", "deepseek", "ollama"):
            preset = assistant.validate(dict(provider=provider))
            self.assertEqual(preset["model"], assistant.PRESETS[provider]["model"])
        self.save()
        for patch_ in (
            {"base": "https://fake.example.org"},
            {
                "provider": "custom",
                "model": "alt",
                "base": "https://demo.example.test/ai",
                "secret": "",
            },
            {"provider": "ollama", "model": "abc-cloud", "secret": "", "storage": "none"},
            {"features": ["send"]},
            {"storage": "env"},
            {"model": self.token},
            {"provider": "deepseek", "secret": ""},
        ):
            with self.subTest(fields=list(patch_)), self.assertRaises(ValueError):
                self.save(v=1, **patch_)
        self.assertEqual(list(self.store.secrets.values()), [self.token])
        self.assertEqual(self.status()["v"], 1)

    def test_probe_is_constant_and_does_not_save(self):
        with patch("soloradar.network.request", return_value=reply()) as send:
            with self.assertRaises(ValueError):
                httpd.dispatch(self.store, "/api/ai-test", self.cfg())
            send.assert_not_called()
            r = httpd.dispatch(self.store, "/api/ai-test", self.cfg(consent=True, text=TEXT))
            self.assertTrue(r["ok"])
            self.assertEqual(send.call_args.kwargs["body"]["messages"][1]["content"], "OK")
            self.assertNotIn("对账", str(send.call_args))
            self.assertEqual(self.status()["v"], 0)
            self.assertFalse(self.store.secrets)

    def test_demo_ignores_all_credentials(self):
        db = Store(self.root, True)
        with patch("soloradar.network.request") as remote:
            with self.assertRaises(ValueError):
                httpd.dispatch(db, "/api/ai-config", self.cfg())
            with self.assertRaises(ValueError):
                httpd.dispatch(db, "/api/ai-test", self.cfg(consent=True))
            self.assertNotIn("preview", assistant.assist(db, dict(text=TEXT, confirm="x")))
            remote.assert_not_called()

    def test_redaction_and_payload_authorization(self):
        self.save(features=["match", "risk"])
        with patch("soloradar.network.request", return_value=reply(answer())) as remote:
            self.assertNotIn("preview", self.use("buyer"))
            view = self.use("match")["preview"]
            self.assertIn("候选技能", view["values"])
            for private in (
                "13800000000",
                "小明",
                "样本公司",
                "private.example.test",
                "不外发",
                "仅自己",
                "密钥",
                self.token,
            ):
                self.assertNotIn(private, dump(view))
            token = view["token"]
            self.assertNotIn("preview", self.use("risk", confirm=token))
            self.assertEqual(self.use("match", confirm="wrong")["mode"], "local")
            remote.assert_not_called()
            result = self.use("match", confirm=token)
            self.assertEqual(result["advice"], answer())
            self.assertNotIn(self.token, dump(result))
            self.assertEqual(
                json.loads(remote.call_args.kwargs["body"]["messages"][1]["content"]),
                view["values"],
            )
            self.assertEqual(
                remote.call_args.kwargs["body"]["messages"][0]["content"], view["system"]
            )
            self.assertEqual(remote.call_count, 1)
            self.save(v=1, features=[], secret="")
            self.assertNotIn("preview", self.use("match", confirm=token))
            self.assertEqual(remote.call_count, 1)
        with self.store.session() as tx:
            self.assertEqual(tx.one(self.row["id"]), self.row)
            self.assertEqual(len(tx.history(self.row["id"])), 2)

    def test_malformed_unsafe_or_ungrounded_model_is_never_accepted(self):
        self.save()
        token = self.use()["preview"]["token"]
        bad = [
            reply("garbage"),
            reply(answer(ready=True)),
            reply(answer(uncertainty="")),
            reply(answer(summary="可以直接报价 9999 元")),
            reply(answer(evidence=["我有买方授权"])),
            reply(answer(summary="已授权")),
            reply(answer(summary=self.token)),
            reply(answer(summary="<script>foo</script>")),
            reply(answer(summary="请访问 https://test.example.org")),
            reply(answer(summary="下单请联系我")),
            dump(dict(choices=[dict(message=dict(content=dump(answer()), tool_calls=[{}]))])),
        ]
        for response in bad:
            with patch("soloradar.network.request", return_value=response):
                result = self.use(confirm=token)
                self.assertEqual(result["mode"], "local")
                self.assertIsNone(result["advice"])
                self.assertNotIn(self.token, dump(result))
        for error in (
            network.RemoteError("连接超时"),
            OSError(self.token),
            ValueError(self.token),
        ):
            with patch("soloradar.network.request", side_effect=error):
                r = self.use(confirm=token)
                self.assertIn("回退", r["status"])
                self.assertNotIn(self.token, dump(r))

    def test_all_tasks_and_question_guard(self):
        self.save()
        for task in ("buyer", "deliverables", "match", "risk", "questions"):
            x = self.use(task)
            value = answer()
            if task == "questions":
                value["questions"] = [dict(key="scope", text="方便确认表格数量和截止日期吗？")]
            with patch("soloradar.network.request", return_value=reply(value)):
                r = self.use(task, confirm=x["preview"]["token"])
                self.assertEqual(r["mode"], "model", r)
                if task == "questions":
                    self.assertIn("表格数量", r["advice"]["draft"])
        for k, question in (
            ("cost", "时薪多少？"),
            ("scope", "请扫码付款？"),
            ("scope", "确定 3000 元吗？"),
        ):
            with patch(
                "soloradar.network.request",
                return_value=reply(answer(questions=[dict(key=k, text=question)])),
            ):
                self.assertEqual(
                    self.use("questions", confirm=x["preview"]["token"])["mode"], "local"
                )
        self.assertNotIn(
            "preview",
            assistant.assist(self.store, dict(text="已结单，Excel 对账", task="questions")),
        )

    def test_aggregate_uses_no_project_data(self):
        staged = Store(self.root, True)
        demo.seed(staged)
        with staged.session() as src, self.store.session(True) as tx:
            for row in src.all():
                if row.get("paid"):
                    tx.add(row, row["id"])
        self.save()
        view = self.use("review")
        values = view["preview"]["values"]
        self.assertEqual(list(values), ["统计"])
        self.assertNotIn("门店", dump(values))
        self.assertNotIn("5100", dump(values))
        self.assertNotIn("Excel", dump(values))
        self.assertTrue(view["local"]["labels"])
        with patch(
            "soloradar.network.request",
            return_value=reply(answer(summary="检查返工原因", evidence=values["统计"][:1])),
        ):
            self.assertEqual(
                self.use("review", confirm=view["preview"]["token"])["mode"], "model"
            )

    def test_change_during_model_call_discards_advice(self):
        self.save()

        def late(*args, **kwargs):
            self.save(v=1, secret="", model="different")
            return reply(answer())

        token = self.use()["preview"]["token"]
        with patch("soloradar.network.request", side_effect=late):
            self.assertIn("过期", self.use(confirm=token)["status"])

    def test_cli_with_no_key(self):
        base = [sys.executable, "-B", "-m", "soloradar", "--home", self.root]

        def run(*args, stdin=""):
            return json.loads(
                subprocess.check_output(
                    [*base, *args], input=stdin, text=True, encoding="utf8", timeout=6
                )
            )

        self.assertFalse(run("ai-status")["ready"])
        self.assertEqual(run("assist", "buyer", stdin=TEXT)["mode"], "local")
        self.assertIn("整单", run("assist", "questions", self.row["id"])["local"]["summary"])
        self.assertEqual(run("set", stdin=dump(dict(v=0, op="select", key="priced")))["v"], 1)
        self.assertEqual(run("settings")["selected"], "priced")
        self.assertEqual(
            run("ai-config", stdin=dump(dict(provider="ollama", v=0, features=["risk"])))["v"], 1
        )
        self.assertIn("preview", run("assist", "risk", stdin=TEXT))


class Loopback(unittest.TestCase):
    def test_local_http_and_no_redirect_following(self):
        seen = []

        class Stub(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                message = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                seen.append((self.path, self.headers.get("Authorization"), message["model"]))
                if message["model"] == "moved":
                    self.send_response(302)
                    self.send_header("Location", "/other")
                    self.end_headers()
                    return
                content = reply("OK" if message["messages"][-1]["content"] == "OK" else answer())
                self.send_response(200)
                self.end_headers()
                self.wfile.write(content.encode())

        with (
            tempfile.TemporaryDirectory() as temp,
            ThreadingHTTPServer(("127.0.0.1", 0), Stub) as server,
        ):
            t = threading.Thread(target=server.serve_forever, daemon=True)
            t.start()
            try:
                db = Store(temp)
                base = "http://127.0.0.1:" + str(server.server_port) + "/v1"
                httpd.dispatch(
                    db,
                    "/api/ai-config",
                    dict(provider="ollama", base=base, features=["buyer"], v=0, model="tiny"),
                )
                self.assertTrue(assistant.test(db, dict(v=1, consent=True))["ok"])
                view = assistant.assist(db, dict(text=TEXT))
                self.assertEqual(
                    assistant.assist(db, dict(text=TEXT, confirm=view["preview"]["token"]))[
                        "mode"
                    ],
                    "model",
                )
                r = assistant.test(
                    db, dict(provider="ollama", base=base, v=1, model="moved", consent=True)
                )
                self.assertFalse(r["ok"])
                self.assertIn("302", r["message"])
                self.assertEqual(len(seen), 3)
                self.assertTrue(
                    all((path, key) == ("/v1/chat/completions", None) for path, key, name in seen)
                )
            finally:
                server.shutdown()
                t.join()
