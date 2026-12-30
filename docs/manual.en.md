# SoloRadar • English guide

[Overview](../README.en.md) · [One-minute video](intro/tour-en.mp4) · [Interactive introduction](index.html?lang=en) · [中文](manual.md)

Use SoloRadar to decide which freelance projects deserve a reply, how much time a budget buys and whether a job actually met your hourly target. You can complete the workflow offline, including estimates, client drafts, time logs and payment reviews.

## Open the English version

Extract the full archive. You need Python 3.11 or newer with SQLite and a current desktop browser. The app uses the Python standard library. No account, model key, front-end build or hosted database is needed.

| System | Temporary demo | Personal workspace |
| --- | --- | --- |
| macOS | `demo-en.command` | `start-en.command` |
| Windows | `demo-en.cmd` | `start-en.cmd` |
| Linux | `sh demo-en.sh` | `sh start-en.sh` |

Alternatively, open a terminal in the extracted `solo-radar` folder and run the following command. On Windows use `py -3` in place of `python3`.

```sh
python3 -m soloradar demo --lang en --open
```

The English demo opens 12 fictional briefs, normally at [127.0.0.1:8879](http://127.0.0.1:8879/?lang=en). The desktop launcher checks for an existing instance and can pick another port. Use the address it prints. Keep the terminal open. Ctrl+C in the original terminal stops the service and discards the temporary database on normal exit. If a browser shows an older version, stop that copy and start the launcher in the newly extracted directory.

**Switch languages.** Use **EN** in the header to switch to English and **中文** to return to Chinese. Save or cancel active edits first. The interface follows the URL. Original briefs, saved terms, project titles, custom service names and user notes keep their language. For native English sample content, launch `demo-en`. The Chinese demo on port 8878 uses separate examples. No translation service receives your project.

## Try one project

1. Open [Chain store order reconciliation](intro/decision-en.png). Look at the highlighted wording before relying on the price. The buyer has 12 files and a CNY 2,000–2,600 budget. A one-off reconciliation and a reusable template take different amounts of work.
2. Review the draft, edit the question if needed and select **Copy inquiry**. Copying does not send a message or mark the client as contacted. Under [Client replied](intro/reply-en.png), type a fictional answer and choose **Scope & timeline**. Review the proposed fields before saving. Temporary replies and edited questions live in this browser tab and can be lost on reload.
3. Under **Time & pricing**, change production from 4 to 7 hours. The low-end estimate falls from **¥263.70/h** to **¥182.56/h** including a one-hour buffer. Time margin goes from 2h 9m left to 51m short. [Compare the estimates](intro/change-en.png). The proposed price is still a draft.
4. Stay on the reconciliation project. Check scope, permissions, sample and acceptance criteria. Save the seven-hour estimate at ¥2,200 (¥201.03/h with buffer). Open **Client quote**, fill the delivery terms and inspect [the client document](intro/quote-en.png). Compare up to three options. Check for private details in anything you type. Copy, save Markdown or print to PDF with browser headers and footers off. Record a sent quote only after actually sharing it.
5. In **Follow-up**, link a win to the exact accepted quote. Check the agreement, record work and any extra scope, then enter actual payment, hours, costs and evidence. A running timer keeps counting when the server stops. Pause or stop it explicitly. Correcting a payment updates the totals while preserving the revision history.
6. In [Earnings](intro/review-en.png), compare paid projects with accepted estimates. The original demo has three paid spreadsheet projects. Recording this fourth example adds ¥2,200 gross, ¥1,960 net and 9h 30m of work. Select the payment day to see ¥206.32/h. The chart totals include all four payments. Check your sample before applying a time adjustment.

On a [narrow screen](intro/phone-en.png), return to the list to switch leads. The personal workspace listens on the same computer only. For a standalone calculator on another device, copy `site/pocket-en.html` from the website bundle or `docs/pocket.html` from the source and choose English. It has no access to your database.

## Read a price safely

All prices and target rates use CNY. Dates, daily counts and reporting windows use Beijing time (UTC+8), including when the browser is in a different time zone. The interface language does not change units.

| Wording | What to check |
| --- | --- |
| `CNY 2,000–2,600` | Confirm that both amounts cover this project. Test the lower end. |
| `up to RMB 2k` | A cap only. Check scope and the actual amount offered. |
| `200 yuan per file` or `CNY 2,000 a week` | Ask for quantity or billing period before treating it as a total. |
| `around CNY 2,000`, `budget 2000` or `USD 2,000` | Clarify the currency or the exact total. No automatic exchange rates. |
| `Please quote` | Ask for scope and a budget range. Service defaults are assumptions. |

**The calculation.** At CNY 2,000, a 10% fee and CNY 20 of direct cost leave CNY 1,780. Four hours of production, 30 minutes of acquisition, 30 minutes of discussion, 45 minutes of revisions and a one-hour buffer add up to 6h 45m. Divide 1,780 by 6.75 to get the buffered net hourly rate. To meet CNY 200/h, divide the required net income plus cost by 0.90 and round up to whole yuan. The result is CNY 1,523. With seven hours of production the minimum rises to CNY 2,189.

Use **More → Recommended** or `list --recommended` to find unquoted work that clears the buffered target at both the confirmed buyer floor and your proposed price. **At risk** flags a possible quote with downside. **Check exclusions** lets you review suspected mistakes. A verified client reply does not keep a lead current indefinitely. Check evidence, rights, samples and acceptance criteria before quoting.

**Earnings.** Project time includes work to get that project. Log extra time spent looking for leads separately and read the rate including search time as a separate metric. First discovery gets the revenue. Other keywords and sources get hit counts. After three comparable linked payments for a service, optional calibration can suggest a production time adjustment. Work with added scope appears in variance reports and is excluded from template calibration.

## Start your own workspace

```sh
python3 -m soloradar serve --lang en --open
```

The two personal launchers share the same data directory. Default storage is the **unencrypted** file `.local/solo.sqlite3`. Use a computer you control. Stop all writers, back up the entire data directory and try an upgrade on a copy before using your original. Do not open an upgraded file with an old program. Restore the original backup to roll back. [Upgrade notes](release-0.9.md)

- **Skills** — Choose your services, set an hourly target and specify costs. Use **Add service** to define a deliverable, evidence, keywords, tools and time assumptions. Choose **Tested** only after verifying a sample. An ambiguous match deserves a manual check. Each project has one primary service.
- **Industry packs** — Preview and import a [sample](../examples/industry/sheets-en.json) as data. Importing a pack does not activate a feed or certify a skill. Changes apply to future intake. **Personal rules** can replay a literal correction against up to 200 recent items. Inspect changes before activating a rule. You can disable or revoke it.
- **Analyze brief** — Paste text you have permission to process. Inspect the masked preview and choose a short title. Check names, addresses, URLs and business details yourself. The privacy scanner reports record locations and cannot erase history.
- **Sources** — Try [local JSON](../examples/leads-en.json) or [CSV](../examples/leads-en.csv) first. Reimport to check deduplication. Review the source, date and matching rules. A blocked or incomplete source provides no evidence that there are zero leads. Offline replays use saved fields. Old entries can lack location or language evidence.
- **Optional capture** — Load the unpacked `extension` folder in Chrome. In a personal workspace generate a pairing code under **Sources** and enter it on the extension options page. Select authorized public text and click the extension. Reload the new extension after upgrades. Pair again after changing browser profile, workspace or port. Revoke a pairing you no longer need.

A source preview using a local sample stays offline. A live test or pull, including a dry run, contacts the source. Use only permitted public endpoints. A login prompt or challenge ends that check. No automatic scheduling, outreach, bidding or payment is built into this workflow.

## Optional model assistance

Local rules work by default. Configure a compatible provider only if you want one. Choose individual tasks. Read the destination and exact redacted text before every request. Deselect sections or edit the excerpt, then request another preview. Remove confidential details yourself. The provider may charge for requests or retain data. A connection test sends a fixed test message.

Evidence, field suggestions and estimates have different roles. Check the original passage before copying a candidate into a draft. Nothing is saved until you explicitly save it. Missing credentials, a timeout, malformed responses, unsupported evidence or an attempted action fall back to local analysis. Project pricing, qualification and settlement always use local calculations. Review the data policy of any separate agent host.

## Keyboard and command line

Use Cmd/Ctrl+K for commands and project search, `/` for the current list and `?` for help. When single-key shortcuts are on, J/K move between projects and 1–4 switch the workspace tabs. Compact view keeps filters and the selected project. The list shows 40 projects per page and loads details on demand above 80.

These commands use fictional data in a separate exercise directory. Run them from the extracted project root. Replace `python3` with `py -3` on Windows.

```sh
python3 -m soloradar --home .local/lab --lang en analyze --preview --text "We need an Excel script to reconcile 12 files. Total budget CNY 2,000."
python3 -m soloradar --home .local/lab --lang en import examples/leads-en.json
python3 -m soloradar --home .local/lab --lang en list
python3 -m soloradar --home .local/lab --lang en template json
python3 -m soloradar --home .local/lab --lang en ai-status
python3 -m soloradar --home .local/lab --lang en review
```

Use `--lang en` before or after the command. The CLI preserves machine-readable keys and canonical values for compatibility. Display labels appear separately where applicable. `privacy` reports possible sensitive locations. `offer --check-terms` checks explicit delivery durations. Review milestones yourself. `settlements` writes a UTF-8 CSV with a BOM to stdout. Keep this file private. Use `--confirm` only for a specific request you have reviewed and authorized.

[Agent Skill](../.agents/skills/solo-radar/SKILL.md) · [Privacy](../PRIVACY.md) · [Reproduce checks](ci.md) · [Verification boundaries](review-0.9.md)
