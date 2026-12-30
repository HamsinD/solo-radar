"""Exercise the public probe without any live provider, proxy or real profile."""

import io
import json
import unittest
from contextlib import redirect_stdout
from unicodedata import normalize
from unittest.mock import patch

from soloradar import network
from soloradar.model import now
from tests.test_assistant import answer, reply
from tools.check_live import SYNTHETIC, check, main


class Probe(unittest.TestCase):
    def test_default_offline(self):
        with patch.object(network, "request") as get:
            result = check()
            self.assertEqual(result["offline"], "local")
            self.assertEqual(result["channels"], [])
            self.assertIsNone(result["ollama"])
            get.assert_not_called()

    def test_one_public_page_counts_only(self):
        xml = (
            '<feed xmlns="http://www.w3.org/2005/Atom"><entry>'
            '<link href="https://www.v2ex.com/t/211"/><title>保密合成素材</title>'
            f"<published>{now().isoformat()}</published></entry></feed>"
        )
        with patch.object(network, "request", return_value=xml) as get:
            summary = check(["v2ex", "v2ex"])
            self.assertEqual(summary["channels"][0]["found"], 1)
            self.assertNotIn("保密", str(summary))
            self.assertNotIn("/t/211", str(summary))
            get.assert_called_once_with("https://www.v2ex.com/feed/outsourcing.xml", timeout=9)

    def test_restricted_site(self):
        with (
            patch.object(
                network, "request", side_effect=network.RemoteError("地址未通过公网校验")
            ) as get,
            redirect_stdout(io.StringIO()) as captured,
        ):
            self.assertEqual(main(["--channels", "eleduck"]), 1)
            self.assertEqual(json.loads(captured.getvalue())["channels"][0]["status"], "未覆盖")
            self.assertEqual(get.call_count, 1)

    def test_loopback_only(self):
        with patch.object(network, "request", side_effect=[reply(), reply(answer())]) as send:
            ping = check(model="tiny")["ollama"]
            self.assertEqual(ping["advice"], "model")
            self.assertEqual(send.call_count, 2)
            for call in send.call_args_list:
                self.assertTrue(call.kwargs["local"])
                self.assertFalse(call.kwargs["secret"])
                self.assertEqual(call.args[0], "http://127.0.0.1:11434/v1/chat/completions")
            self.assertEqual(
                json.loads(send.call_args.kwargs["body"]["messages"][-1]["content"]),
                {"委托节选": normalize("NFKC", SYNTHETIC)},
            )
            self.assertNotIn(SYNTHETIC, str(ping))

    def test_fallback(self):
        with patch.object(network, "request", side_effect=[reply(), reply("inconsistent")]):
            self.assertEqual(check(model="tiny")["ollama"]["advice"], "local")
        with patch.object(network, "request", side_effect=TimeoutError()) as send:
            self.assertEqual(check(model="tiny")["ollama"]["advice"], "skipped")
            self.assertEqual(send.call_count, 1)

    def test_no_cloud_or_custom_hosts(self):
        with patch.object(network, "request") as send:
            for args in (
                dict(channels=["third"]),
                dict(model="tiny-cloud"),
                dict(model="tiny", port=80),
            ):
                with self.assertRaises(ValueError):
                    check(**args)
            send.assert_not_called()
