# <img src="docs/intro/logo.svg" width="38" height="38" align="absmiddle" alt=""> SoloRadar · v0.9.1

**[Try it online](https://hamsind.github.io/solo-radar/en.html)** · [中文](README.md) · [Download v0.9.1](https://github.com/HamsinD/solo-radar/releases/tag/v0.9.1) · [Offline tour](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-site.zip) · [60-second silent tour](docs/intro/tour-en.mp4) · [English guide](docs/manual.en.md) · [Changelog](CHANGELOG.md)

**Is a ¥2,000 job worth your time?** SoloRadar helps freelancers evaluate an English or Chinese project brief, ask the next question, price the work with a buffer, and compare the estimate with actual hours and payments.

**Chinese is the default.** Use the English command below for 12 fictional projects in English. The core workflow runs offline without an account, API key, Node runtime or cloud database. Amounts use Chinese yuan (CNY) and reporting days follow Beijing time (UTC+8).

**No installation needed for the preview.** In the [interactive demo](https://hamsind.github.io/solo-radar/en.html#try), change production time from four hours to seven. Can you still earn ¥200 per hour? Enter your own price and costs in the [calculator](https://hamsind.github.io/solo-radar/pocket-en.html). Inputs stay in the current tab. Run the local workspace to save and track projects.

## Try it with fictional data

Extract the source and open the folder containing `README.md` and `soloradar/`. Use Python 3.11+ with SQLite and a modern browser. On Windows, replace `python3` with `py -3`.

```sh
python3 -m soloradar demo --lang en --open
```

Alternatively, open `demo-en.command` on macOS, `demo-en.cmd` on Windows or run `sh demo-en.sh` on Linux. Keep the terminal open. Ctrl+C ends the session and discards the temporary database. [Desktop instructions](docs/desktop.md)

Select **Chain store order reconciliation** and change production time from four hours to seven. At ¥2,000, a 10% fee and ¥20 direct cost leave ¥1,780. Allow 30 minutes each for finding the job and talking to the client, 45 minutes for revisions and one extra hour as a buffer.

| Production | Time with buffer | Net per hour | Minimum at ¥200/h | Capacity |
| --- | ---: | ---: | ---: | --- |
| 4 hours | 6h 45m | ¥263.70 | ¥1,523 | 2h 9m left |
| 7 hours | 9h 45m | ¥182.56 | ¥2,189 | 51m short |

Before quoting, ask whether the buyer wants a one-time reconciliation or a reusable template. The budget ceiling alone cannot establish a viable price.

![Synthetic brief, editable question and time budget](docs/intro/decision-en.png)

## Choose a download

To explore without Python, extract [solo-radar-site.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-site.zip) and open `site/en.html`. The static tour and calculator do not store projects. To run the workspace, extract [solo-radar-source.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-source.zip) from `site/download/` or use a complete source checkout. The browser extension is optional. A source host may display HTML as text. Open the extracted files in your browser. [Check the downloads](docs/release-checklist.md#english) before running them.

For a phone, transfer the single `site/pocket-en.html` file to a browser that can open local HTML. It has no access to your personal database. In a checkout, open `docs/pocket.html` and choose **English**. A source host may display HTML as text.

## What you can do

- Paste a redacted brief, import [CSV](examples/leads-en.csv) or [JSON](examples/leads-en.json), or explicitly save a selected passage with the [browser extension](extension). Review the buyer’s evidence, open questions and price units. Public RSS, Atom and JSON sources are optional. Live coverage of the four built-in sources has not been verified for this release.
- [Compare scenarios](docs/intro/change-en.png) and prepare a [client quote](docs/intro/quote-en.png). A preview never records a sent quote. Track revisions, extra scope and time. Link settlement to the accepted offer.
- [Review earnings](docs/intro/review-en.png) with and without time spent finding work. First discovery gets the revenue, later hits remain visible. Three comparable linked settlements can inform calibration.
- Customize services, sample checks and filters. Optional model calls require a redacted preview and explicit approval each time. Pricing and eligibility stay local. No automated outreach, bidding or payments.

## Keep your own projects

```sh
python3 -m soloradar serve --lang en --open
```

Use `start-en.command`, `start-en.cmd` or `sh start-en.sh` for the same personal workspace. The header language button switches the interface in place. Your original briefs, custom labels and saved terms keep their wording. Save any edits first. The English and Chinese demo launchers open separate temporary datasets. The extension starts in Chinese. Select **English** in its options to remember that choice for captures.

**Pricing limits.** Write amounts as `CNY 2,000`, `RMB 2k` or `2,000 yuan`. Check the original wording for any cap, fee per item or recurring rate. A bare English amount or a foreign currency needs clarification. There is no exchange-rate conversion.

The personal database at `.local/solo.sqlite3` is **unencrypted**. Keep the workspace on loopback and use a computer you control. Stop the service and back up the whole directory before upgrading. Test on a copy first. [Privacy](PRIVACY.md) · [Security reporting](SECURITY.md)

The desktop UI, CLI and [Agent Skill](.agents/skills/solo-radar/SKILL.md) use the same engine. Review the privacy policy of any external agent you choose.

**Trouble starting?** Check the extracted directory with `python3 -m soloradar --version`. Use the complete address printed in the terminal. If the port is busy, run `python3 -m soloradar demo --lang en --port 0 --open`.

## Development

```sh
python3 -B tools/verify.py
```

This offline check rebuilds the archives and runs the Python tests and synthetic evaluations. Browser checks use separate development dependencies. Contributions should use fictional samples only.

- [Architecture](docs/architecture.md) · [Example adapter](examples/source_plugin.py) · [Reproducible checks](docs/ci.md)
- [Version and upgrade](docs/release-0.9.md) · [Verification results](docs/review-0.9.md) · [Release checklist](docs/release-checklist.md)
- [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a security concern](SECURITY.md)

[MIT license](LICENSE) · [Materials and dependencies](docs/provenance.md). [Report an issue](https://github.com/HamsinD/solo-radar/issues/new/choose). Report security concerns privately using [SECURITY.md](SECURITY.md).
