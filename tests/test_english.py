"""English entry points and locale invariants, using disposable synthetic data."""

import csv
import io
import json
import secrets
import subprocess
import sys
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from soloradar import (
    assistant,
    decision,
    demo,
    desk,
    earnings,
    httpd,
    intake,
    intent,
    model,
    offers,
    plugins,
    pricing,
    projects,
    settings,
    templates,
)
from soloradar import localization as loc
from soloradar.plugins import feeds
from soloradar.store import Store, dump

BRIEF = "I need help with Excel reconciliation. Total budget CNY 2,500. Contact: Jamie Doe, hello@example.test."
HAN = r"[\u3400-\u9fff]"


def snapshot(tx):
    opts = settings.read(tx)
    return dict(
        desk.snapshot(tx),
        services=settings.catalog(opts),
        radar=settings.public(opts),
        ai=assistant.public(tx),
        checks=decision.CHECKS,
        reviews=decision.REVIEWS,
        sample=projects.SAMPLE,
        stages=projects.STAGES,
        losses=projects.LOSSES,
        plugins=plugins.describe(opts),
    )


class EnglishRules(unittest.TestCase):
    def test_corpus(self):
        from tools.evaluate import measure

        result = measure("english")
        self.assertGreaterEqual(result["size"], 130)
        self.assertEqual(result["errors"], [])

    def test_scopes_and_counterexamples(self):
        self.assertFalse(
            intent.route("We need a dashboard from our existing spreadsheets.")["ambiguous"]
        )
        self.assertTrue(intent.route("Build a chatbot and produce a training deck.")["ambiguous"])
        self.assertEqual(
            intent.route("I need a mini program. I can provide a product walkthrough as input.")[
                "service"
            ],
            "mini",
        )
        self.assertEqual(
            decision.classify("We can build a tool but need a freelance designer.")[0], "待核"
        )
        self.assertEqual(
            decision.classify("We need a monthly report. No unlimited changes.")[0], "意向"
        )
        self.assertEqual(
            decision.classify("We need a monthly report. Unlimited revisions.")[0], "排除"
        )
        self.assertEqual(
            decision.classify("Not full time, but this is an internship.")[0], "排除"
        )

    def test_prices_are_not_converted(self):
        for example in (
            "Budget: USD 2400",
            "JPY ¥2000",
            "CNY 3000 plus $40",
            "2000 GBP",
            "2,000 euros",
            "RMB 600 or CNY 1200",
            "Budget 2200",
            "预算2000元 per hour",
            "Budget 2.5 million CNY",
            "Budget 3,200 RMB or 4,000",
            "CNY 9000 bonus",
            "CNY 450 p.a.",
            "CNY 18.999",
            "-200 CNY",
        ):
            with self.subTest(text=example):
                self.assertIsNone(pricing.detect(example)["low"])
        for example in ("USD 2200", "JPY 2300", "CNY 1200 plus $400"):
            with self.assertRaises(ValueError):
                pricing.budget(dict(kind="定额", low=1500, proof=example))

    def test_mixed_currencies_and_split_prices(self):
        for phrase in (
            "$1,500 and 3200元",
            "对账预算 USD 400 或 3500元",
            "5000日元或¥400",
            "RMB 2,000 (per day)",
            "CNY 1,500 split across three contractors",
            "Three payments of CNY 2,000",
            "CNY 800 ceiling",
            "over RMB 3000 max",
        ):
            with self.subTest(phrase=phrase):
                self.assertIsNone(pricing.detect(phrase)["low"])
        a = pricing.detect("Charge RMB 500 (per week).")
        self.assertEqual((a["period"], a["proof"]), ("week", "RMB 500 (per week)"))
        self.assertEqual(pricing.detect("CNY 400 per spreadsheet")["unit"], "spreadsheet")
        self.assertEqual(pricing.detect("RMB 2000 ceiling")["high"], 2000)

    def test_billing_unit_precedes_or_follows_amount(self):
        for phrase, unit in (
            ("CNY 400 per 1k rows", "1k rows"),
            ("RMB 100 per finished minute", "finished minute"),
            ("per completed video CNY 800", "completed video"),
            ("RMB 200 for every completed sheet", "completed sheet"),
            ("CNY 350 per 30-second reel", "30-second reel"),
            ("RMB 1,000 per landing page", "landing page"),
            ("CNY 10 per SKU", "SKU"),
            ("CNY 200 per 1,000 source words", "1,000 source words"),
            ("CNY 2000 biweekly", "biweekly"),
            ("Fortnightly fee: RMB 600", "fortnightly"),
            ("RMB 2000 on a quarterly basis", "quarterly"),
        ):
            with self.subTest(text=phrase):
                rate = pricing.detect(phrase)
                self.assertEqual((rate["kind"], rate["low"], rate["unit"]), ("单价", None, unit))
                self.assertIn(unit.lower(), rate["proof"].lower())
        self.assertEqual(pricing.detect("RMB 500 for all 5 slides")["low"], 500)
        self.assertEqual(
            pricing.detect("CNY 2,000 for the whole project, paid in two milestones.")["low"],
            2000,
        )

    def test_cap_and_historical_payment_phrases(self):
        for phrase in (
            "Budget max. RMB 1500",
            "Maximum spend: CNY 1500",
            "RMB 1500 is our absolute maximum",
            "Maximum budget for the whole project is CNY 1500",
        ):
            with self.subTest(text=phrase):
                cap = pricing.detect(phrase)
                self.assertEqual((cap["kind"], cap["low"], cap["high"]), ("上限", None, 1500))
        for phrase in (
            "CNY 2000 has been paid",
            "CNY 400 (50% deposit)",
            "A 50% deposit of CNY 500.",
            "CNY 1500 was paid for last month's trial.",
        ):
            with self.subTest(text=phrase):
                self.assertIsNone(pricing.detect(phrase)["low"])
        previous = pricing.detect("RMB 400 was paid last week. New project budget: CNY 2500.")
        self.assertEqual(previous["low"], 2500)

    def test_caps_and_ranges(self):
        self.assertTrue(pricing.detect("We can spend less than CNY 2,000.")["strict"])
        self.assertFalse(pricing.detect("Up to 3000 RMB")["strict"])
        self.assertEqual(pricing.detect("We can pay over CNY 2000.")["low"], 2000.01)
        self.assertEqual(pricing.detect("CNY 3000 and 15 edits.")["kind"], "定额")
        self.assertEqual(pricing.detect("CNY 200–300 per 1000 words")["rateHigh"], 300)
        self.assertEqual(pricing.detect("Monthly rate: 2500 yuan")["period"], "month")
        self.assertEqual(pricing.detect("Budget is 3,000.00 RMB")["low"], 3000)
        self.assertEqual(pricing.detect("2000 CNY per project")["kind"], "单价")
        self.assertEqual(pricing.detect("CNY 1,500 to 2,500 per week")["period"], "week")

    def test_feed_filters(self):
        plan = dict(
            include=["Excel"],
            exclude=["full-time", "on-site"],
            mode="any",
            language="en",
            regions=[],
            minimum=2000,
            maximum=0,
            priced=True,
        )
        for t in ("CNY 2000", "RMB 2k–3k", "at least 2000 yuan"):
            self.assertEqual(
                feeds.match({}, "We need Excel help. No on-site or full-time role. " + t, plan),
                "",
            )
        for t in (
            "under 2,400 RMB",
            "$3,500",
            "2,200 CNY a day",
            "CNY 2000 per image",
            "CNY 2500 or 2800",
            "Budget 2500",
        ):
            self.assertEqual(feeds.match({}, "Excel file. " + t, plan), "budget")
        self.assertEqual(feeds.match({}, "Excel full-time. CNY 3000", plan), "exclude")
        self.assertEqual(
            feeds.match(dict(legacy=True), "Excel service. CNY 3000", plan), "unverified"
        )

    def test_mapped_price_and_foreign_currency_metadata(self):
        config = dict(
            kind="json",
            postHost="offline.example.test",
            fields=dict(
                items="",
                url="url",
                title="title",
                budget="price.amount",
                published="posted",
                language="language",
            ),
        )
        for code, expected in [
            ("USD", None),
            ("CNY", 2500),
            ("JPY", None),
            ("USD 4", None),
            ("RMB", 2500),
            ("XYZ", None),
        ]:
            raw = dump(
                [
                    dict(
                        url="/posts/7",
                        title="Create a spreadsheet",
                        price=dict(amount=2500, currency=code),
                        language="en",
                        posted="2025-01-01T17:30:00Z",
                    )
                ]
            )
            row = feeds.row_of(next(feeds.entries(raw, config)), config)
            self.assertEqual(row["published"], "2025-01-02T01:30:00+08:00")
            self.assertEqual(pricing.detect(row["text"])["low"], expected)

    def test_source_unit_metadata_can_veto_mapping(self):
        config = dict(
            kind="json",
            postHost="offline.example.test",
            fields=dict(
                items="", url="url", title="title", budget="price.amount", published="posted"
            ),
        )
        for metadata, price, expected in [
            ({"price_unit": "hour"}, {}, None),
            ({"budget_currency": "EUR"}, {}, None),
            ({"payPeriod": "month"}, {"currency": "CNY"}, None),
            ({"currencyCode": "CNY"}, {"unit": "hourly"}, None),
            ({}, {"currency": "RMB", "period": "per_file"}, None),
            ({}, {"unit": "unknown"}, None),
            ({"type": "job"}, {"unit": "fixed_price"}, 2500),
            ({}, {"currency": "CNY", "type": "project"}, 2500),
        ]:
            with self.subTest(metadata=metadata, price=price):
                source = dict(
                    url="/posts/8",
                    title="Build a dashboard",
                    price=dict(amount=2500, **price),
                    posted="2025-01-01T17:30:00Z",
                    **metadata,
                )
                row = feeds.row_of(next(feeds.entries(dump([source]), config)), config)
                self.assertEqual(pricing.detect(row["text"])["low"], expected)

    def test_timezone(self):
        self.assertEqual(
            model.timestamp("2026-01-31T08:00:01-08:00").isoformat(), "2026-02-01T00:00:01+08:00"
        )
        with self.assertRaises(ValueError):
            model.timestamp("2026-01-31T08:00:00")

    def test_addresses_end_before_terms(self):
        for line in (
            "Address: 18 Example Road, Eastview, NY 10100, budget CNY 2,500.",
            "Hand over at 18 Example Rd., Eastview, NY 10100, CNY 2,500.",
            "18 Example Road, Eastview, NY 10100, deadline Friday. CNY 2,500.",
        ):
            for masked in (model.clean(line), assistant.redact(line)):
                self.assertNotRegex(masked, "Example|Eastview|10100")
                self.assertIn("CNY 2,500", masked)

    def test_redaction(self):
        for text in (
            "My name is Pat Jones. I need WeChat Pay.",
            "I am Pat Jones from Example House LLC. WeChat Pay is required.",
            "Call Pat Jones via +1 (202) 555-0145. Can we include WeChat Pay?",
            "Please build WeChat Pay. My address: 42 Sample Street.",
        ):
            for fn in [model.clean, assistant.redact]:
                masked = fn(text)
                self.assertIn("WeChat Pay", masked)
                self.assertNotRegex(masked, "Pat|Jones|Example House|0145|42 Sample")
        self.assertEqual(
            assistant.redact("I need email automation. Please create a WeChat mini program."),
            "I need email automation. Please create a WeChat mini program.",
        )
        self.assertNotIn("Jamie", intake.headline(model.clean(BRIEF)))

    def test_client_offer_boundary(self):
        self.assertEqual(
            offers.public_text("Report USD and EUR separately"), "Report USD and EUR separately"
        )
        self.assertEqual(offers.public_text("One round of revisions"), "One round of revisions")
        for phrase in (
            "target rate",
            "private notes",
            "profit margin",
            "2 h buffer",
            "email@example.test",
            "cost of acquisition",
            "hourly rate",
            "1,500/h",
            "[Hidden]",
            "Client name: Pat Jones",
            "USD 2,000",
        ):
            with self.subTest(phrase=phrase), self.assertRaises(ValueError):
                offers.public_text(phrase)
        self.assertEqual(offers._period("Delivery in 4 business days.", scope=True), (4, True))
        self.assertEqual(offers._period("3 days", scope=False), (3, False))
        self.assertIsNone(offers._period("Draft in 5 days", scope=True))


