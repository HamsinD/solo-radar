"""Exercise the exact CLI surface used by the project skill in a fresh data home."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from tests.test_pricing import CONFIG, FACTS, QUOTE

ROOT = Path(__file__).resolve().parents[1]


class CLI(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.base = [sys.executable, "-B", "-m", "soloradar", "--home", t.name]

    def cli(self, *args, stdin=""):
        return json.loads(
            subprocess.check_output(
                self.base + list(args), cwd=ROOT, input=stdin, text=True, encoding="utf8"
            )
        )

    def test_local_review_and_filtered_list(self):
        row = self.cli("add", stdin="找人做Excel，按小时150元")
        self.assertEqual(self.cli("list", "--recommended"), [])
        self.assertEqual(self.cli("list")[0]["quoteStatus"], "待核实")
        result = self.cli(
            "assist", "buyer", row["id"], "--scope", stdin=json.dumps({"委托节选": "Excel对账"})
        )
        self.assertEqual(result["mode"], "local")
        self.assertNotIn("preview", result)

    def test_bundle_trace_and_suggestions(self):
        pack = dict(task="pack", example="video")
        receipt = self.cli("library", stdin=json.dumps(pack))
        check = self.cli("library", stdin=json.dumps(dict(task="list")))
        self.assertEqual(check["services"], {})
        result = self.cli(
            "library-save",
            stdin=json.dumps(dict(pack, op="import", v=receipt["v"], token=receipt["token"])),
        )
        self.assertEqual(result["added"], 2)
        row = self.cli("add", stdin="求口播剪辑，成片两条，周五交付。")
        proof = self.cli("trace", row["id"])
        self.assertEqual(proof["first"]["channel"], "手动录入")
        result = self.cli("assist", "extract", row["id"], "--source", "brief")
        self.assertEqual(result["mode"], "local")
        self.assertEqual(len(self.cli("history", row["id"])), 1)
        self.assertEqual(self.cli("review")["attribution"]["channels"][0]["count"], 1)

    def test_skill_flow(self):
        self.cli("configure", stdin=(ROOT / "examples/profile.json").read_text(encoding="utf8"))
        text = "想找人做 Excel 合表，预算是 2000 元，周五前交付。"
        preview = self.cli("analyze", stdin=text)
        self.assertEqual(self.cli("list"), [])
        row = self.cli("add", stdin=text)
        self.assertEqual(row["analysis"], preview)
        self.assertEqual(row["analysis"]["lane"], "优先询问")
        self.assertFalse(self.cli("add", stdin=text)["created_new"])
        self.assertEqual(len(self.cli("ask")), 1)
        saved = self.cli("show", row["id"])
        self.assertEqual(saved["title"], "想找人做 Excel 合表")
        self.assertEqual(saved["text"], text)
        self.assertEqual(self.cli("review")["total"]["count"], 1)
        self.assertEqual(len(self.cli("history", row["id"])), 1)

    def test_configuration_examples_use_an_isolated_keyless_home(self):
        def example(k):
            return (ROOT / "examples" / (k + ".json")).read_text(encoding="utf8")

        self.assertEqual(self.cli("settings")["v"], 0)
        checked = self.cli("source-test", stdin=example("source-check"))
        self.assertEqual((checked["read"], checked["invalid"], checked["sample"]), (1, 0, True))
        self.assertEqual(self.cli("list"), [])
        chosen = self.cli("set", stdin=example("plan"))
        self.assertEqual(chosen["id"], self.cli("settings")["selected"])
        self.assertEqual(len(self.cli("channels")), 4)
        plan = self.cli("plan-preview", stdin=example("plan"))
        self.assertEqual((plan["read"], plan["hours"], plan["found"]), (0, 72, 0))
        new = dict(json.loads(example("service")), v=chosen["v"])
        service = self.cli("set", stdin=json.dumps(new))
        self.assertEqual(self.cli("analyze", stdin="需要播客后期")["service"], service["id"])
        self.assertEqual(self.cli("ai-status")["provider"], "offline")
        self.assertEqual(self.cli("ai-config", stdin=example("ollama")), {"v": 1})
        preview = self.cli("assist", "buyer", stdin="想做播客后期，每周两期")
        self.assertEqual(preview["mode"], "local")
        self.assertTrue(preview["preview"]["loopback"])
        self.assertNotIn("preview", self.cli("assist", "match", stdin="想做播客后期，每周两期"))
        self.cli("ai-config", stdin='{"v":1,"provider":"offline"}')
        self.assertFalse(self.cli("ai-status")["ready"])

    def test_skill_review_safety(self):
        self.cli("configure", stdin=json.dumps(dict(CONFIG, v=0)))
        row = self.cli("add", stdin="需要门店 Excel 对账，预算 1800 到 2200 元")

        def update(r, op, **values):
            return self.cli(
                "change", stdin=json.dumps(dict(id=r["id"], v=r["v"], op=op, **values))
            )

        for key, message in (
            ("rights", "尚未取得授权"),
            ("pilot", "试做不通过"),
            ("accept", "暂未约定验收标准"),
            ("scope", "待确认"),
            (None, ""),
        ):
            with self.subTest(key=key):
                facts = dict(FACTS)
                if key:
                    facts[key] = message
                row = update(row, "facts", facts=facts)
                row = update(row, "plan", plan=QUOTE)
                a = self.cli("show", row["id"])["analysis"]
                self.assertEqual(a["ready"], key is None)
                self.assertEqual(a["robust"], key is None)
                self.assertEqual(self.cli("list")[0]["robust"], a["robust"])
                if key == "scope":
                    self.assertIn("最晚交付时间", a["draft"])
                    self.assertEqual([i["code"] for i in a["issues"]], ["scope"])
                if key in ("rights", "pilot"):
                    self.assertFalse(a["draft"])
                    self.assertEqual(self.cli("ask"), [])

    @unittest.skipUnless(os.name == "posix", "requires a POSIX shell")
    def test_desktop_launchers(self):
        for script, mode in (
            ("demo.command", "demo"),
            ("start.command", "serve"),
            ("demo-en.command", "demo"),
            ("start-en.command", "serve"),
        ):
            result = subprocess.check_output(
                ["/bin/sh", str(ROOT / script), "--help"],
                cwd=Path(self.base[-1]),
                env=dict(
                    os.environ,
                    PATH=str(Path(sys.executable).parent) + os.pathsep + os.environ["PATH"],
                ),
                text=True,
                timeout=10,
            )
            if "-en." in script:
                self.assertIn("Workspace folder", result)
            self.assertIn("soloradar " + mode, result)
            self.assertIn("--port", result)

    def test_files(self):
        self.assertGreaterEqual(len(self.cli("channels")), 4)
        for name in ("leads.csv", "leads.json"):
            path = str(ROOT / "examples" / name)
            self.assertEqual(self.cli("import", path)["added"], 2)
            self.assertEqual(self.cli("import", path)["duplicates"], 2)
        self.assertEqual(len(self.cli("list")), 4)
        self.assertEqual(self.cli("review")["total"]["settled"], 0)
