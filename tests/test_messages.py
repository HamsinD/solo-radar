"""Offline English copy checks. User data is never a translation catalog."""

import json
import re
import unittest

from soloradar import httpd, model
from soloradar.localization import WORDS

WEB = model.ROOT / "web"
HAN = re.compile(r"[\u3400-\u9fff]")
LITERAL = re.compile(r'\btr\(\s*("(?:[^"\\]|\\.)*")')
SLOT = re.compile(r"\{\d+\}")


def unique(pairs):
    table = dict(pairs)
    if len(table) != len(pairs):
        raise ValueError("Duplicate translation key")
    return table


class Messages(unittest.TestCase):
    def test_interface_catalogs(self):
        strings = {}
        imports = (WEB / "language.js").read_text("utf8")
        for module in sorted(WEB.glob("en-*.js")):
            self.assertIn("/" + module.name, httpd.FILES)
            self.assertIn("./" + module.name, imports)
            payload = module.read_text("utf8").split("export default ", 1)[1]
            table = json.loads(payload.strip().removesuffix(";"), object_pairs_hook=unique)
            self.assertFalse(strings.keys() & table.keys(), module.name)
            strings.update(table)
        for key, phrase in strings.items():
            with self.subTest(key=key):
                self.assertNotRegex(phrase, HAN)
                self.assertNotRegex(phrase, r"<[a-zA-Z!/]")
                self.assertEqual(sorted(SLOT.findall(key)), sorted(SLOT.findall(phrase)))
        for module in WEB.glob("*.js"):
            if not module.name.startswith("en-"):
                for literal in LITERAL.findall(module.read_text("utf8")):
                    key = json.loads(literal).strip()
                    if HAN.search(key):
                        self.assertIn(key, strings, f"Missing translation in {module.name}")

    def test_server_and_extension_catalogs(self):
        server = json.loads((model.ROOT / "en.json").read_text("utf8"), object_pairs_hook=unique)
        self.assertEqual(WORDS, server)
        for service in model.CAT.values():
            for key in ("name", "tools", "accept", "question"):
                self.assertIn(service[key], server)
        folder = model.ROOT.parent / "extension"
        manifest = (folder / "manifest.json").read_text("utf8")
        keys = set(re.findall(r"__MSG_([a-zA-Z0-9_]+)__", manifest))
        for lang in ("en", "zh_CN"):
            text = (folder / "_locales" / lang / "messages.json").read_text("utf8")
            strings = json.loads(text, object_pairs_hook=unique)
            self.assertTrue(keys and keys <= strings.keys())
            for key in keys:
                self.assertTrue(strings[key]["message"].strip())
                if lang == "en":
                    self.assertNotRegex(strings[key]["message"], HAN)

    def test_english_suites_distinct(self):
        folder = model.ROOT.parent / "tests"
        examples = []
        for name in ("english", "english-edges"):
            rows = [
                json.loads(line)
                for line in (folder / (name + ".jsonl")).read_text("utf8").splitlines()
            ]
            examples.extend(" ".join(row["text"].lower().split()) for row in rows)
        self.assertEqual(len(examples), len(set(examples)))
