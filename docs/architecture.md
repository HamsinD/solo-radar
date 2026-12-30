# 架构与修改入口

SoloRadar 面向单人电脑。命令行、Agent Skill 与工作台共用 Python 业务逻辑，标准库 HTTP 服务只监听本机。浏览器使用原生 ES 模块。演示模式和测试使用独立临时目录。

```mermaid
flowchart TB
    UI["工作台"] --> HTTP["本机 HTTP"]
    Clip["主动选区收藏"] --> HTTP
    Skill["Agent Skill"] --> CLI["命令行"]
    CLI --> Core["项目与版本"]
    HTTP --> Core
    Sources["公开适配器和导入"] --> Core
    Core --> Rules["需求 / 买方 / 价格 / 证据"]
    Core --> Ledger["已发报价 / 增项 / 工时 / 结算"]
    Core --> DB[("本地 SQLite")]
    Ledger --> Metrics["工时校准 / 回款归因"]
    UI -. "逐次确认" .-> Assist["可选模型辅助"]
    CLI -. "逐次确认" .-> Assist
    Assist -. "建议与证据" .-> UI
```

`docs/index.html` 和 `docs/pocket.html` 是独立静态页面。介绍页的 23 个制作时长由浏览器测试与 Python 结果逐个对照。随身试算有单独的对照集。它们没有持久化项目或连接工作台的接口。

## 从哪个文件入手

| 任务 | 代码入口 | 合成回归 |
| --- | --- | --- |
| 新增方向或处理误排 | [服务目录](../soloradar/services.json)、[买方识别](../soloradar/intent.py)、[判定](../soloradar/decision.py)、[纠错](../soloradar/corrections.py) | test_pricing、test_library、[业务评测](../tools/evaluate.py) |
| 改预算语义、费率与底线 | [pricing.py](../soloradar/pricing.py)、[报价单](../soloradar/offers.py)、[客户预览](../soloradar/web/client.js) | test_pricing、test_scenarios、commercial、pocket、site |
| 工时、结算与统计 | [项目](../soloradar/projects.py)、[工时](../soloradar/worklog.py)、[收益](../soloradar/earnings.py)、[归因](../soloradar/attribution.py) | test_worklog、test_commercial、test_attribution、trends |
| 导入和来源 | [入库清洗](../soloradar/intake.py)、[渠道注册](../soloradar/plugins/sources.py)、[订阅解析](../soloradar/plugins/feeds.py)、[网络边界](../soloradar/network.py) | test_intake07、test_templates、test_contract、channels |
| AI 与凭据 | [预览和回退](../soloradar/assistant.py)、[候选](../soloradar/extraction.py)、[凭据](../soloradar/vault.py) | test_assistant、test_extract、extract |
| 并发与持久化 | [事务和迁移](../soloradar/store.py)、[HTTP 分发](../soloradar/httpd.py)、[CLI](../soloradar/__main__.py)、[桌面启动](../soloradar/launch.py) | test_launch、test_store、test_cli、transactions、conflict |
| 界面、键盘与响应式 | [装配](../soloradar/web/workspace.js)、[会话](../soloradar/web/session.js)、[路由](../soloradar/web/routes.js)、[设计变量](../soloradar/web/tokens.css) | decision、reply、workflow、viewport、accessibility |

## 修改前要保持的约束

1. **证据来源**。买方原文、人工复核、模型候选、报价草稿和已发版本分开。每项委托只有一个主方向。未确认下界、上限或单价不能提供保守达标依据。[判断口径](decisions.md)
2. **时间与金额**。人民币计算用本机规则。实收按有效结算计算，修订不叠加收入。额外找单单独列示。一个项目只让首次发现获得金额，辅助命中计次。[归因](attribution.md)
3. **写入与回退**。同一项目的版本冲突交给用户复核。客户端未取得回执先重读记录。迁移先在旧库副本回放，保留原始副本用于回退。项目版本保留历史，表单改写无法抹除旧内容。
4. **网络和模型**。公开来源、可选模型、扩展是不同入口。渠道配置只提供数据映射，Python 插件需受信任。模型调用必须核对本次目的地与预览，模型无权直接修改事实、改变金额或执行外联。外部 Agent 的行为还取决于宿主。[隐私边界](../PRIVACY.md)
5. **资源清单**。新增工作台静态文件时更新 HTTP 允许清单和[打包清单](../tools/release-files.txt)。介绍站和客户个人材料保持隔离。不要将工作目录直接压缩。

## 开发路径

从[贡献指南](../CONTRIBUTING.md)选择小改动，例如给一个容易误判的预算表达补一条独立的合成反例。先复现，改共享规则，再检查工作台和 Skill 的结果。执行[复验命令](ci.md)。扩展渠道优先使用[纯数据模板](channels-0.7.md)，确需新增代码时参考[插件契约](plugins.md)。

## 中英显示与数据边界

界面静态文案经过 [language.js](../soloradar/web/language.js) 与各功能的 `en-*.js`。业务核心固定使用兼容的字段和值。[服务端显示层](../soloradar/localization.py)只处理指定字段和内置标签，保留原始项目与自定义名称。请求通过 `X-Language` 选择显示语言，切换时重新拉取完整视图。英文入口不会更换计价货币、自动换算汇率、改统计日界线或调用翻译服务。

[英文委托](../soloradar/english.py)和[英文预算](../soloradar/english_amounts.py)识别取决于输入内容。中文界面也能判断英文需求。修改识别时先给明确总额和不确定的相邻表达分别补样例，检查报价、过滤和来源映射使用同一判断。

### Contributing a translation

1. Use `tr("…")` for interface copy and numbered slots such as `{0}` for variable text. Escape each slot for its HTML context. Keep the paired English text in the relevant `en-*.js` dictionary. Language-dependent tables should use `labelsForLanguage` so a switch refreshes them.
2. Translate generated server labels through the explicit field mappings in `localization.py` and [en.json](../soloradar/en.json). Preserve canonical codes, IDs, user text, versions and numeric values. Avoid translating arbitrary JSON recursively. CLI consumers can use the original fields or adjacent display labels.
3. Run [message checks](../tests/test_messages.py) and both [English demo](../tests/english.cjs) and [first-use](../tests/english-start.cjs) tests. Try a draft, change the language, and recheck its text and estimate. Test original material in both scripts. Keep every language asset local. The [extension](../extension) and static pages have their own delivery paths.
