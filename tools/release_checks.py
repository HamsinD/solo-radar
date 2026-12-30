"""Offline release hygiene. Findings include a rule and location, never a matching value."""

import hashlib
import json
import re
import struct
import subprocess
import zlib
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

LICENSE_DIGEST = "182dc496a340308091525a49eba53a1832526b24a7c043124d35d5496f03e76a"

# Only the two reviewed silent, synthetic demo videos can ship.
MOVIE = "docs/intro/tour.mp4"
EN_MOVIE = "docs/intro/tour-en.mp4"
MOVIES = {
    MOVIE: "19a48a21238c109c2d30d63fc3f0a695ccd249c665cc71b0f619d0658c2802fd",
    EN_MOVIE: "1fd66cf3ae2c5892e8ad8a29e95434ef959476fe62c2e38298ab310186c7f461",
}
# Reviewed predecessors are valid only at their language-specific paths in
# Git history. The current checkout and all new bundles must use MOVIES.
HISTORICAL_MOVIES = {
    MOVIE: {
        "a1500627630fce78a58cdd8d36507114dd67914e9a3d9fc5fadb80fe99eedfc8",
        "0e63894c586e75c2493580867ed7dbfddd61e372819d002d10934407f1b27d32",
    },
    EN_MOVIE: {"932a319a68a6f08c368735982b23c215f3d520b6eded5a0039bf7eb1a90b7893"},
}


def check_movie(data, name=MOVIE, *, historical=False):
    digest = hashlib.sha256(data).hexdigest()
    if historical and digest in HISTORICAL_MOVIES.get(name, ()):
        return
    if digest != MOVIES.get(name):
        raise ValueError("unreviewed video")


PRIVATE = {
    ".local",
    ".git",
    "dist",
    "node_modules",
    "work",
    "data",
    "outputs",
    "__pycache__",
    ".ssh",
    ".aws",
    ".config",
    ".venv",
    "secrets",
    "backups",
    "private",
    ".secrets",
    "exports",
    "playwright-report",
    ".cache",
    ".idea",
    ".vscode",
    ".codex",
    "coverage",
    "test-results",
}
SUFFIXES = {
    ".cmd",
    ".command",
    ".sh",
    ".md",
    ".html",
    ".svg",
    ".png",
    ".cjs",
    ".css",
    ".js",
    ".py",
    ".json",
    ".jsonl",
    ".toml",
    ".yml",
    ".yaml",
    ".txt",
    ".csv",
    ".example",
    ".vtt",
}
SPECIAL = {"LICENSE", ".gitattributes", ".gitignore"}
RULES = {
    "absolute local path": rb"(?:/(?:Users|home)/[a-zA-Z0-9._\x80-\xff-]+/|/private/t(?:mp)/|[a-zA-Z]:\\Users\\)",
    "private key": rb"-----BEGIN (?:[A-Z0-9 ]{1,20} )?PRIVATE KEY-----",
    "credential": rb"(?:gh[pousr]_[A-Za-z0-9]{32,}|github_pat_[\w]{60,}|sk-[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{20,}|AIza[\w-]{35})",
    "pairing code": rb"\b\d{4,5}\.[\w-]{43}\b",
    "authorization header": rb"(?i)authorization[\"'\s:]+(?:basic|bearer) +[\w+./=-]{16,}",
    "embedded credentials": rb"(?i)https?://[a-z0-9._%+-]+:[^\s\"/<>{}]+@",
    "sensitive assignment": rb"""(?i)\b(?:api[_-]?key|secret|password|access[_-]?token|refresh[_-]?token|sessionid|cookie)["']?\s*[:=]\s*["']?[\w.+/=-]{20,}""",
}


