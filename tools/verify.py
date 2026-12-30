"""Validate a trusted checkout or extracted SoloRadar source bundle, without public requests."""

import argparse
import json
import os
import platform
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

if __package__:
    from . import pack, showcase
else:
    import pack
    import showcase

ROOT = pack.ROOT


def call(*args, capture=False, env=None, cwd=ROOT):
    return subprocess.run(
        args, cwd=cwd, check=True, env=env, stdout=subprocess.PIPE if capture else None
    ).stdout


def verify_archives(files, folder):
    expected = []
    for name, (group, prefix) in pack.groups(files).items():
        path = folder / name
        expected.append(pack.check_archive(path, group, prefix) + "  " + name)
    if (folder / "SHA256SUMS").read_bytes() != ("\n".join(expected) + "\n").encode():
        raise ValueError("SHA256SUMS mismatch")
    return expected


def rebuild(files, expected=None):
    with tempfile.TemporaryDirectory(prefix="solo-verify-") as directory:
        base = Path(directory).resolve()
        sums = showcase.build(files, base)
        verify_archives(files, base)
        showcase.verify(showcase.content(files, base), base)
        if expected:
            expected = expected.resolve()
            verify_archives(files, expected)
            if (expected / showcase.ARCHIVE).exists() or (expected / showcase.SUMS).exists():
                showcase.verify(showcase.content(files, expected), expected)
                print("PASS supplied site and nested downloads", flush=True)
            print("PASS supplied source and extension archives", flush=True)
        unpack = base / "解压 test"
        with zipfile.ZipFile(base / "solo-radar-source.zip") as z:
            z.extractall(unpack)
        clean = pack.collect(unpack / "solo-radar")
        if clean != files or showcase.build(clean, base / "rebuilt") != sums:
            raise ValueError("clean rebuild mismatch")
        print("PASS clean rebuild and archive contents", len(clean), "source files", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repository", action="store_true", help="check all local refs and clean working tree"
    )
    parser.add_argument(
        "--browser",
        action="store_true",
        help="include installed Playwright, Chromium and axe-core",
    )
    parser.add_argument(
        "--archives", type=Path, help="also check prebuilt archives in this directory"
    )
    args = parser.parse_args()
    if not __debug__:
        parser.error("run without -O")
    files = pack.collect()
    version = pack.checks.versions(files)
    print(
        "SoloRadar",
        version,
        platform.system(),
        platform.machine(),
        platform.python_version(),
        flush=True,
    )
    if args.repository:
        count = pack.checks.history(ROOT, files)
        print("PASS history scan", count, "non-tree objects", flush=True)
    rebuild(files, args.archives)
    py = [sys.executable, "-B", "-X", "utf8"]
    if (
        call(*py, "-m", "soloradar", "--version", capture=True).decode().strip()
        != f"SoloRadar {version}"
    ):
        raise ValueError("CLI version mismatch")
    call(*py, "-m", "unittest", "discover", "-s", "tests")
    for keys in [[], ["holdout"], ["english"], ["english-edges"]]:
        report = json.loads(call(*py, "tools/evaluate.py", ".", *keys, capture=True))
        if report["errors"] or not report["size"] or report["version"] != version:
            raise ValueError("business evaluation failed")
        print(
            "PASS",
            keys[0] if keys else "regression",
            report["size"],
            "synthetic cases",
            flush=True,
        )
    if args.browser:
        env = dict(os.environ, PYTHON=sys.executable, SOLO_AXE="1")
        for args in ([], ["accessibility"]):
            call("node", "tests/browser.cjs", *args, env=env)
        call("node", "tests/site.cjs", env=env)
    print("PASS requested checks", flush=True)


if __name__ == "__main__":
    main()