class EnglishViews(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.store = Store(self.root)

    def test_dual_language_snapshot(self):
        s = Store(self.root / "demo", demo=True)
        demo.seed(s, "en")
        with s.session() as tx:
            raw = snapshot(tx)
            old = deepcopy(raw)
            localized = loc.view("/api/state", raw)
            self.assertEqual(old, raw)
            self.assertEqual(len(localized["items"]), 12)
            self.assertEqual(localized["stats"]["total"]["net"], 5100)
            self.assertEqual(localized["calibration"]["sheets"]["n"], 3)
            self.assertEqual(loc.view("/api/state", raw), localized)
            for r, other in zip(raw["items"], localized["items"], strict=True):
                for field in ("title", "text", "facts", "note", "quotes", "v", "id", "stage"):
                    self.assertEqual(r[field], other[field])
                self.assertEqual(r["analysis"]["budget"], other["analysis"]["budget"])
                self.assertNotRegex(
                    other["title"] + other["text"] + other["analysis"]["draft"], HAN
                )
            ledger = earnings.report(tx, dict(mode="csv"))
            translated = loc.ledger(ledger)
            rows = lambda data: list(csv.reader(io.StringIO(data["csv"].lstrip("\ufeff"))))
            self.assertNotRegex(translated["csv"], HAN)
            self.assertEqual(
                [v[5:] for v in rows(ledger)[1:]], [v[5:] for v in rows(translated)[1:]]
            )

    def test_compact_does_not_mutate_cache(self):
        with self.store.session(True) as tx:
            for i in range(desk.LIMIT + 2):
                projects.add(tx, dict(title="Manual title", text=f"Task {i}. {BRIEF}"))
        with self.store.session() as tx:
            data = snapshot(tx)
            before = deepcopy(data)
            en = loc.state(data)
            self.assertIn("columns", en)
            self.assertEqual(data, before)
            self.assertIn("Spreadsheet automation", dump(en["items"]))
            self.assertNotIn("Jamie", dump(en))
            self.assertIn(
                "Spreadsheet automation",
                dump(
                    loc.view(
                        "/api/detail",
                        desk.detail(tx, dict(id=tx.all()[0]["id"], v=tx.all()[0]["v"])),
                    )
                ),
            )

    def test_manual_source_and_legacy_identity(self):
        raw = dict(text=BRIEF, source="手动录入")
        with self.store.session(True) as tx:
            previous = model.previous_clean(BRIEF, 8000)
            record = dict(
                projects.new(raw), text=previous, title=intake.previous_headline(previous)
            )
            original, _ = tx.add(record, projects.identity(record))
            row, added = projects.add(tx, dict(text=BRIEF, source="Manual entry"))
            self.assertFalse(added)
            self.assertEqual(row["id"], original["id"])
            self.assertEqual(row["text"], previous)
            other, added = projects.add(
                tx, dict(text="I need a new Excel file.", title="已成交", source="已结算")
            )
            self.assertTrue(added)
            view = loc.project(projects.enriched(other, *tx.context()))
            self.assertEqual(view["source"], "已结算")
            self.assertEqual(view["title"], "已成交")

    def test_offline_samples(self):
        with patch("soloradar.network.request") as network:
            for key in templates.EXAMPLES:
                result = httpd.dispatch(
                    self.store, "/api/templates", dict(op="preview", key=key, v=0), lang="en"
                )
                self.assertIn("Demo brief", result["sample"])
                self.assertNotRegex(result["name"], HAN)
            network.assert_not_called()
        with self.store.session(True) as tx:
            for sample in (projects.EN_SAMPLE, projects.SAMPLE):
                with self.assertRaises(ValueError):
                    projects.add(tx, dict(text=sample))
            self.assertFalse(tx.all())

    def test_consent_exact_request_and_no_side_effects(self):
        request = dict(text=BRIEF, task="buyer")

        def ask(lang="en", **changes):
            return httpd.dispatch(self.store, "/api/assist", dict(request, **changes), lang=lang)

        temporary_key = secrets.token_urlsafe(32)
        response = dump(
            dict(
                summary="Possible reconciliation request",
                evidence=["Excel reconciliation"],
                uncertainty="The acceptance criteria are unclear.",
            )
        )
        with patch.object(assistant, "send", return_value=response) as send:
            self.assertEqual(ask()["mode"], "local")
            httpd.dispatch(
                self.store,
                "/api/ai-config",
                dict(
                    provider="openai",
                    storage="session",
                    secret=temporary_key,
                    v=0,
                    features=list(assistant.TASKS),
                ),
            )
            first = ask()["preview"]
            self.assertNotIn(temporary_key, dump(first))
            self.assertNotRegex(dump(first["values"]), r"Jamie|example\.test|\[已隐藏\]")
            self.assertIn("[Hidden]", dump(first["values"]))
            self.assertEqual(ask("zh", confirm=first["token"])["mode"], "local")
            scope = {loc.label("委托节选"): "Excel reconciliation, ask Pat. Contact: Jamie Doe"}
            self.assertEqual(ask(scope=scope, confirm=first["token"])["mode"], "local")
            final = ask(scope=scope)["preview"]
            self.assertNotIn("Jamie", dump(final))
            send.assert_not_called()
            result = ask(scope=scope, confirm=final["token"])
            self.assertEqual(result["mode"], "model", result["status"])
            self.assertEqual(send.call_count, 1)
            msgs = send.call_args.args[1]["messages"]
            self.assertEqual(msgs[0]["content"], final["system"])
            self.assertEqual(msgs[1]["content"], dump(final["values"]))
            for summary in (
                "I have sent a quote",
                "Approved and paid",
                "Target CNY 1,000",
                "I will contact them",
            ):
                send.return_value = dump(dict(json.loads(response), summary=summary))
                bad = ask(confirm=first["token"])
                self.assertEqual((bad["mode"], bad["cause"]), ("local", "boundary"))
                self.assertNotRegex(bad["status"], HAN)
        with self.store.session() as tx:
            self.assertFalse(tx.all())

    def test_loading_shell_and_localized_cli(self):
        template = (model.ROOT / "web/index.html").read_bytes()
        for default, query, english in [
            (True, "", True),
            (False, "", False),
            (True, "lang=zh", False),
            (False, "lang=en", True),
            (False, "lang=bad", False),
        ]:
            data = httpd.opening_page(template, query, default)
            self.assertEqual(b'lang="en"' in data, english)
            self.assertEqual(b"Opening your local workspace" in data, english)
            self.assertEqual(b'data-start="en"' in data, default)
            self.assertEqual(data.count(b"__SOLO_TOKEN__"), 1)
        for args in (("demo", "--lang", "en"), ("--lang=en", "serve")):
            report = subprocess.run(
                [sys.executable, "-B", "-m", "soloradar.launch", *args, "--help"],
                capture_output=True,
                check=True,
            )
            self.assertNotRegex(report.stdout.decode(), HAN)

    def test_source_status_is_display_only(self):
        issue = "存在缺失字段，或当前页未覆盖完整时间窗"
        row = dict(
            status="部分",
            source="我的渠道",
            message=issue,
            sourceKey="custom",
            planKey="recent",
            strategy="最新委托",
        )
        for result in (
            loc.view("/api/source-test", row),
            loc.view("/api/pull", [row])[0],
            loc.command_view("pull", [row])[0],
        ):
            self.assertEqual((result["status"], result["source"]), ("部分", "我的渠道"))
            self.assertNotRegex(result["message"] + result["strategy"], HAN)
            self.assertEqual(row["message"], issue)
        self.assertIn(
            "403",
            loc.receipt(dict(message="HTTP 403，请核对授权、访问限制或地址，已停止"))["message"],
        )

    def test_command_line(self):
        cmd = [sys.executable, "-B", "-m", "soloradar", "--home", str(self.root)]

        def run(*args, text=BRIEF):
            return subprocess.run(
                [*cmd, *args], input=text.encode(), capture_output=True, check=True
            ).stdout.decode("utf-8-sig")

        self.assertNotRegex(run("--lang=en", "--help"), HAN)
        a = json.loads(run("analyze", "--preview", "--lang", "en"))
        self.assertEqual(a["budget"]["kindLabel"], "Fixed")
        self.assertTrue(a["draft"].startswith("Hi!"))
        self.assertEqual(json.loads(run("list", "--lang", "en")), [])
        record = json.loads(run("--lang", "en", "add"))
        self.assertTrue(record["created_new"])
        self.assertFalse(json.loads(run("add"))["created_new"])
        self.assertEqual(json.loads(run("list", "--lang=en"))[0]["id"], record["id"])
        self.assertEqual(
            json.loads(run("show", record["id"], "--lang", "en"))["text"], record["text"]
        )
        self.assertIn("Demo brief", run("template", "json", "--lang", "en"))
        self.assertNotRegex(run("settlements", "--lang", "en"), HAN)
        self.assertEqual(json.loads(run("ai-status", "--lang", "en"))["provider"], "offline")
        self.assertEqual(json.loads(run("assist", "buyer", "--lang=en"))["mode"], "local")
