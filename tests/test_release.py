"""Release boundaries with synthetic artifacts only."""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from soloradar import __version__
from tools import pack, pages, release_checks, showcase, verify


class Release(unittest.TestCase):
    def test_cli_version_without_opening_home(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / "never created"
            result = subprocess.check_output(
                [sys.executable, "-B", "-m", "soloradar", "--home", str(home), "--version"],
                cwd=pack.ROOT,
            )
            self.assertEqual(result.decode().strip(), "SoloRadar " + __version__)
            self.assertFalse(home.exists())

    def test_quick_start_languages(self):
        files = pack.collect()
        for suffix in ("cmd", "command", "sh"):
            for name in ("demo", "start"):
                self.assertNotIn(b"--lang en", files[f"{name}.{suffix}"])
                self.assertIn(b"--lang en", files[f"{name}-en.{suffix}"])
        for doc, option in (("README.md", ""), ("README.en.md", " --lang en")):
            commands = re.findall(r"```sh\n([^\n]+)\n```", files[doc].decode())
            self.assertEqual(
                commands[:2],
                [f"python3 -m soloradar {mode}{option} --open" for mode in ("demo", "serve")],
            )

    def test_deny_unreviewed_paths(self):
        for path in (
            "../private.md",
            "/tmp/file.json",
            "data/x.json",
            "a/../README.md",
            "work/x.png",
            "x/.env.test",
            "backups/file.css",
            "test\\test.css",
            "NUL.md",
            "foo/secret.db",
            "keys.pem",
            "log.har",
            "private/notes.md",
            "customers.csv",
            "zip.zip",
            "outputs/code.py",
            "docs/unapproved.mp4",
            "example/.git/HEAD",
        ):
            with self.subTest(path=path), self.assertRaises(ValueError):
                release_checks.validate_name(path)

    def test_credential_guard_does_not_echo(self):
        for content in [
            b"sk-" + b"x" * 32,
            b"github_pat_" + b"x" * 75,
            b"Authorization: Bearer " + b"y" * 20,
            b"-----BEGIN " + b"OPENSSH PRIVATE KEY-----",
            b"8888." + b"p" * 43,
            b"user=ok\npassword=" + b"x" * 25,
            b"/Users" + b"/localuser/home",
            b"SQLite format 3\x00",
            b"https://someone" + b":password@sample.invalid",
        ]:
            with self.assertRaises(ValueError) as err:
                release_checks.scan(content)
            self.assertNotIn(content.decode(), str(err.exception))

    def test_images_links_versions(self):
        png = (pack.ROOT / "extension/16.png").read_bytes()
        release_checks.check_png(png)
        for x in (png + b"extra", png[:-1], png[:50] + b"bad" + png[50:]):
            with self.assertRaises(ValueError):
                release_checks.check_png(x)
        for files in (
            {"a.md": b"[link](absent.md)"},
            {"a.html": b'<img src="https://example.org/spy.png">'},
            {"a.html": b'<script src="missing.js"></script>'},
        ):
            with self.assertRaises(ValueError):
                release_checks.check_links(files)
        source = pack.collect()
        self.assertEqual(release_checks.versions(source), __version__)
        source["extension/manifest.json"] = b'{"version":"0.0.0"}'
        with self.assertRaises(ValueError):
            release_checks.versions(source)

    def test_archives_and_rejections(self):
        files = pack.collect()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            pack.build(files, root)
            verify.verify_archives(files, root)
            (root / "SHA256SUMS").write_bytes(b"modified")
            with self.assertRaisesRegex(ValueError, "SHA256"):
                verify.verify_archives(files, root)
            if os.name == "posix":
                for name in ("solo-radar-extension.zip", "SHA256SUMS"):
                    (root / name).unlink()
                    (root / name).symlink_to(root / "keep")
                    with self.assertRaises(ValueError):
                        pack.build(files, root)
                    self.assertFalse((root / "keep").exists())
                    (root / name).unlink()

    def test_public_pages_have_only_static_assets_and_published_downloads(self):
        files = pack.collect()
        tree = pages.content(files)
        self.assertEqual(
            set(tree),
            {
                "LICENSE",
                "docs/index.html",
                "docs/en.html",
                "docs/pocket.html",
                "docs/pocket-en.html",
                "docs/favicon-32.png",
                "docs/apple-touch-icon.png",
                "docs/intro/intro.js",
                "docs/intro/intro.css",
                "docs/intro/hamsind.png",
                "docs/intro/logo.svg",
                "docs/intro/tour.mp4",
                "docs/intro/tour-en.mp4",
                "docs/intro/share-en.png",
                "docs/intro/share-zh.png",
                *(
                    f"docs/intro/{step}{lang}.png"
                    for step in ("decision", "change", "phone", "reply", "quote", "review")
                    for lang in ("", "-en")
                ),
            },
        )
        for name in ("index.html", "en.html", "pocket.html", "pocket-en.html"):
            html = tree["docs/" + name].decode()
            en = name in ("en.html", "pocket-en.html")
            self.assertIn('lang="en"' if en else 'lang="zh-CN"', html)
            self.assertIn("connect-src 'none'", html)
            self.assertIn("share-en.png" if en else "share-zh.png", html)
            self.assertEqual(html.count('rel="canonical"'), 1)
            self.assertEqual(html.count('rel="alternate"'), 3)
            self.assertNotRegex(html, r'<(?:script|img|video|iframe)[^>]+src="https?:')
            if not name.startswith("pocket"):
                for digest in pages.DOWNLOADS.values():
                    self.assertIn(digest, html)
                pocket = "pocket-en.html" if en else "pocket.html"
                for entry in ("blank", "once"):
                    self.assertIn(f'href="{pocket}#{entry}"', html)
                self.assertIn("intro/intro.css?v=", html)
                self.assertIn("intro/intro.js?v=", html)
                self.assertIn("¥206.32", html)
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "public"
            pages.write(tree, dest)
            with self.assertRaises(FileExistsError):
                pages.write(tree, dest)
            self.assertEqual(len([p for p in dest.rglob("*") if p.is_file()]), len(tree))

    def test_public_author_links(self):
        files = pack.collect()
        tree = pages.content(files)
        author = "https://github.com/HamsinD"
        social = "https://www.xiaohongshu.com/user/profile/63b4345700000000260077cf"
        self.assertEqual(tree["docs/intro/hamsind.png"], files["docs/intro/hamsind.png"])
        for key, lang in (("README.md", "index"), ("README.en.md", "en")):
            readme = files[key].decode()
            page = tree[f"docs/{lang}.html"].decode()
            self.assertIn(f"]({author})", readme)
            self.assertIn(f"]({social})", readme)
            self.assertIn("点点罗罗的AI创想", readme)
            self.assertIn('src="intro/hamsind.png"', page)
            for link in (author, social):
                self.assertIn(f'href="{link}"', page)
            self.assertEqual(page.count("xiaohongshu.com"), 1)
            self.assertNotIn("xhslink.com", page + readme)
            self.assertNotIn("xsec_token", page + readme)
        for key in ("docs/pocket.html", "docs/pocket-en.html"):
            self.assertNotIn(b"xiaohongshu.com", tree[key])

    def test_bundled_site(self):
        files = pack.collect()
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp).resolve()
            (folder / "unrelated.md").write_bytes(b"not shipped")
            lines = showcase.build(files, folder)
            entries = showcase.content(files, folder)
            self.assertEqual(len(lines), 3)
            self.assertNotIn("unrelated.md", entries)
            self.assertNotIn(showcase.MARKER, entries["index.html"])
            for name in ("index.html", "pocket.html"):
                self.assertIn(b'<html lang="zh-CN">', entries[name])
                self.assertNotIn(b'data-start="en"', entries[name])
            self.assertEqual(
                json.loads(files["extension/manifest.json"])["default_locale"], "zh_CN"
            )
            self.assertIn(b'data-start="en"', entries["en.html"])
            en = entries["en.html"].decode("utf8")
            self.assertIn("demo --lang en --open</code", en)
            self.assertIn('src="intro/decision-en.png"', en)
            for step in ("decision", "reply", "change", "quote", "review"):
                self.assertIn(f'href="intro/{step}-en.png"', en)
                self.assertIn(f'href="intro/{step}.png"'.encode(), entries["index.html"])
            self.assertIn('href="pocket-en.html"', en)
            self.assertIn("Worth your time?</span", en)
            self.assertNotRegex(re.sub("<[^>]+>", "", en).replace("中文", ""), r"[\u3400-\u9fff]")
            self.assertIn(b'data-start="en"', entries["pocket-en.html"])
            self.assertIn(b"download/solo-radar-source.zip", entries["index.html"])
            self.assertEqual(entries["LICENSE"], files["LICENSE"])
            for line in lines[:2]:
                digest, name = line.split()
                self.assertIn(f"<samp>{digest}</samp>".encode(), entries["index.html"])
                self.assertIn(f"<code>{name}</code>".encode(), entries["index.html"])
            self.assertEqual(showcase.verify(entries, folder), lines[-1].split()[0])
            (folder / showcase.SUMS).write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "checksum"):
                showcase.verify(entries, folder)
            with self.assertRaisesRegex(ValueError, "location"):
                showcase.content({**files, "docs/index.html": b""}, folder)
            if os.name == "posix":
                (folder / showcase.SUMS).unlink()
                (folder / showcase.SUMS).symlink_to(folder / "keep")
                with self.assertRaises(ValueError):
                    showcase.build(files, folder)
                self.assertFalse((folder / "keep").exists())

    def test_english_assets_required(self):
        files = pack.collect()
        for path in (
            "docs/intro/quote-en.png",
            "docs/intro/tour-en.mp4",
            "start-en.sh",
            "demo-en.cmd",
        ):
            copy = files.copy()
            del copy[path]
            with self.assertRaisesRegex(ValueError, "missing"):
                release_checks.versions(copy)
        with self.assertRaisesRegex(ValueError, "localized screenshot"):
            release_checks.versions(
                {**files, "docs/intro/decision-en.png": files["docs/intro/decision.png"]}
            )

    def test_reviewed_movie(self):
        data = (pack.ROOT / release_checks.MOVIE).read_bytes()
        release_checks.check_movie(data)
        english = (pack.ROOT / release_checks.EN_MOVIE).read_bytes()
        release_checks.check_movie(english, release_checks.EN_MOVIE)
        with self.assertRaisesRegex(ValueError, "unreviewed video"):
            release_checks.check_movie(english, release_checks.MOVIE)
        with self.assertRaisesRegex(ValueError, "unreviewed video"):
            release_checks.check_movie(data, release_checks.EN_MOVIE, historical=True)
        with self.assertRaisesRegex(ValueError, "unreviewed video"):
            release_checks.check_movie(data + b"unapproved")

    def test_file_aliases_and_history(self):
        tree = b"100644 blob 0123\tREADME.md\0"
        for extra in (
            b"100644 blob 0123\treadme.md\0",
            b"100644 blob 0123\t.env/README.md\0",
            b"120000 blob 0123\tlinked.md\0",
            b"160000 commit 0123\tdir.md\0",
        ):
            with self.assertRaises(ValueError):
                list(release_checks.tree_entries(tree + extra))
        self.assertEqual(list(release_checks.tree_entries(tree)), [(b"0123", "README.md")])

    @unittest.skipUnless(shutil.which("git"), "Git not installed")
    def test_reachable_old_alias_not_just_latest_blob(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)

            def git(*argv):
                subprocess.run(
                    [
                        "git",
                        "-c",
                        "user.name=Demo",
                        "-c",
                        "user.email=demo@example.test",
                        "-c",
                        "commit.gpgsign=false",
                        "-c",
                        "core.hooksPath=disabled",
                        *argv,
                    ],
                    check=True,
                    cwd=root,
                    capture_output=True,
                )

            git("init", "-q")
            (root / "test.md").write_bytes(b"synthetic\n")
            git("add", "test.md")
            git("commit", "-qm", "first")
            files = {"test.md": b"synthetic\n"}
            self.assertEqual(release_checks.history(root, files), 2)
            with self.assertRaisesRegex(ValueError, "committed tree"):
                release_checks.history(root, {"test.md": b"changed"})
            git("mv", "test.md", "customer.db")
            git("commit", "-qm", "rename only")
            git("mv", "customer.db", "test.md")
            git("commit", "-qm", "restore")
            with self.assertRaisesRegex(ValueError, "non-distributable"):
                release_checks.history(root, files)

    def test_unreviewed_archive_metadata_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            dst = Path(tmp) / "example.zip"
            source = {"README.md": b"demo"}
            pack.make(source, dst, "")
            data = dst.read_bytes()
            pack.check_archive(dst, source, "")
            for changed in (data + b"private", b"private" + data):
                dst.write_bytes(changed)
                with self.assertRaises(ValueError):
                    pack.check_archive(dst, source, "")
            dst.write_bytes(data)
            with zipfile.ZipFile(dst, "a") as archive:
                archive.comment = b"unreviewed"
            with self.assertRaisesRegex(ValueError, "comment"):
                pack.check_archive(dst, source, "")

    def test_windows_files_and_notice(self):
        files = pack.collect()
        for name in ("demo.cmd", "start.cmd", "demo-en.cmd", "start-en.cmd", "tools/launch.cmd"):
            text = files[name].decode("ascii")
            self.assertIn("\r\n", text)
            self.assertNotIn("\n", text.replace("\r\n", ""))
            self.assertIn("%~dp0", text)
        with self.assertRaisesRegex(ValueError, "license"):
            release_checks.versions({**files, "LICENSE": files["LICENSE"] + b"changed"})

    def test_unsafe_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            (root / "tools").mkdir()
            manifest = root / "tools/release-files.txt"
            for text in ["README.md\nreadme.md", "../outside.py", "a.css\na.css"]:
                manifest.write_text(text, encoding="utf8")
                with self.assertRaises(ValueError):
                    pack.collect(root)
            if os.name == "posix":
                manifest.write_text("test.py\n", encoding="utf8")
                (root / "test.py").symlink_to(pack.ROOT / "tools/pack.py")
                with self.assertRaises(ValueError):
                    pack.collect(root)