def validate_name(name):
    path = PurePosixPath(name)
    parts = {x.casefold() for x in path.parts}
    if (
        not name
        or not path.parts
        or path.is_absolute()
        or path.as_posix() != name
        or ".." in parts
        or PRIVATE & parts
        or any(x.startswith(".env") for x in parts)
        or not re.fullmatch(r"[A-Za-z0-9_.\-/]+", name)
        or any(
            x.endswith(".") or re.fullmatch(r"(?:aux|con|nul|prn|com\d|lpt\d)(?:\..*)?", x)
            for x in parts
        )
        or (path.suffix not in SUFFIXES and name not in SPECIAL and name not in MOVIES)
        or (path.suffix == ".txt" and name != "tools/release-files.txt")
        or (path.suffix == ".csv" and not name.startswith("examples/"))
        or re.search(
            r"(?i)(?:\.sqlite\d*|\.db|\.log|\.pem|\.pfx|\.key|\.bak|\.har|credentials?|id_rsa|id_ed25519)(?:$|[./])",
            name,
        )
    ):
        raise ValueError("non-distributable path in release list")


def check_png(data):
    # Only unannotated screenshots and icons. Ancillary text and EXIF can leak paths.
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("expected PNG")
    pos = 8
    chunks = []
    while pos + 12 <= len(data):
        n = int.from_bytes(data[pos : pos + 4], "big")
        body = data[pos + 4 : pos + 8 + n]
        end = pos + 12 + n
        if end > len(data) or zlib.crc32(body) != struct.unpack(">I", data[end - 4 : end])[0]:
            raise ValueError("invalid PNG checksum")
        chunks.append(body[:4])
        pos = end
    if pos != len(data) or not re.fullmatch(b"IHDR(?:IDAT)+IEND", b"".join(chunks)):
        raise ValueError("PNG contains unexpected data or metadata")


def scan(data, name=""):
    # Two literal, synthetic URL rejection fixtures also occur in old commits.
    fixtures = {
        "tests/test_options.py": b"https://u:p" + b"@domain.test/x",
        "tests/test_pricing.py": b"http://user:test" + b"@host/",
    }
    if name in fixtures:
        data = data.replace(fixtures[name], b"")
    if data.startswith(b"SQLite format 3") or b"\0" in data:
        raise ValueError("unexpected binary or private database")
    for label, rule in RULES.items():
        m = re.search(rule, data)
        if m:
            line = data.count(b"\n", 0, m.start()) + 1
            raise ValueError(f"{label} on line {line}")


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.targets = []

    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if k in ("href", "src", "poster") and v:
                if tag != "a" and urlsplit(v).scheme and not v.startswith("data:image/"):
                    raise ValueError("external embedded resource")
                self.targets.append(v)


def check_links(files):
    for name, data in files.items():
        if name.endswith(".md"):
            links = re.findall(r"\]\(([^)]+)\)", data.decode())
        elif name.endswith(".html"):
            h = Links()
            h.feed(data.decode())
            links = h.targets
        else:
            continue
        for link in links:
            if link.startswith(("https://", "http://", "#", "data:image/")):
                continue
            u = urlsplit(link)
            if u.netloc or u.scheme:
                raise ValueError(f"unexpected link scheme in {name}")
            path = unquote(u.path)
            if name == "soloradar/web/index.html":
                path = path.lstrip("/")
            parts = list(PurePosixPath(name).parent.parts)
            for part in PurePosixPath(path).parts:
                if part == ".." and parts:
                    parts.pop()
                else:
                    parts.append(part)
            if "/".join(parts) not in files and not any(
                k.startswith("/".join(parts) + "/") for k in files
            ):
                raise ValueError(f"missing packaged link in {name}: {path}")


