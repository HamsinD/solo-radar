# SoloRadar 0.8.0 · 本地候选说明

[更新记录](../CHANGELOG.md) · [首次操作](tour.md) · [复验](ci.md) · [安全报告](../SECURITY.md) · [发布检查](release-checklist.md)

## 适合放到项目首页的介绍

**SoloRadar 接单雷达**让自由职业者把一次委托从首问跟到回款。粘贴中文需求，核对买方说了什么，给找单、沟通和返工留出时间，再算最低报价。项目结束后，用实际工时和实收修正下一次估时。

**一句英文介绍**　An offline-first workspace for freelancers to screen Chinese project briefs, price their time and learn from actual payments.

可选主题词为 `freelance`、`project-estimation`、`time-tracking`、`local-first`、`python`、`sqlite`、`chinese`。不要将上手示例中的金额用作真实收益宣传。

## 下载与选择

| 文件 | 适合谁 | 使用方法 |
| --- | --- | --- |
| `solo-radar-source.zip` | 使用工作台、CLI 或 Skill 的人 | 完整解压到新位置，进入 `solo-radar`，运行 `python3 -m soloradar demo --open`。已内含扩展和静态主页。 |
| `solo-radar-extension.zip` | 只需在已有工作台旁安装收藏扩展的人 | 解压并选择含 `manifest.json` 的目录，按[配对说明](desktop.md)操作。没有独立工作台时不能保存选区。 |
| `solo-radar-site.zip` | 想离线了解产品和试算的人 | 完整解压，打开 `site/index.html`。附 60 秒视频和演示图。两个 ZIP 已在 `site/download`，可直接从文件夹取用。源码目录的 `docs/index.html` 不含下载区。 |
| `SHA256SUMS` 与 `SITE-SHA256SUMS` | 需要校验完整性的人 | 前者核对源码和扩展，后者核对介绍站。在可信渠道确认摘要的来源。 |

macOS 可在下载目录运行 `shasum -a 256 -c SHA256SUMS` 和 `shasum -a 256 -c SITE-SHA256SUMS`。Linux 可改用 `sha256sum -c`。Windows PowerShell 可用 `Get-FileHash -Algorithm SHA256 *.zip` 逐个对照。摘要未签名。

## 升级及回退

1. 先结束计时，保存必要的回复和编辑。停止个人工作台和其他使用该库的进程，复制完整数据目录并单独保留原件。单纯复制页面不能转移数据库。
2. 在新位置解压。先用 `python3 -m soloradar --version` 核对版本，再以 `python3 -m soloradar --home "副本目录" serve --open` 打开含 `solo.sqlite3` 的副本。检查项目、历史、已发版本和结算。旧记录缺少的证据需要重新核实。
3. 从 0.7.1 更新未增加业务表。更早版本可能在事务中补表或索引。核对无误后再选定使用目录。不要让两个版本同时写入。目录改变时检查本机凭据绑定，端口或扩展身份变化时重新配对。
4. 如需回退，停止新版，保留下新版副本中的新增记录，用旧版和升级前原件恢复。跨版本产生的新记录不会自动合并，先在隔离副本对照。

## 已知边界

当前工作台为简体中文，面向单人本机使用。按人民币和北京时间显示。内置入口的可读性取决于网络及来源政策，最近一次四项公网校验均未能完成覆盖。模型仅按需启用。预览与实际发送、未覆盖与空结果、报价与结算分别记录。样例和本地测试不能证明真实客户识别准确率或实际利润。

## English upgrade notes

0.8.0 adds an interactive introduction and a reproducible release workflow. Use the source archive for the workspace, the separate extension only with a local service, or the offline site for a tour and both downloads. The site includes a silent, Chinese-language video. Both archives and their checksums are also available in the extracted `site/download` folder.

Stop timers and save drafts. Stop all writers. Back up the entire private directory. Extract the source into a separate folder and check `python3 -m soloradar --version`. Open a **copy** of the data with `python3 -m soloradar --home "backup-copy" serve --open`. Compare the history, accepted offers and payments. There is no new business schema relative to 0.7.1. Recheck local credential bindings and extension pairing after path or port changes. To roll back, retain the newer copy separately and start the earlier version with its pre-upgrade data. New records do not merge automatically.
