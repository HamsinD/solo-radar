"""Developer extension point. Keep fixtures synthetic and transports isolated."""

import json
import unittest
from dataclasses import replace
from datetime import datetime
from unittest.mock import patch

from examples.source_plugin import SAMPLE, SOURCE
from soloradar import plugins
from soloradar.plugins.contract import check_sample, validate_registry
from soloradar.plugins.sources import SOURCES


class Contract(unittest.TestCase):
    def test_registry(self):
        with patch("socket.getaddrinfo") as resolve, patch("soloradar.network.request") as send:
            self.assertEqual(validate_registry(SOURCES), plugins.REGISTRY)
            longest = replace(SOURCE, name="渠" * 45)
            self.assertEqual(validate_registry([longest]), {"example": longest})
            self.assertEqual(validate_registry([SOURCE]), {"example": SOURCE})
            self.assertEqual(check_sample(SOURCE, SAMPLE), dict(key="example", read=1, api=1))
            resolve.assert_not_called()
            send.assert_not_called()

    def test_fail_closed(self):
        for attrs in (
            dict(api_version=2),
            dict(api_version=True),
            dict(read=None),
            dict(name=""),
            dict(name="渠" * 46),
            dict(key="../x"),
            dict(key="channel_demo"),
            dict(name="巧妙\n换行"),
            dict(note=""),
            dict(host="127.0.0.1"),
            dict(host="demo.test:8443"),
            dict(pattern=".*"),
            dict(pattern=r"https://example\.org/jobs|.*"),
            dict(pattern="https://example.org/.*"),
            dict(pattern=r"https://example\.org/("),
        ):
            with self.subTest(attrs=attrs), self.assertRaises(ValueError):
                validate_registry([replace(SOURCE, **attrs)])
        for twin in (replace(SOURCE, key="other"), replace(SOURCE, name="另一渠道")):
            with self.assertRaises(ValueError):
                validate_registry([SOURCE, twin])

    def test_invalid_output(self):
        row = next(SOURCE.read(lambda _: SAMPLE))

        def sample(*rows):
            return replace(SOURCE, read=lambda fetch: rows if fetch("/jobs") else ())

        for bad in (
            dict(title=""),
            dict(published="2026-01-01"),
            dict(url="http://source.example.test/jobs/7"),
            dict(url=row["url"] + "?token=fake"),
            dict(url="https://other.test/jobs/7"),
            dict(secret="fake"),
            dict(region=1),
            dict(language=[]),
            dict(text=[]),
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                check_sample(sample(dict(row, **bad)), SAMPLE)
        with self.assertRaises(ValueError):
            check_sample(sample(row, dict(row, url=row["url"] + "?campaign=one")), SAMPLE)
        with self.assertRaises(ValueError):
            check_sample(
                sample(*[dict(row, url=row["url"] + str(k)) for k in range(201)]), SAMPLE
            )

    def test_transport_rules(self):
        for reader in (
            lambda fetch: SOURCE.read(lambda _: SAMPLE),
            lambda fetch: list(SOURCE.read(fetch)) * 0,
            lambda fetch: list(SOURCE.read(fetch)) + list(SOURCE.read(fetch)),
            lambda fetch: SOURCE.read(lambda _: fetch("//other.test/jobs")),
            lambda fetch: SOURCE.read(lambda _: fetch("/jobs?token=fake")),
        ):
            with self.assertRaises(ValueError):
                check_sample(replace(SOURCE, read=reader), SAMPLE)

    def test_no_live_retry(self):
        with patch("soloradar.network.request", side_effect=TimeoutError()) as get:
            fetch = plugins.transport("source.example.test")
            with self.assertRaises(TimeoutError):
                fetch("/jobs")
            with self.assertRaises(ValueError):
                fetch("/other")
            self.assertEqual(get.call_count, 1)

    def test_runtime_boundaries(self):
        cutoff = datetime.fromisoformat("2026-01-01T10:00:00+08:00")
        ok = json.loads(SAMPLE)
        for body, status, count in (
            (ok, "部分", 1),
            (dict(jobs=[]), "当前页为空", 0),
            (dict(jobs=[{"title": "缺少时间和原帖"}]), "未覆盖", 0),
            (dict(ok, login_required=True), "未覆盖", 0),
            (dict(ok, captcha=True), "未覆盖", 0),
            (dict(ok, code=429), "未覆盖", 0),
            ({"unknown": []}, "未覆盖", 0),
        ):
            with self.subTest(status=status):
                info, batch = plugins.collect(
                    SOURCE, cutoff, lambda _, data=body: json.dumps(data)
                )
                self.assertEqual((info["status"], len(batch)), (status, count))

    def test_runtime_metadata_is_bounded_and_checked_before_storage(self):
        cutoff = datetime.fromisoformat("2026-01-01T10:00:00+08:00")
        row = next(SOURCE.read(lambda _: SAMPLE))
        for fields in [
            {"region": {"name": "unexpected"}},
            {"language": "synthetic@example.test"},
            {"region": "区" * 121},
            {"text": []},
        ]:
            with self.subTest(fields=fields):
                source = replace(SOURCE, read=lambda f, data=fields: [dict(row, **data)])
                info, batch = plugins.collect(source, cutoff, lambda _: SAMPLE)
                self.assertEqual((info["status"], info["invalid"], len(batch)), ("未覆盖", 1, 0))
