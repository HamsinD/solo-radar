# <img src="docs/intro/logo.svg" width="38" height="38" align="absmiddle" alt=""> SoloRadar · v0.9.1

**[在线试算](https://hamsind.github.io/solo-radar/)** · [下载源码](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-source.zip) · [使用手册](docs/manual.md) · [English](README.en.md)

**两千元的委托，值得接吗？** SoloRadar 接单雷达帮自由职业者在接单前算出报价底线，交付后用真实工时和回款复盘。可在本机离线使用，无需账号或 API Key。

客户要核对 12 份表格，预算 ¥2,000–2,600。按下界 ¥2,000 试报，多预留 1 小时，哪种做法还能达到 ¥200 的目标净时薪？

| [一次对账 · 4 小时](https://hamsind.github.io/solo-radar/pocket.html#once) | [复用模板 · 7 小时](https://hamsind.github.io/solo-radar/pocket.html#template) |
| --- | --- |
| 净时薪 **¥263.70** | 净时薪 **¥182.56** |
| 报价底线 ¥1,523 | 报价底线 ¥2,189 |
| 余 2 小时 9 分 | 缺 51 分钟 |

**先问一句**　“这次只需要核对这 12 份表，还是需要下周也能复用的模板？” 如果要做 7 小时，守住目标至少要多报 ¥189，或协商减少 51 分钟的工作量。

[用自己的数字试算](https://hamsind.github.io/solo-radar/pocket.html#blank) · [查看计算过程](docs/tour.md) · [60 秒演示](docs/intro/tour.mp4)

<details>
<summary>示例里还计入了哪些成本？</summary>

假设扣费 10%、工具成本 ¥20，扣除后剩 ¥1,780。另计找单和沟通各 30 分钟、返工 45 分钟与 1 小时预留。含预留总时长分别为 6 小时 45 分和 9 小时 45 分。试算不代表确认报价或实收。

</details>

![合成演示中的对账委托、首问与工时尺](docs/intro/decision.png)

## 在本机体验完整流程

在线试算无需安装，不保存项目。想走完问询、报价和结算流程，先用本机演示库里的 12 个合成项目。需要带 SQLite 的 Python 3.11+ 和浏览器。默认简体中文，可切换英文。金额按人民币计算，日期按北京时间（UTC+8）统计。

解压源码，进入同时含有 `README.md` 和 `soloradar/` 的目录。Windows 将 `python3` 换为 `py -3`。

```sh
python3 -m soloradar demo --open
```

也可双击 macOS 的 `demo.command`、Windows 的 `demo.cmd`，或在 Linux 运行 `sh demo.sh`。打开「连锁门店订单对账」试一遍。关闭标签页后服务仍在运行，回到原终端按 Ctrl+C 正常停止并清除演示记录。

[图文上手](docs/tour.md) · [版本下载](https://github.com/HamsinD/solo-radar/releases/tag/v0.9.1) · [更新记录](CHANGELOG.md)

## 选择适合的入口

- **离线主页**　解压 [solo-radar-site.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-site.zip) 后打开 `site/index.html`，无需 Python 就能试算、看视频。下载包保留发版时的页面与演示，上方链接指向新版。当前源码目录里对应 [docs/index.html](docs/index.html)，代码托管页可能只展示 HTML 源码。
- **完整工作台**　解压 [solo-radar-source.zip](https://github.com/HamsinD/solo-radar/releases/download/v0.9.1/solo-radar-source.zip) 或使用完整源码目录，按上方命令启动。主页包的 `site/download/` 也有源码和可选的浏览器扩展。
- **手机试算**　直接打开[随身试算](https://hamsind.github.io/solo-radar/pocket.html)，或将离线包中的 `site/pocket.html` 传到手机，用支持本地 HTML 的浏览器打开。静态主页和试算器都不会读写个人库。

首次运行前可按[下载校验说明](docs/release-checklist.md#核对下载文件)核对 ZIP。已有数据时，请先看[升级与回退](docs/release-0.9.md)。

## 从报价到回款

假设客户选择可复用模板，协商到 **¥2,200**，含预留的预计净时薪为 **¥201.03**。接着看这笔合成委托如何结算。

**[客户看到的报价单](docs/intro/quote.png)**　周五交付模板，逐店核对订单笔数和退款合计，结果与样表一致。含一轮调整，验收后支付 ¥2,200。

**[自己看的收益复盘](docs/intro/review.png)**　实收 ¥2,200，扣费和成本后剩 ¥1,960。制作 7.5 小时、返工 1 小时、找单和沟通共 1 小时。实际 9.5 小时，**净时薪 ¥206.32**。

客户稿隐藏内部时薪、成本和个人备忘。复盘图里有 4 笔回款，选中的日期只含这笔对账委托。额外找单时间另计，已分配给项目的时间只记一次。

## 从委托到结算

- **哪些项目值得先问？** 粘贴脱敏文本、导入 [CSV](examples/leads.csv) / [JSON](examples/leads.json)，或[主动收藏网页选区](docs/desktop.md)。对照原文、缺失证据与买方身份，区分单价、整单预算和上限。

- **什么价格能接？** 比较[工时及报价方案](docs/intro/change.png)。核实样件、授权和验收，预览[客户报价单](docs/intro/quote.png)。复制和打印不登记已发报价。

- **做完赚了多少？** [分段记工时、登记增项](docs/worklog-0.7.md)，按真实回款结算。通过[收益复盘](docs/intro/review.png)核对返工、估时偏差与[首次发现归因](docs/attribution.md)。

- **能适配我的服务吗？** 在能力地图管理方向、样件与行业包。可自行添加[公开订阅或 JSON 映射](docs/channels-0.7.md)，用[个人规则](docs/changes-0.5.md)纠正未来的识别。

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

从一条合成样例开始。请勿提交真实委托、联系方式、私人订阅或密钥。在源码根目录运行对应的检查。

**补一条识别反例**　[合成样例](tests/business.jsonl)

```sh
python3 -B tools/evaluate.py .
```

**增加公开数据源映射**　[JSON 模板](examples/channels/json.json) · [渠道反馈](.github/ISSUE_TEMPLATE/channel.md)

```sh
python3 -B -m unittest discover -s tests -p test_templates.py
```

**校对英文文案**　[界面词条](soloradar/web/en-common.js) · [英文手册](docs/manual.en.md)

```sh
python3 -B -m unittest discover -s tests -p test_english.py
```

### 完整复验

```sh
python3 -B tools/verify.py
```

上面的命令在本机检查打包、运行测试并回放合成样例。浏览器回归另需开发依赖。另见[服务目录](soloradar/services.json)和[渠道适配](docs/plugins.md)。

- 开发参考　[架构与扩展点](docs/architecture.md) · [插件示例](examples/source_plugin.py) · [设计规范](DESIGN.md)
- 测试与发布　[复验](docs/ci.md) · [版本复核](docs/review-0.9.md) · [发布检查](docs/release-checklist.md)
- 协作　[贡献指南](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) · [安全反馈](SECURITY.md)

## 关于作者

<img src="docs/intro/hamsind.png" width="48" height="48" align="absmiddle" alt=""> **[HamsinD](https://github.com/HamsinD)** · SoloRadar 开发者

我做 SoloRadar，是因为一份看起来只要 4 小时的委托，加上确认需求、返工和验收，可能就要花掉一整天。我想让这些时间在报价前就看得见。

我在小红书 **[点点罗罗的AI创想](https://www.xiaohongshu.com/user/profile/63b4345700000000260077cf)** 分享接单复盘、AI 工具和自动化实践。

## 许可与反馈

本项目采用 [MIT 许可](LICENSE)。[素材与依赖](docs/provenance.md)列出分发范围。遇到使用问题可[提交反馈](https://github.com/HamsinD/solo-radar/issues/new/choose)，安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。
