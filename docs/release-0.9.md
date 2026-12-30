# SoloRadar v0.9.1 · 首次公开版本

[下载 v0.9.1](https://github.com/HamsinD/solo-radar/releases/tag/v0.9.1) · [报告使用问题](https://github.com/HamsinD/solo-radar/issues/new/choose) · [私下报告安全问题](../SECURITY.md)

本版以 0.9.0 为基础，统一普通入口和新装扩展的中文默认值。英文启动器与已选语言仍然生效。数据库结构与 0.9.0 一致。

[English setup](#english-setup-and-upgrade) · [中文上手](manual.md) · [整体复核](review-0.9.md) · [运行验证](ci.md) · [发布前检查](release-checklist.md)

## 默认中文入口

解压 `solo-radar-site.zip` 后打开 `site/index.html`。静态介绍和随身试算均无需 Python。若要进入工作台，解压 `site/download/solo-radar-source.zip` 或直接使用完整源码。在含有 `soloradar/` 的目录运行 `python3 -m soloradar demo --open`，保留终端，按 Ctrl+C 退出。要保存正式项目时改用 `python3 -m soloradar serve --open`。Windows 将 `python3` 换成 `py -3`。[各平台启动器](desktop.md)

## 从英文首页进入英文工作台

1. 解压 `solo-radar-site.zip`，打开 `site/en.html`。可以看[英文演示](intro/tour-en.mp4)、拖动工时试算，再打开随身试算。中文入口是 `site/index.html`。
2. 网页里的下载文件已经放在 `site/download`。如果已经拿到 `solo-radar-source.zip`，直接完整解压，进入 `solo-radar`。静态页面不会自动访问或启动数据库。
3. 使用带 SQLite 的 Python 3.11+。macOS 打开 `demo-en.command`，Windows 打开 `demo-en.cmd`，Linux 运行 `sh demo-en.sh`。也可直接运行 `python3 -m soloradar demo --lang en --open`。英文演示是独立临时库，有 12 条英文合成委托。终端会显示实际地址。
4. 以 **Chain store order reconciliation** 为例，制作工时由 4 改成 7，留足缓冲后的净时薪从 ¥263.70 降到 ¥182.56。换到 **Monthly report for three stores** 预览客户报价。打印前核对范围和交期。
5. 个人工作台使用 `start-en` 系列启动器或 `python3 -m soloradar serve --lang en --open`。浏览器顶栏支持 **EN / 中文**。同一个人目录共用数据。切换语言只影响显示，保存的原文、手填事实、项目历史和报价版本不变。

## 数据与使用边界

- 工作台、随身试算与 CLI 均使用人民币。英文委托建议明确写出 CNY、RMB 或 yuan。区间、上限、近似数、单价与周期分别处理。币种不明、外币或多种币种先问清金额，不作汇率换算。日期和日报按 UTC+8。
- 语言不会代替人工核实。英文问询和客户报价也是待确认草稿。脱敏需要人工核对。离线规则可独立运行，可选模型沿用逐次预览及授权。
- 本项目采用 [MIT 许可](../LICENSE)。[校验清单](release-checklist.md)未经签名，不能独立证明下载来源。桌面启动不会安装常驻服务或登记计划任务。

## 升级与回退

1. 保存手头草稿，结束计时，停止所有读写旧个人库的工作台和 CLI。备份整个个人数据目录，单独保留原件。数据库默认在 `.local/solo.sqlite3`，未加密。
2. 解压到新目录。核对 `python3 -m soloradar --version` 后先运行 `python3 -m soloradar --home "副本目录" serve --open`。核对项目数、历史、报价关联和结算。不要把该命令指向正在使用的目录。旧地址可能仍会显示旧服务。
3. 从 0.8.0 升级无需重写业务表。对新录入启用中英文识别与脱敏，同时兼容旧指纹。更早版本可能补表和索引。个人配置、历史来源和已保存草稿不会自动翻译。个人凭据与端口请在新目录核对。
4. 可选扩展包为 `solo-radar-extension.zip`。解压并在 Chrome 扩展管理页加载包含 `manifest.json` 的目录。更新时重新加载，目录、服务端口或扩展身份改变后请重新配对，按需撤销旧码。
5. 需要回退时停止新版，另存新版数据，以原版本和升级前备份恢复。两个目录不会自动合并。

## English setup and upgrade

Open `site/en.html` in the extracted site bundle for the [English tour](intro/tour-en.mp4). The source, optional extension and unsigned checksums are in `site/download`. For an independent offline estimate, open `site/pocket-en.html`. None of these HTML files opens your personal library.

Extract the source, enter `solo-radar` and run `python3 -m soloradar demo --lang en --open` with Python 3.11+ and SQLite. Windows users can substitute `py -3`. Run `serve` instead of `demo` for personal use. The English and Chinese personal launchers refer to the same data directory. See [the English guide](manual.en.md) for exact shortcuts and screenshots.

Before upgrading, save drafts, stop timers and stop all writers. Back up the complete private directory. Try `python3 -m soloradar --home "COPY" serve --lang en --open` with a separate copy. Confirm counts, quote versions, evidence and settlements. The 0.8.0 schema is retained. Older installations may require indexes or tables. Reload the extension and pair it again after changing the path, extension identity or port. Stop the new version and restore the previous version with its original backup to roll back. Save later work separately.

The interface is bilingual. Business dates stay on UTC+8 and monetary values in CNY. All examples are fictional. The app does not include provider credentials or currency conversion. [Verification](ci.md) · [Original license](../LICENSE) · [Provenance](provenance.md)
