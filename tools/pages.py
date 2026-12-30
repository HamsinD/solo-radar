"""Build the public Pages tree offline. Never publish, copy a checkout or embed archives."""

import argparse
import hashlib
from html import escape
from pathlib import Path

if __package__:
    from . import pack, showcase
else:
    import pack
    import showcase

SITE = "https://hamsind.github.io/solo-radar/"
REPOSITORY = "https://github.com/HamsinD/solo-radar"
TAG = "v0.9.1"
# Digests belong to the published tag. A documentation-only rebuild must
# never substitute local, unpublished archives or new digests for those files.
DOWNLOADS = {
    "source": "2478b29f0663b1c6087c4faef1d860222c4c1c36b8104ecadb0dee9939228b67",
    "extension": "4871e378c4398c8a19a69014e6a843adc66803e51202e681e6bb7f9603126486",
}
BRANDING = ("favicon-32.png", "apple-touch-icon.png", "intro/share-zh.png", "intro/share-en.png")


def links():
    url = f"{REPOSITORY}/releases"
    panel = f"""<div class="downloads">
<a class="solid" href="{url}/download/{TAG}/solo-radar-source.zip" data-en="Download source">下载源码</a>
<a href="{url}/download/{TAG}/solo-radar-extension.zip" data-en="Chrome extension">浏览器扩展</a>
</div>
<p class="fine" data-en="Downloads come from GitHub Releases. The extension is optional. Archives contain the original tour from this release.">文件来自 GitHub Releases。浏览器扩展可按需安装。下载包保留发版时的演示。</p>
<a class="project-link" href="{url}/tag/{TAG}" data-en="Release notes and offline tour">版本说明与离线主页包</a>
<details class="hashes">
<summary data-en="Check files with SHA-256">核对 SHA-256 校验值</summary>
<p class="fine" data-en="Compare each file with this list and a trusted source. The checksums are unsigned.">请与可信来源及下载文件逐项核对。校验清单未经签名。</p>
"""
    for kind, digest in DOWNLOADS.items():
        panel += f"<code>solo-radar-{kind}.zip</code><samp>{digest}</samp>\n"
    return (panel + "</details>").encode()


def head(name, en, pocket):
    def tr(cn, english):
        return english if en else cn

    home, other = ("pocket.html", "pocket-en.html") if pocket else ("", "en.html")
    canonical = SITE + ("" if name == "index.html" else name)
    cover = SITE + "intro/share-" + tr("zh", "en") + ".png"
    alt = tr(
        "SoloRadar 示例，报价 2,000 元，计入预留时间后预计净时薪 263.70 元。",
        "SoloRadar example. A ¥2,000 quote yields an estimated ¥263.70 per hour after the time buffer.",
    )
    title = tr(
        "SoloRadar 接单雷达 · 两千元的委托，值得接吗？",
        "SoloRadar · Is a ¥2,000 job worth your time?",
    )
    description = tr(
        "用同一笔对账委托比较两种交付范围。调整工时，查看报价底线、时间余缺和预留后净时薪。",
        "Compare two scopes for the same job. Adjust hours to check your price floor, time margin and net hourly rate.",
    )
    if pocket:
        title = tr("SoloRadar · 随身报价", "SoloRadar · Quick estimate")
        description = tr(
            "输入拟报价、工时和费用，试算含预留的报价底线和预计净时薪。输入仅用于当前页面计算。",
            "Enter your price, hours and costs to check your minimum price and net hourly rate. Inputs stay in this tab.",
        )
    tags = [f'<link rel="canonical" href="{canonical}" />']
    for language, path in (("zh-CN", home), ("en", other), ("x-default", home)):
        tags.append(f'<link rel="alternate" hreflang="{language}" href="{SITE}{path}" />')
    if pocket:
        tags.append(f'<meta name="description" content="{escape(description)}" />')
    for key, value in (
        ("og:type", "website"),
        ("og:site_name", "SoloRadar"),
        ("og:title", title),
        ("og:description", description),
        ("og:url", canonical),
        ("og:image", cover),
        ("og:image:type", "image/png"),
        ("og:image:width", "1280"),
        ("og:image:height", "640"),
        ("og:image:alt", alt),
        ("twitter:card", "summary_large_image"),
        ("twitter:image", cover),
        ("twitter:image:alt", alt),
    ):
        tag = "property" if key.startswith("og:") else "name"
        tags.append(f'<meta {tag}="{key}" content="{escape(value)}" />')
    tags.extend(
        [
            '<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png" />',
            '<link rel="icon" href="intro/logo.svg" sizes="any" type="image/svg+xml" />',
            '<link rel="apple-touch-icon" href="apple-touch-icon.png" sizes="180x180" />',
        ]
    )
    return ("\n    ".join(tags) + "\n    ").encode()


def content(files):
    if TAG.encode() not in files["docs/index.html"]:
        raise ValueError("check the published release and its download hashes")
    site = showcase.bilingual(files, links())
    for path in BRANDING:
        site[path] = files["docs/" + path]
    # Local HTML and assets are checked before the four public canonical
    # links are inserted. There are no remote scripts, fonts or images.
    pack.checks.check_links(site)
    for name in ("index.html", "en.html", "pocket.html", "pocket-en.html"):
        page = site[name]
        en, pocket = name in ("en.html", "pocket-en.html"), name.startswith("pocket")
        marker = b"<style>" if pocket else b'<link rel="icon" href="intro/logo.svg" />\n    '
        if page.count(marker) != 1:
            raise ValueError("unexpected page template")
        page = page.replace(marker, head(name, en, pocket) + (marker if pocket else b""))
        page = page.replace(b"<html lang=", b'<html data-hosted="true" lang=', 1)
        if pocket:
            page = page.replace(b"default-src 'none';", b"default-src 'none'; img-src 'self';", 1)
        else:
            # The two entry points must not load stale selectors or scripts
            # after an update. Keep offline files free of query parameters.
            page = page.replace(b" file:;", b";")
            for kind in ("css", "js"):
                path = f"intro/intro.{kind}"
                digest = hashlib.sha256(site[path]).hexdigest()[:12]
                page = page.replace(path.encode(), f"{path}?v={digest}".encode())
        site[name] = page
    return {"LICENSE": files["LICENSE"], **{f"docs/{k}": v for k, v in site.items()}}


def write(tree, out):
    out.mkdir(exist_ok=False)
    for key, data in tree.items():
        path = out / key
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as target:
            target.write(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory for the staged Pages tree")
    options = parser.parse_args()
    write(content(pack.collect()), options.output)