def versions(files):
    version = re.search(rb'__version__ = "(\d+\.\d+\.\d+)"', files["soloradar/__init__.py"])
    if version is None:
        raise ValueError("missing version")
    v = version[1]
    for page in ("decision", "change", "phone", "quote", "reply", "review"):
        images = [files.get(f"docs/intro/{page}{suffix}.png") for suffix in ("", "-en")]
        if not all(images) or images[0] == images[1]:
            raise ValueError(f"missing localized screenshot: {page}")
    if not MOVIES.keys() <= files.keys():
        raise ValueError("missing bilingual tour")
    for name in ("demo", "start"):
        for suffix in ("command", "cmd", "sh"):
            if b"--lang en" not in files.get(f"{name}-en.{suffix}", b""):
                raise ValueError(f"missing English launcher: {name}.{suffix}")
    if (
        json.loads(files["extension/manifest.json"])["version"] != v.decode()
        or b'!== "' + v + b'"' not in files["soloradar/web/app.js"]
        or any(v not in files[k].splitlines()[0] for k in ("README.md", "README.en.md"))
        or not re.search(rb"v" + re.escape(v) + rb"(?![.0-9])", files["docs/index.html"])
        or files["docs/intro/logo.svg"] != files["soloradar/web/logo.svg"]
        or hashlib.sha256(files["LICENSE"]).hexdigest() != LICENSE_DIGEST
    ):
        raise ValueError("version or license mismatch")
    return v.decode()


def tree_entries(raw):
    """Each tree path matters. One blob can be moved to an unsafe path without changing its ID."""
    used = set()
    for line in raw.split(b"\0")[:-1]:
        meta, name = line.split(b"\t", 1)
        mode, kind, key = meta.split()
        path = name.decode()
        validate_name(path)
        canonical = path.casefold()
        if canonical in used or mode not in (b"100644", b"100755") or kind != b"blob":
            raise ValueError("linked, conflicting or unsupported historical entry")
        used.add(canonical)
        yield key, path


def history(root: Path, files):
    def git(*args):
        return subprocess.check_output(["git", "--no-replace-objects", *args], cwd=root)

    if git("rev-parse", "--is-shallow-repository").strip() != b"false":
        raise ValueError("full history required")
    tracked = set(git("ls-files", "-z").decode().split("\0")[:-1])
    if tracked != set(files):
        raise ValueError(f"tracked/manifest mismatch ({len(tracked ^ set(files))} paths)")
    if git("status", "--porcelain", "--untracked-files=all"):
        raise ValueError("commit reviewed files before checking release history")
    head = git("rev-parse", "HEAD^{tree}").strip()
    expected = {}
    for tree in set(git("log", "--format=%T", "--all").splitlines()) | {head}:
        for key, path in tree_entries(git("ls-tree", "-r", "-z", tree.decode())):
            if tree == head:
                expected.setdefault(key, []).append(path)
    objects = git("rev-list", "--objects", "--all").splitlines()
    n = 0
    with subprocess.Popen(
        ["git", "--no-replace-objects", "cat-file", "--batch"],
        cwd=root,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
    ) as reader:
        try:
            for row in objects:
                key, _, name = row.partition(b" ")
                reader.stdin.write(key + b"\n")
                reader.stdin.flush()
                _, kind, length = reader.stdout.readline().split()
                if int(length) > 4000000:
                    raise ValueError(f"review oversized object {key[:10].decode()}")
                body = reader.stdout.read(int(length))
                if reader.stdout.read(1) != b"\n":
                    raise ValueError("incomplete git object")
                if kind == b"tree":
                    continue
                n += 1
                try:
                    if kind == b"blob":
                        validate_name(name.decode())
                        for path in expected.pop(key, ()):
                            data = (
                                body.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
                                if path.endswith(".cmd")
                                else body
                            )
                            if files.get(path) != data:
                                raise ValueError("release bytes disagree with committed tree")
                    if name.endswith(b".png"):
                        check_png(body)
                    elif name.decode() in MOVIES:
                        check_movie(body, name.decode(), historical=True)
                    else:
                        scan(body, name.decode())
                except ValueError as err:
                    raise ValueError(f"{key[:10].decode()} {err}") from None
        finally:
            reader.stdin.close()
    if reader.returncode or expected:
        raise ValueError("git object check incomplete")
    return n
