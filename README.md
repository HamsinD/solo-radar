# <img src="docs/intro/logo.svg" width="38" height="38" align="absmiddle" alt=""> SoloRadar 接单雷达 · v0.9.1

**[在线体验](https://hamsind.github.io/solo-radar/)** · [English](README.en.md) · [下载 v0.9.1](https://github.com/HamsinD/solo-radar/releases/tag/v0.9.1) · [离线主页包](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-site.zip) · [60 秒演示](docs/intro/tour.mp4) · [图文上手](docs/tour.md) · [使用手册](docs/manual.md) · [更新记录](CHANGELOG.md)

**一笔两千元的委托，值得接吗？** SoloRadar 帮自由职业者读懂中英文委托，算出留足返工时间后的报价底线，再用实际回款和工时检验自己的判断。

**默认简体中文，可切英文。** 使用带 SQLite 的 Python 3.11+ 和浏览器在本机运行，无需账号或模型密钥。按人民币计价，统计使用北京时间（UTC+8）。

**无需安装即可试算。** 打开[交互演示](https://hamsind.github.io/solo-radar/#try)，把制作工时从 4 小时调到 7 小时，看看净时薪还能否达到 ¥200。也可以在[随身试算](https://hamsind.github.io/solo-radar/pocket.html)中输入自己的报价和成本。输入只在当前页面计算。要保存和跟进项目，请启动本机工作台。

## 先试一单

解压源码，在同时包含 `README.md` 和 `soloradar/` 的目录里运行。Windows 把 `python3` 换成 `py -3`。

```sh
python3 -m soloradar demo --open
```

也可双击 macOS 的 `demo.command`、Windows 的 `demo.cmd`，或在 Linux 运行 `sh demo.sh`。演示有 12 个合成项目，关闭标签页后服务仍在运行。回到原终端按 Ctrl+C 正常停止，演示记录随之清除。

## 4 小时和 7 小时，差多少？

选择「连锁门店订单对账」，把制作工时从 4 改为 7。按整单预算下界 ¥2,000 试算，扣费 10%、成本 ¥20 后剩 ¥1,780。另计找单和沟通各 30 分钟、返工 45 分钟、预留 1 小时。目标为 ¥200/小时。

| 制作时间 | 含预留总时间 | 预留后净时薪 | 报价底线 | 可用时间余缺 |
| --- | ---: | ---: | ---: | ---: |
| 4 小时 | 6 小时 45 分 | ¥263.70 | ¥1,523 | 多 2 小时 9 分 |
| 7 小时 | 9 小时 45 分 | ¥182.56 | ¥2,189 | 少 51 分钟 |

**先问客户**「这次只需要核对这 12 份表，还是需要下周也能复用的模板？」范围决定工时。预算上限不等于成交价，预估也不算实收。[计算过程与边界](docs/tour.md)

![合成演示中的对账委托、首问与工时尺](docs/intro/decision.png)

## 选择适合的入口

- **离线主页**　解压 [solo-radar-site.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-site.zip) 后打开 `site/index.html`，无需 Python 就能试算、看视频。源码目录里对应 [docs/index.html](docs/index.html)，代码托管页可能只展示 HTML 源码。
- **完整工作台**　解压 [solo-radar-source.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-source.zip) 或使用完整源码目录，按上方命令启动。主页包的 `site/download/` 也有源码和可选的浏览器扩展。
- **手机试算**　把[随身试算](docs/pocket.html)单文件传到手机，用支持本地 HTML 的浏览器打开。静态主页和试算器都不会读写个人库。

首次运行前可按[下载校验说明](docs/release-checklist.md#核对下载文件)核对 ZIP。已有数据时，请先看[升级与回退](docs/release-0.9.md)。

## 从委托到结算

| 想解决的问题 | 怎么用 |
| --- | --- |
| 哪些项目值得先问？ | 粘贴脱敏文本、导入 [CSV](examples/leads.csv) / [JSON](examples/leads.json)，或[主动收藏网页选区](docs/desktop.md)。对照原文、缺失证据与买方身份，区分单价、整单预算和上限。 |
| 什么价格能接？ | 比较[工时及报价方案](docs/intro/change.png)。核实样件、授权和验收，预览[客户报价单](docs/intro/quote.png)。复制和打印不登记已发报价。 |
| 做完赚了多少？ | [分段记工时、登记增项](docs/worklog-0.7.md)，按真实回款结算。通过[收益复盘](docs/intro/review.png)核对返工、估时偏差与[首次发现归因](docs/attribution.md)。 |
| 能适配我的服务吗？ | 在能力地图管理方向、样件与行业包。可自行添加[公开订阅或 JSON 映射](docs/channels-0.7.md)，用[个人规则](docs/changes-0.5.md)纠正未来的识别。 |

## 保存自己的项目

```sh
python3 -m soloradar serve --open
```

也可以用 `start.command`（macOS）、`start.cmd`（Windows）或 `sh start.sh`（Linux）。确认终端显示「本地个人库」后再录入项目。

个人库默认位于 `.local/solo.sqlite3`，**没有加密**。仅在自己控制的电脑上使用，服务只监听本机。先在「能力地图」核对目标、工具、样件和成本。升级前停止旧服务，备份整个数据目录，先在副本验证。[迁移与删除](PRIVACY.md) · [安全报告](SECURITY.md)

- 本地分析、问询、报价、跟进、结算与校准可以离线完成。可选[模型辅助](docs/guide-0.3.md)需按次核对脱敏预览。请勿提交未获准传输的内容。
- 公开渠道仅在主动测试或拉取时读取。本版没有进行四个公开来源的实时覆盖验证，无法推断有无新单。可直接使用本地导入。系统不自动联系、投标或收款。
- 工作台、[Agent Skill](.agents/skills/solo-radar/SKILL.md) 和 [CLI](docs/manual.md) 使用同一套本地规则。使用外部 Agent 时请另行核对其数据处理方式。

## 常见问题

- **找不到 soloradar 或页面没打开？** 确认已完整解压，从源码根目录运行 `python3 -m soloradar --version`。用终端打印的完整本机地址访问。端口被占用时可运行 `python3 -m soloradar demo --port 0 --open`。[启动与端口](docs/desktop.md)
- **怎么试英文版？** 运行 `python3 -m soloradar demo --lang en --open` 进入独立的英文演示，或使用 `demo-en` 系列启动器。个人入口 `start-en` 与 `start` 在相同目录下共用数据。顶栏 **EN / 中文** 只切换界面，原文和报价记录保留。扩展首次使用中文，语言在扩展内单独选择。[英文实屏](docs/intro/decision-en.png) · [英文演示](docs/intro/tour-en.mp4)
- **能处理外币吗？** 暂不换汇。英文委托建议写明 `CNY 2,000`，单价、周期价、币种不明和预算上限需先核实。[判断口径](docs/decisions.md)

## 参与开发

```sh
python3 -B tools/verify.py
```

上面的命令在本机检查打包、运行测试并回放合成样例。浏览器回归另需开发依赖。可从[服务目录](soloradar/services.json)、[渠道适配](docs/plugins.md)或识别反例入手。请只提交合成数据。

- 开发参考　[架构与扩展点](docs/architecture.md) · [插件示例](examples/source_plugin.py) · [设计规范](DESIGN.md)
- 测试与发布　[复验](docs/ci.md) · [版本复核](docs/review-0.9.md) · [发布检查](docs/release-checklist.md)
- 协作　[贡献指南](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) · [安全反馈](SECURITY.md)

本项目采用 [MIT 许可](LICENSE)。[素材与依赖](docs/provenance.md)列出分发范围。遇到使用问题可[提交反馈](https://github.com/HamsinD/solo-radar/issues/new/choose)，安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。
