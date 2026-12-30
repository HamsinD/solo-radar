# <img src="docs/intro/logo.svg" width="38" height="38" align="absmiddle" alt=""> SoloRadar · v0.9.1

**[Try the calculator](https://hamsind.github.io/solo-radar/en.html)** · [Download the source](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-source.zip) · [User guide](docs/manual.en.md) · [中文](README.md)

**Is a ¥2,000 job worth your time?** SoloRadar helps freelancers set a minimum price before taking a job, then compare the estimate with hours worked and money received. It runs locally without an account or API key.

A client has 12 spreadsheets and a CNY 2,000–2,600 budget. Compare two estimates at the same ¥2,000 price and a ¥200/h target.

| Scope and production | Net hourly with buffer | Price floor | Time margin |
| --- | ---: | ---: | ---: |
| [One report · 4h](https://hamsind.github.io/solo-radar/pocket-en.html#once) | **¥263.70** | ¥1,523 | 2h 9m left |
| [Template · 7h](https://hamsind.github.io/solo-radar/pocket-en.html#template) | **¥182.56** | ¥2,189 | 51m short |

**Ask the client** “Do you need a one-off report or a template you can use again next week?” At seven hours, you would need to raise the price by at least ¥189 or agree on 51 minutes less work to meet your target.

[Use your own numbers](https://hamsind.github.io/solo-radar/pocket-en.html#blank) · [60-second silent tour](docs/intro/tour-en.mp4)

<details>
<summary>What did we include?</summary>

A 10% fee and ¥20 in direct costs leave ¥1,780. Add 30 minutes each for finding the job and talking to the client, 45 minutes for revisions and one hour of buffer. Total time is 6h 45m or 9h 45m. These example estimates do not record a quote or payment.

</details>

![Synthetic brief, editable question and time budget](docs/intro/decision-en.png)

## Run the full demo in English

The browser calculator needs no installation and saves no projects. To try the full workflow, open the local demo with 12 fictional projects. You need Python 3.11+ with SQLite and a browser. The default interface is Chinese. Use the command below for English. Amounts are in CNY and dates use Beijing time (UTC+8).

Extract the source, open the folder containing `README.md` and `soloradar/`, then run the command below. On Windows use `py -3` in place of `python3`.

```sh
python3 -m soloradar demo --lang en --open
```

Alternatively, open `demo-en.command` on macOS, `demo-en.cmd` on Windows or run `sh demo-en.sh` on Linux. Start with **Chain store order reconciliation**. Keep the terminal open. Ctrl+C ends the session and discards the temporary database.

[Desktop instructions](docs/desktop.md) · [Release notes](https://github.com/HamsinD/solo-radar/releases/tag/v0.9.1) · [Changelog](CHANGELOG.md)

## Choose a download

To explore without Python, extract [solo-radar-site.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-site.zip) and open `site/en.html`. The static tour and calculator do not store projects. To run the workspace, extract [solo-radar-source.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-source.zip) from `site/download/` or use a complete source checkout. The browser extension is optional. The release bundles contain the tour as it appeared at release time. The links above open the updated version. [Check the downloads](docs/release-checklist.md#english) before running them.

On a phone, [open the calculator](https://hamsind.github.io/solo-radar/pocket-en.html) or transfer the single `site/pocket-en.html` file to a browser that can open local HTML. It has no access to your personal database. In a checkout, open `docs/pocket.html` and choose **English**. A source host may display HTML as text.

## From a quote to a payment

Suppose the client chooses the template. At **¥2,200**, the estimate clears your target at **¥201.03/h** including the buffer. Here is how the fictional job ends.

| [Client quote](docs/intro/quote-en.png) | [Your earnings review](docs/intro/review-en.png) |
| --- | --- |
| Reusable template by Friday. Check each store’s order count and refund total against the sample. One revision, ¥2,200 payable on acceptance. | ¥2,200 paid, ¥1,960 after fees and costs. Production took 7.5h, revisions 1h, discovery and communication 1h. **¥206.32/h** over 9.5h. |

The client copy omits your hourly target, costs and notes. The earnings chart shows four payments. The selected day shows this job alone. Track extra time looking for work separately to avoid double counting.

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

## Make a first contribution

Start with a fictional case. Keep client briefs, personal details, private feeds and credentials out of issues and patches. Run the relevant check from the repository root.

| Change | Start here | Local check |
| --- | --- | --- |
| Add a classification counterexample | [Synthetic cases](tests/business.jsonl) | `python3 -B tools/evaluate.py .` |
| Map a public feed | [JSON example](examples/channels/json.json) · [Source request](.github/ISSUE_TEMPLATE/channel.md) | `python3 -B -m unittest discover -s tests -p test_templates.py` |
| Improve English wording | [UI strings](soloradar/web/en-common.js) · [Guide](docs/manual.en.md) | `python3 -B -m unittest discover -s tests -p test_english.py` |

### Full local check

```sh
python3 -B tools/verify.py
```

This offline check rebuilds the archives and runs the Python tests and synthetic evaluations. Browser checks use separate development dependencies. Contributions should use fictional samples only.

- [Architecture](docs/architecture.md) · [Example adapter](examples/source_plugin.py) · [Reproducible checks](docs/ci.md)
- [Version and upgrade](docs/release-0.9.md) · [Verification results](docs/review-0.9.md) · [Release checklist](docs/release-checklist.md)
- [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a security concern](SECURITY.md)

[MIT license](LICENSE) · [Materials and dependencies](docs/provenance.md). [Report an issue](https://github.com/HamsinD/solo-radar/issues/new/choose). Report security concerns privately using [SECURITY.md](SECURITY.md).
