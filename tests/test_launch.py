"""Isolated desktop entry tests. No default browser, real home or public source."""

import contextlib
import http.client
import io
import json
import os
import re
import signal
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from soloradar import __version__, launch, store

ROOT = Path(__file__).resolve().parents[1]


@contextlib.contextmanager
def impostor():
    requests = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            requests.append((self.path, str(self.headers)))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(
                json.dumps(
                    dict(
                        app="SoloRadar",
                        demo=False,
                        mode="serve",
                        version=__version__,
                        proof="0" * 64,
                    )
                ).encode()
            )

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as srv:
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()
        try:
            yield srv.server_port, requests
        finally:
            srv.shutdown()
            thread.join(timeout=3)


class Desktop(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="solo launch ")
        self.addCleanup(tmp.cleanup)
        self.work = Path(tmp.name)
        self.home = self.work / "personal data"
        self.env = {
            k: os.environ[k]
            for k in ("SYSTEMROOT", "WINDIR", "PATHEXT", "COMSPEC", "LANG")
            if k in os.environ
        }
        self.env.update(PATH=str(Path(sys.executable).parent) + os.pathsep + os.environ["PATH"])
        self.env.update(
            dict.fromkeys(["HOME", "USERPROFILE", "TMP", "TEMP", "TMPDIR"], str(self.work))
        )

    def command(self, mode, port, script=None, home=None):
        if not script:
            argv = [sys.executable, "-X", "utf8", "-B", "-m", "soloradar.launch", mode]
        elif os.name == "nt":
            argv = ["cmd.exe", "/d", "/c", "call", str(ROOT / script)]
        else:
            argv = ["/bin/sh", str(ROOT / script)]
        return dict(
            args=[*argv, "--home", str(home or self.home), "--no-open", "--port", str(port)],
            cwd=self.work if script else ROOT,
            env=self.env,
        )

    def start(self, mode, port, script=None, home=None):
        log = self.work / ("process-" + str(time.monotonic_ns()) + ".log")
        with log.open("wb") as out:
            proc = subprocess.Popen(
                **self.command(mode, port, script, home), stdout=out, stderr=subprocess.STDOUT
            )

        def stop():
            if proc.poll() is not None:
                return
            if os.name == "nt":
                proc.terminate()
            else:
                proc.send_signal(signal.SIGINT)
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=3)
                self.fail("launcher did not stop")

        self.addCleanup(stop)
        limit = time.monotonic() + 8
        while proc.poll() is None and time.monotonic() < limit:
            output = log.read_text(encoding="utf8", errors="replace")
            match = re.search(r"http://127\.0\.0\.1:(\d+)", output)
            if match:
                return int(match[1]), stop
            time.sleep(0.03)
        self.fail(log.read_text(encoding="utf8", errors="replace"))

    def again(self, mode, port, actual, script=None, home=None):
        res = subprocess.run(
            **self.command(mode, port, script, home),
            capture_output=True,
            text=True,
            encoding="utf8",
            timeout=8,
            check=True,
        )
        english = script and "-en." in script
        self.assertIn("already running" if english else "已在运行", res.stdout)
        suffix = "/?lang=en" if english else ""
        self.assertIn(f"http://127.0.0.1:{actual}{suffix}\n", res.stdout)
        self.assertNotIn(str(self.home), res.stdout)

    def health(self, port):
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            conn.request("GET", "/health")
            res = conn.getresponse()
            self.assertEqual(res.status, 200)
            return json.loads(res.read())
        finally:
            conn.close()

    def test_first_start_repeat_and_cleanup(self):
        self.assertFalse(self.home.exists())
        port, stop = self.start("serve", 0)
        self.assertEqual(self.health(port), dict(app="SoloRadar", demo=False))
        self.assertTrue((self.home / "solo.sqlite3").is_file())
        with ThreadPoolExecutor(max_workers=3) as jobs:
            futures = [jobs.submit(self.again, "serve", 0, port) for _ in range(3)]
            for f in futures:
                f.result()
        other = self.work / "other data"
        different, _ = self.start("serve", 0, home=other)
        self.assertNotEqual(port, different)
        self.assertTrue((other / "solo.sqlite3").is_file())
        stop()
        fresh, _ = self.start("serve", 0)
        self.assertEqual(self.health(fresh)["demo"], False)

    def test_language_specific_demos_share_only_the_personal_store(self):
        suffix = ".cmd" if os.name == "nt" else ".sh"
        demo_en = "demo-en" + suffix
        zh, _ = self.start("demo", 0)
        en, _ = self.start("demo", 0, demo_en)
        self.assertNotEqual(en, zh)
        self.assertTrue(self.health(en)["demo"])
        self.again("demo", 0, en, demo_en)
        self.assertFalse(self.home.exists())
        personal, _ = self.start("serve", 0)
        self.again("serve", 0, personal, "start-en" + suffix)
        self.assertFalse(self.health(personal)["demo"])

    def test_english_personal_start_and_chinese_reopen(self):
        script = "start-en.cmd" if os.name == "nt" else "start-en.sh"
        port, _ = self.start("serve", 0, script)
        for path, tag in (("/", b'lang="en"'), ("/?lang=zh", b'lang="zh-CN"')):
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            try:
                conn.request("GET", path)
                response = conn.getresponse()
                self.assertEqual(response.status, 200)
                self.assertIn(tag, response.read())
            finally:
                conn.close()
        other = subprocess.run(
            **self.command("serve", 0), capture_output=True, check=True, timeout=8
        )
        self.assertIn(f"http://127.0.0.1:{port}/?lang=zh".encode(), other.stdout)
        self.again("serve", 0, port, script)
        self.assertFalse(self.health(port)["demo"])

    def test_busy_port_skips_foreign_site_and_keeps_demo_separate(self):
        with impostor() as (busy, requests):
            port, stop = self.start("demo", busy)
            self.assertNotEqual(port, busy)
            self.assertFalse(self.home.exists())
            self.assertEqual(self.health(port), dict(app="SoloRadar", demo=True))
            self.again("demo", busy, port)
            self.assertEqual(len(list(self.work.glob("solo-demo-*/demo.sqlite3"))), 1)
            actual, _ = self.start("serve", busy)
            self.assertNotIn(actual, (busy, port))
            self.again("serve", busy, actual)
            self.assertFalse(self.health(actual)["demo"])
            self.assertEqual(requests, [])
            self.assertTrue((self.home / "solo.sqlite3").is_file())
            self.assertFalse((self.home / "demo.sqlite3").exists())
            stop()
            if os.name != "nt":
                self.assertFalse(list(self.work.glob("solo-demo-*")))

    def test_public_health_or_wrong_proof_is_not_an_identity(self):
        with impostor() as (port, requests), patch("webbrowser.open") as browser:
            record = io.BytesIO(b"\0" + f"{port} ".encode() + b"ab" * 32 + b"\n")
            with self.assertRaisesRegex(ValueError, "身份核对"):
                launch.running(record, "serve")
            self.assertEqual(len(requests), 1)
            path, headers = requests[0]
            self.assertEqual(path, "/health")
            self.assertNotIn("ab" * 32, headers)
            self.assertNotIn(str(self.home), headers)
            browser.assert_not_called()

    def test_double_click_wrappers_from_another_directory(self):
        if os.name == "nt":
            # Keep the Python server under test control. cmd.exe can exit
            # without killing a nested child process on Windows.
            scripts = [("demo", None, "demo.cmd"), ("serve", None, "start.cmd")]
        else:
            scripts = [
                ("demo", "demo.command", "demo.sh"),
                ("serve", "start.sh", "start.command"),
            ]
        for mode, first, second in scripts:
            port, stop = self.start(mode, 0, first)
            self.again(mode, 0, port, second)
            self.assertEqual(self.health(port)["demo"], mode == "demo")
            stop()
        if os.name != "nt":
            self.assertTrue(
                all(p.stat().st_size <= 1 for p in self.work.glob("solo-radar-*.lock"))
            )

    @unittest.skipUnless(os.name == "posix", "requires POSIX symlinks")
    def test_private_marker_and_abandoned_lock(self):
        victim = self.work / "keep"
        victim.write_text("keep")
        link = self.work / "marker"
        link.symlink_to(victim)
        with self.assertRaises(ValueError), launch.instance(link):
            self.fail("link was accepted")
        self.assertEqual(victim.read_text(), "keep")
        stale = self.work / "abandoned.lock"
        stale.write_text("obsolete")
        stale.chmod(0o600)
        with launch.instance(stale) as (file, owner):
            self.assertTrue(owner)
            file.seek(1)
            self.assertEqual(file.read(), b"")
        self.assertEqual(stale.stat().st_size, 1)

    def test_desktop_defaults_are_mode_specific(self):
        for mode, port in (("demo", 8878), ("serve", 8877)):
            with (
                patch.object(sys, "argv", ["soloradar", mode]),
                patch.object(launch, "launch") as run,
            ):
                launch.main()
                run.assert_called_once_with(mode, launch.HOME, port, True, "zh")

    def test_invalid_port_starts_nothing(self):
        for port in (-1, 65536):
            bad = subprocess.run(**self.command("serve", port), capture_output=True, timeout=8)
            self.assertEqual(bad.returncode, 2)
        self.assertFalse(self.home.exists())

    def test_default_browser_or_manual_fallback(self):
        with (
            patch("webbrowser.open", return_value=False) as browser,
            patch("sys.stdout", new=io.StringIO()) as log,
        ):
            launch.announce("demo", "http://127.0.0.1:12345", True, True)
            browser.assert_called_once_with("http://127.0.0.1:12345")
            self.assertIn("手动打开", log.getvalue())

    def test_existing_non_workbench_is_unchanged(self):
        self.home.mkdir()
        file = self.home / "solo.sqlite3"
        with contextlib.closing(sqlite3.connect(file)) as db:
            db.execute("CREATE TABLE external_data (comment TEXT)")
            db.execute("INSERT INTO external_data VALUES ('unrelated synthetic content')")
            db.commit()
        before, mode = file.read_bytes(), file.stat().st_mode
        with self.assertRaisesRegex(ValueError, "表结构"):
            launch.launch("serve", self.home, 0, False)
        self.assertEqual((file.read_bytes(), file.stat().st_mode), (before, mode))

    @unittest.skipUnless(os.name == "posix", "requires POSIX links")
    def test_desktop_rejects_linked_database(self):
        self.home.mkdir()
        target = self.work / "unrelated"
        target.write_bytes(b"")
        for kind in ["symbolic", "hard"]:
            root = self.home / kind
            root.mkdir()
            file = root / "solo.sqlite3"
            if kind == "symbolic":
                file.symlink_to(target)
            else:
                file.hardlink_to(target)
            with self.assertRaisesRegex(ValueError, "独立"):
                launch.launch("serve", root, 0, False)
            self.assertEqual(target.read_bytes(), b"")

    def test_failed_upgrade_rolls_back_ddl(self):
        db = store.Store(self.home)
        ddl = "CREATE TABLE extra(id INTEGER); CREATE INDEX broken ON no_such_table(id);"
        with patch.object(store, "SCHEMA", ddl), self.assertRaises(sqlite3.OperationalError):
            store.Store(self.home)
        with db.session() as tx:
            self.assertFalse(
                tx.con.execute("SELECT 1 FROM sqlite_master WHERE name='extra'").fetchone()
            )
