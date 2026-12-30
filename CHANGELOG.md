# SoloRadar 更新记录

此处记录用户可见变化与升级影响。保留各阶段的技术复核和测试边界。版本号不表示已向外部发布。

## [0.9.1](https://github.com/HamsinD/solo-radar/releases/tag/v0.9.1) · 首次公开版本

- 统一普通入口的简体中文默认值。首次配对和收藏也默认中文。选择英文后，扩展会记住选择。已有英文启动器和独立英文演示仍可使用。
- 补齐中英文上手说明、主页安装指引、静态试算与个人库的区别，以及离线自检入口。

## 0.9.0 · 英文工作台与双语上手

- 英文入口贯穿演示、个人工作台、引导、报价、跟进、收益、渠道、扩展、随身试算和介绍页。新增英文演示数据、实屏、60 秒视频、行业包、导入样本和命令行提示。
- 支持英文委托意图、交付物和人民币计价识别。区分上限、单价、周期、外币及未说明币种。保持原币种与统计时区，保留历史证据和枚举值。旧数据不因界面语言改写。
- 增加英文业务回归、双语言浏览器与空库操作、脱敏与确认、兼容和双语包检查。[版本说明](docs/release-0.9.md) · [复核记录](docs/review-0.9.md)

## 0.8.0 · 本地开源候选

- 增加[中英交互主页](docs/index.html)、60 秒静音演示、[分步上手](docs/tour.md)、独立安装说明与中英文手册。主页工时试算与 Python 规则对照。
- 客户版预览遇到范围与交付周期中明确天数或计日方式不一致时提醒核对。保留用户原文，提醒不进入对外稿。
- 增加 `python3 -m soloradar --version`、[开发和反馈入口](CONTRIBUTING.md)、[安全报告](SECURITY.md)、[架构图](docs/architecture.md)、离线检查与本地介绍站打包工具。
- 核对受审文件、媒体摘要、版本、链接、可见 Git 历史、合成回归和包内容。固定浏览器开发依赖。[托管检查示例](docs/ci.md)默认不执行。
- 从 0.7.1 升级无需迁移业务表。请先备份，在副本运行，重启工作台并重载本版扩展。[升级和回退](docs/release-0.8.md)

## 早期版本

| 版本 | 变化 |
| --- | --- |
| [0.7.1](docs/changes-0.7.1.md) | 以当前决策为主的项目页，首问、本次回复、局部复核与原位试算 |
| [0.7.0](docs/changes-0.7.md) | 粘贴脱敏、过程工时、增项、客户报价单、结算导出、渠道模板与随身试算 |
| [0.6.0](docs/changes-0.6.md) | 设计规范、命令面板、证据标记、工时尺及收益窗口 |
| [0.5.0](docs/changes-0.5.md) | 行业包、个人规则、渠道与关键词归因、桌面启动 |
| [0.4.0](docs/changes-0.4.md) | 今日雷达、多方案试算、候选字段、渠道向导和趋势 |
| [0.3.1](docs/changes-0.3.1.md) | 买方、预算、脱敏、主方向、策略、推荐资格与大清单 |
| [0.3.0](docs/changes-0.3.md) | 可配置来源和方向、可选模型、本机回退 |
| [0.2.0](docs/changes-0.2.md) | 草稿保护、冲突对照与键盘交互 |
| 0.1.0 | 独立工作台、命令行、Skill 和渠道插件 |

## English

0.9.1 is the first public release. Chinese is the default, including for fresh extension installs. The English launchers and explicit language preferences remain available. No database schema changes from 0.9.0.

0.9.0 adds a native English workspace, demo data, client drafts, extension, CLI labels, sample imports and offline tour. The local rules support English CNY briefs. Reports still use Beijing time. Read the [English guide](docs/manual.en.md) and [upgrade notes](docs/release-0.9.md).

0.8.0 adds a bilingual local introduction, an offline demo film, reproducible package checks, community and security documentation, and an internal warning about inconsistent delivery periods. The database schema is unchanged from 0.7.1. See the [English upgrade notes](docs/release-0.8.md) before switching versions.
