"""Build two deterministic local archives using only the reviewed file list."""

import hashlib
import json
import os
import stat
import tempfile
import zipfile
from pathlib import Path

if __package__:
    from . import release_checks as checks
else:
    import release_checks as checks

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist"
ARCHIVE_TIME = (2026, 1, 1, 0, 0, 0)


def collect(root=ROOT):
    entries = {}
    root = Path(root).resolve()
    manifest = root / "tools/release-files.txt"
    if manifest.resolve() != manifest or not manifest.is_file():
        raise ValueError("missing or linked release list")
    paths = manifest.read_text(encoding="utf8").splitlines()
    if len(set(p.casefold() for p in paths)) != len(paths):
        raise ValueError("duplicate or case-conflicting file")
    for name in paths:
        checks.validate_name(name)
        path = root / name
        if (
            not path.is_file()
            or path.resolve() != path
            or path.stat().st_nlink != 1
            or path.stat().st_size > (3_000_000 if name in checks.MOVIES else 2_000_000)
        ):
            raise ValueError(f"unsafe, oversized or missing file: {name}")
        data = path.read_bytes()
        try:
            if path.suffix == ".png":
                checks.check_png(data)
            elif name in checks.MOVIES:
                checks.check_movie(data, name)
            else:
                checks.scan(data, name)
                body = data.decode("utf8").replace("\r\n", "\n")
                if path.suffix == ".json":
                    json.loads(body)
                if path.suffix == ".jsonl":
                    for line in body.splitlines():
                        json.loads(line)
                data = (body.replace("\n", "\r\n") if path.suffix == ".cmd" else body).encode(
                    "utf8"
                )
        except ValueError as err:
            raise ValueError(f"{name}: {err}") from None
        entries[name] = data
    checks.check_links(entries)
    checks.versions(entries)
    return entries


def make(files, dest, prefix):
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as out:
        for name, data in sorted(files.items()):
            file = zipfile.ZipInfo(prefix + name, ARCHIVE_TIME)
            file.create_system = 3
            file.external_attr = (
                stat.S_IFREG | (0o755 if name.endswith((".command", ".sh")) else 0o644)
            ) << 16
            out.writestr(file, data, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(dest) as check:
        if check.testzip() or len(check.namelist()) != len(files):
            raise ValueError("invalid archive")
    return hashlib.sha256(dest.read_bytes()).hexdigest() + "  " + dest.name


def check_archive(path, files, prefix):
    """Verify names, content, permissions and absence of unreviewed ZIP metadata."""
    if path.is_symlink() or not path.is_file() or path.stat().st_nlink != 1:
        raise ValueError("unsafe archive file")
    if path.stat().st_size > sum(map(len, files.values())) * 2 + 500 * len(files) + 65536:
        raise ValueError("unexpected archive size")
    with path.open("rb") as stream, zipfile.ZipFile(stream) as archive:
        if archive.comment or archive.namelist() != [prefix + k for k in sorted(files)]:
            raise ValueError("unexpected archive entries or comment")
        offset = 0
        central_size = 0
        for key in sorted(files):
            entry = archive.getinfo(prefix + key)
            expected = files[key]
            mode = 0o100755 if key.endswith((".command", ".sh")) else 0o100644
            if (
                entry.header_offset != offset
                or entry.extra
                or entry.comment
                or entry.flag_bits
                or entry.orig_filename != prefix + key
                or entry.date_time != ARCHIVE_TIME
                or entry.compress_type != zipfile.ZIP_DEFLATED
                or entry.external_attr != mode << 16
                or entry.file_size != len(expected)
                or archive.read(entry) != expected
            ):
                raise ValueError(f"content or metadata mismatch: {key}")
            header = entry.FileHeader()
            stream.seek(offset)
            if stream.read(len(header)) != header:
                raise ValueError("nonstandard local header")
            offset += len(header) + entry.compress_size
            # Classic, non-ZIP64 archive with ASCII names and no extra or comment.
            central_size += 46 + len(entry.filename)
        if offset != archive.start_dir or path.stat().st_size != offset + central_size + 22:
            raise ValueError("unexpected archive padding or metadata")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def groups(files):
    return {
        "solo-radar-source.zip": (files, "solo-radar/"),
        "solo-radar-extension.zip": (
            {
                k.removeprefix("extension/"): v
                for k, v in files.items()
                if k.startswith("extension/")
            }
            | {"LICENSE": files["LICENSE"]},
            "",
        ),
    }


def build(files, out):
    out = Path(out)
    if out.is_symlink() or out.absolute() != out.resolve():
        raise ValueError("dist must not be a link")
    out.mkdir(exist_ok=True)
    archives = groups(files)
    for name in (*archives, "SHA256SUMS"):
        target = out / name
        if target.is_symlink() or (
            target.exists() and (not target.is_file() or target.stat().st_nlink != 1)
        ):
            raise ValueError("unsafe archive destination")
    # Prepare all artifacts first. Replace complete files, checksum list last.
    with tempfile.TemporaryDirectory(dir=out) as stage:
        d = Path(stage)
        sums = [make(group, d / name, prefix) for name, (group, prefix) in archives.items()]
        (d / "SHA256SUMS").write_bytes(("\n".join(sums) + "\n").encode("ascii"))
        for name in (*archives, "SHA256SUMS"):
            os.replace(d / name, out / name)
    return sums


if __name__ == "__main__":
    files = collect()
    print(len(files), "source files")
    print(*build(files, OUT), sep="\n")
