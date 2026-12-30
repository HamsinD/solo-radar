"""Assemble a self-contained local introduction with verified downloads."""

import hashlib
import os
import re
import tempfile
from html import escape, unescape
from pathlib import Path

if __package__:
    from . import pack
else:
    import pack

ARCHIVE = "solo-radar-site.zip"
SUMS = "SITE-SHA256SUMS"
MARKER = b"<!-- offline-downloads -->"
DOWNLOADS = """<div class="downloads">
<a class="solid" download href="download/solo-radar-source.zip" data-en="Download source">下载源码</a>
<a download href="download/solo-radar-extension.zip" data-en="Chrome extension">浏览器扩展</a>
</div>
<p class="fine" data-en="Both archives are in site/download in the offline bundle. Unzip the source, then open the solo-radar folder. The extension is optional.">离线包的 site/download 文件夹里已有这两个文件。解压源码后进入 solo-radar 文件夹。扩展可按需安装。</p>
<details class="hashes">
<summary data-en="Check the files with SHA-256">核对 SHA-256 校验值</summary>
<p class="fine" data-en="Compare each file with this list and a trusted source. These checksums are unsigned.">请与可信来源及下载文件逐项核对。校验清单未经签名。</p>
<code>solo-radar-source.zip</code><samp>@@source@@</samp>
<code>solo-radar-extension.zip</code><samp>@@extension@@</samp>
</details>""".encode()


def english_page(raw):
    """Use the same text-only translation pairs before and after JS starts.

    Render the first frame and fallback links in English. Keep the original
    label as data so the existing in-page switch can still restore Chinese.
    Only the trusted static template goes through this step.
    """
    page = raw.decode("utf8")

    def translate(match):
        en, attrs, zh = match.groups()
        original = escape(" ".join(unescape(zh).split()), quote=True)
        return f'data-en="{en}" data-zh="{original}"{attrs}>' + escape(unescape(en), quote=False)

    page, count = re.subn(r'data-en="([^"]*)"([^<>]*)>([^<]*)(?=</)', translate, page)
    if not count or count != page.count('data-en="'):
        raise ValueError("only plain, paired introduction copy can be translated")
    page = re.sub(
        r'content="([^"]*)"\s+data-description="([^"]*)"',
        r'content="\2" data-zh="\1" data-description="\2"',
        page,
    )
    for zh, en in (
        ('id="lang" lang="en"', 'id="lang" lang="zh-CN"'),
        (">English</button", ">中文</button"),
        ('aria-label="操作步骤"', 'aria-label="Workflow"'),
        ('aria-label="选择系统"', 'aria-label="Operating system"'),
        ('aria-label="60 秒静音操作演示"', 'aria-label="Silent product tour in English"'),
        ('aria-label="放大当前实屏"', 'aria-label="Enlarge the screenshot"'),
        ('alt="接单判断与首问"', 'alt="Lead decision and first question"'),
        ('href="pocket.html"', 'href="pocket-en.html"'),
        ('href="pocket.html#', 'href="pocket-en.html#'),
    ):
        if zh not in page:
            raise ValueError("missing introduction element")
        page = page.replace(zh, en)
    page = re.sub(
        r"intro/(decision|phone|reply|change|quote|review|tour)\.(png|mp4)",
        r"intro/\1-en.\2",
        page,
    )
    return page.encode("utf8")


def bilingual(files, download_panel):
    # Never copy an arbitrary working folder, local data, or all of dist.
    entries = {
        name.removeprefix("docs/"): data
        for name, data in files.items()
        if name.startswith("docs/intro/") or name in {"docs/index.html", "docs/pocket.html"}
    }
    if entries["index.html"].count(MARKER) != 1:
        raise ValueError("missing or duplicate download location")
    entries["index.html"] = entries["index.html"].replace(MARKER, download_panel)
    # File links opened from Finder do not carry a query. Keep both entry
    # points on the same markup and put the initial language in the document.
    for page, english in [("index.html", "en.html"), ("pocket.html", "pocket-en.html")]:
        marker = b'<html lang="zh-CN">'
        if entries[page].count(marker) != 1:
            raise ValueError("missing language root in " + page)
        entries[english] = entries[page].replace(marker, b'<html lang="en" data-start="en">')
    entries["en.html"] = english_page(entries["en.html"])
    entries["pocket-en.html"] = entries["pocket-en.html"].replace(
        "SoloRadar · 随身报价</title>".encode(), "SoloRadar · Quick estimate</title>".encode()
    )
    return entries


def content(files, folder):
    entries = {}
    entries["LICENSE"] = files["LICENSE"]
    for name in (*pack.groups(files), "SHA256SUMS"):
        src = folder / name
        if src.resolve() != src or not src.is_file() or src.stat().st_nlink != 1:
            raise ValueError("unexpected download file")
        entries["download/" + name] = src.read_bytes()
    download_panel = DOWNLOADS
    for kind in ("source", "extension"):
        package = entries[f"download/solo-radar-{kind}.zip"]
        digest = hashlib.sha256(package).hexdigest()
        download_panel = download_panel.replace(f"@@{kind}@@".encode(), digest.encode())
    entries.update(bilingual(files, download_panel))
    pack.checks.check_links(entries)
    return entries


def verify(entries, folder):
    path = folder / ARCHIVE
    digest = pack.check_archive(path, entries, "site/")
    if (folder / SUMS).read_bytes() != (digest + "  " + ARCHIVE + "\n").encode():
        raise ValueError("site checksum mismatch")
    return digest


def build(files, out):
    """Build the pair before embedding them. Publish no remote resources."""
    out = Path(out)
    for name in (ARCHIVE, SUMS):
        dest = out / name
        if dest.is_symlink() or (
            dest.exists() and (not dest.is_file() or dest.stat().st_nlink != 1)
        ):
            raise ValueError("unsafe site output path")
    sums = pack.build(files, out)
    entries = content(files, out)
    with tempfile.TemporaryDirectory(dir=out) as directory:
        stage = Path(directory)
        line = pack.make(entries, stage / ARCHIVE, "site/")
        (stage / SUMS).write_bytes((line + "\n").encode("ascii"))
        verify(entries, stage)
        for name in (ARCHIVE, SUMS):
            os.replace(stage / name, out / name)
    return sums + [line]


if __name__ == "__main__":
    print(*build(pack.collect(), pack.OUT), sep="\n")
