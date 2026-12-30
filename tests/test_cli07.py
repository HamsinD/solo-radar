"""Synthetic subprocess checks for the v0.7 Skill and workbench command contract."""

import codecs
import csv
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from soloradar import httpd, projects
from soloradar.model import now
from soloradar.store import Store, dump
from tests.test_pricing import CONFIG, FACTS, QUOTE
from tests.test_store import PAID

ROOT = Path(__file__).resolve().parents[1]


class Skill07(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = [sys.executable, "-B", "-m", "soloradar", "--home", tmp.name]
        self.store = Store(tmp.name)

    def execute(self, *args, data="", ok=True, codec="utf-8"):
        raw = data if isinstance(data, str) else dump(data)
        child = subprocess.run(
            [*self.base, *args],
            cwd=ROOT,
            input=raw.encode("utf-8"),
            capture_output=True,
            env=dict(os.environ, PYTHONIOENCODING=codec),
            timeout=20,
        )
        self.assertEqual(child.returncode, 0 if ok else 2, child.stderr)
        if not ok:
            self.assertFalse(child.stdout)
        return child

    def cli(self, *args, data=""):
        return json.loads(self.execute(*args, data=data).stdout)

    def test_title_and_preview_match_workbench(self):
        raw = "需要两份 Excel 对账，联系 WX:buyer_demo"
        title = "门店合并"
        data = dict(text=raw, title=title, url="", source="手动录入")
        pre = self.cli("analyze", "--title", title, "--preview", data=raw)
        self.assertEqual(pre, json.loads(dump(httpd.dispatch(self.store, "/api/preview", data))))
        self.assertEqual(pre["intake"]["hidden"], 1)
        self.assertNotIn("buyer_demo", dump(pre))
        self.assertEqual(self.cli("list"), [])
        row = self.cli("add", "--title", title, data=raw)
        self.assertEqual(row["title"], title)
        self.assertEqual(row["text"], pre["intake"]["text"])
        self.assertEqual(row["analysis"], self.cli("analyze", "--title", title, data=raw))

    def test_templates_are_strict_local_previews(self):
        for key in ("json", "atom", "rss", "github"):
            preview = self.cli("template", key)
            self.assertIn("合成委托", preview["mapped"]["title"])
            loaded = self.cli("template", data="\ufeff" + dump(preview["pack"]))
            self.assertEqual(loaded["pack"], preview["pack"])
        duplicate = '{"version":1,' + dump(preview["pack"])[1:]
        self.execute("template", data=duplicate, ok=False)
        self.execute("template", data=dict(op="export", key="github"), ok=False)
        self.assertEqual(self.cli("settings")["v"], 0)
        self.assertEqual(self.cli("list"), [])

    def test_privacy_snapshot_is_paginated_and_text_free(self):
        raw = "导出委托，wx:buyer_demo"
        with self.store.session(True) as tx:
            row = dict(projects.new(dict(text=raw)), text=raw)
            row, _ = tx.add(row, projects.identity(row))
            row["text"] = "导出委托"
            for _ in range(100):
                tx.save(row, "合成")
        first = self.cli("privacy")
        self.assertTrue(first["more"])
        self.assertEqual(first["checked"], 100)
        self.assertEqual(first["hits"][0]["id"], row["id"])
        self.assertNotRegex(dump(first), "buyer_demo|导出委托")
        more = self.cli("privacy", "--after", str(first["after"]), "--end", str(first["end"]))
        self.assertEqual(more["checked"], 1)
        self.assertFalse(more["more"])
        self.assertEqual(more["hits"], [])
        self.assertEqual(len(self.cli("history", row["id"])), 101)

    def test_offer_amend_work_compare_and_csv(self):
        self.cli("configure", data=dict(CONFIG, v=0))
        row = self.cli("add", "--source", "=私人渠道", data="求做 Excel 对账，预算 1800 元")

        def request(**payload):
            return dict(id=row["id"], v=row["v"], **payload)

        def change(**payload):
            nonlocal row
            row = self.cli("change", data=request(**payload))

        change(op="facts", facts=FACTS)
        change(op="plan", plan=QUOTE)
        doc = dict(
            title="订单对账",
            tax="含税",
            term="三天",
            options=[dict(price=1800, scope="核对订单")],
            acceptance="抽查十条",
            revisions="一轮",
            payment="验收后付清",
        )
        query = request(mode="offer", **doc)
        self.assertEqual(
            self.cli("offer", data=query), httpd.dispatch(self.store, "/api/offer", query)
        )
        periods = dict(
            query,
            options=[
                dict(price=1800, scope="3天内交付"),
                dict(price=1900, scope="三个工作日交付"),
            ],
        )
        checked = self.cli("offer", "--check-terms", data=periods)
        self.assertEqual(checked["conflictingOptions"], ["方案 B"])
        self.assertEqual(checked["document"], self.cli("offer", data=periods))
        self.assertNotIn("conflictingOptions", checked["document"])
        self.execute("offer", "--check-terms", data=request(mode="estimate"), ok=False)
        failed = self.execute("offer", data=dict(query, title="交付联系 wx:buyer_demo"), ok=False)
        self.assertNotIn(b"buyer_demo", failed.stderr)
        self.assertEqual(self.cli("show", row["id"])["quotes"], [])
        change(op="quoted")
        change(op="won", amount=1800, quote=1, reason="已接受")
        self.execute("offer", data=query, ok=False)
        extra = dict(hours=1, reserve=1, cost=20, scope="增加附件核对", amount=500)
        estimate = self.cli("offer", data=request(mode="estimate", **extra))
        self.assertEqual((estimate["minimum"], estimate["whole"]), (467, 267))
        quote = self.cli("offer", data=request(mode="change", **extra, **doc))
        self.assertEqual(quote["total"], 2300)
        self.assertEqual(quote["options"][0]["price"], 500)
        self.execute("change", data=request(op="amend", **extra), ok=False)
        change(op="amend", confirmed=True, reason="签署补充条款", **extra)
        change(op="work", action="add", workKind="production", seconds=18000)
        summary = self.cli("show", row["id"])["workSummary"]
        self.assertEqual(summary["seconds"], 18000)
        self.assertEqual(summary["plannedSeconds"], 7 * 3600)
        change(**dict(PAID, amount=2300, cost=60, on=now().date().isoformat()))
        report = self.cli("earnings")
        self.assertEqual(
            report, httpd.dispatch(self.store, "/api/earnings", dict(mode="compare"))
        )
        self.assertEqual(report["totals"]["hoursDelta"], 1)
        self.assertEqual(report["totals"]["actual"], 251.25)
        # Use an ASCII process default to catch accidental locale-dependent CSV writes.
        raw = self.execute("settlements", codec="ascii").stdout
        expected = httpd.dispatch(self.store, "/api/earnings", dict(mode="csv"))
        self.assertEqual(raw, expected["csv"].encode("utf-8"))
        self.assertTrue(raw.startswith(codecs.BOM_UTF8))
        self.assertNotIn(b"\r\r\n", raw)
        self.assertEqual(raw.count(b"\r\n"), 2)
        contents = raw.decode("utf-8-sig")
        self.assertNotRegex(contents, "私人渠道|补充条款|附件核对|对账")
        records = list(csv.DictReader(io.StringIO(contents)))
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["其中增项"], "500.00")
        self.assertEqual(records[0]["净收入"], "2010.00")
        self.assertEqual(records[0]["实际净时薪"], "251.25")
