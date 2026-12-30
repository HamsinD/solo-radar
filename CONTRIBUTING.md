# 参与开发

[English](#contributing-in-english) · [行为准则](CODE_OF_CONDUCT.md) · [安全反馈](SECURITY.md) · [架构导航](docs/architecture.md) · [测试环境](docs/ci.md)

## 第一次贡献

1. 先在可信的独立副本中运行 `python3 -B tools/verify.py`。保留出现问题的命令和环境，不附原始业务数据。
2. 选一个小范围的改动，给出改前失败的合成用例或界面复现。影响库结构、网络请求、授权或财务口径时，先说明兼容与回退方案。
3. 分支里只提交与目标相关的文件。新增文件逐项审查后写入 `tools/release-files.txt`。向记录里加入个人内容、私有地址或密钥，之后单独删掉文件仍可能残留在历史中。
4. 提交前复跑相关套件，界面变更加跑 `python3 -B tools/verify.py --browser`。说明改前和改后、测试命令、未测环境，以及对旧版和隐私的影响。只提交拥有分发权限的素材，保留第三方归属。
5. 普通问题请使用[问题模板](https://github.com/HamsinD/solo-radar/issues/new/choose)，安全问题按 [SECURITY.md](SECURITY.md) 私下报告。不要在公开讨论中粘贴客户内容或密钥。

从根目录使用 Python 3.11 或更高版本。应用本身无第三方运行依赖。运行测试会在临时目录创建独立库，浏览器测试还需要 Node、Playwright 和支持扩展的测试版 Chromium。见[复验说明](docs/verification.md)。

## 适合贡献的改动

- [服务目录](soloradar/services.json) 中增加交付物、关键词、样件检查建议及合理的起始估时。避免写入个人履历和承诺。给服务选择加一个正例和一个容易误判的反例。
- [渠道插件](docs/plugins.md) 负责取得获准访问的原始材料。补充合成样本、时间窗口、部分覆盖和失败测试。不要绑定登录资料或绕过验证。
- 变更报价、资格和工时校准时分别检查上限、区间、未知、未关联及结算修订。前端、CLI 与 Skill 应共享同一规则。
- 提交 UI 改动前检查桌面和 390 像素窄屏，使用合成数据。不要将联系方式、真实客户、密钥、私有路径、日志、未经授权的网页内容或个人数据库加入提交。

## 打包

在根目录运行 `python3 tools/pack.py`。产物位于本机 dist 目录。允许清单为 [release-files.txt](tools/release-files.txt)，有意新增项目文件时请审查后更新清单。打包不执行提交、推送、发版或向商店上传。静态检查不能替代人工复核。

代码按 [MIT](LICENSE) 分发。新增第三方资源时请注明来源和兼容的使用条件。

## 交互和隐私测试

新增渠道时请给出合成响应和预期的首发时间、缺失、过滤与重复计数。测试登录限制、非公开目标、超时和空页。修改模型适配器时，测试默认关闭、命令行预览、明确确认、错误回退、凭据替换及回滚。不要把个人 API Key、含真实业务的 HTTP 录制或自动联网测试放入仓库。浏览器端模拟入口只在 `tests.isolated_server` 存在。将压缩包解压到空目录后，按[本地复验](docs/verification.md)重跑测试。

## 业务检查重点

改动解析时在固定回归集之外先准备新的独立样本，记录首次结果。调试后重测不能继续当作独立首测。改动财务时验证首个来源、多词辅助、历史未知、改款与工时分配。行业包不得增加任意地址、凭据、项目或执行逻辑。新增插件必须由维护者审查，用户配置不能直接注册代码。参考[最小插件](examples/source_plugin.py)与[本地发布前检查](docs/release-checklist.md)。

Contributions should include synthetic reproduction steps and tests. Review runtime dependencies, third-party attribution and data flows before changing the pack manifest. Keep optional model assistance separate from deterministic pricing and explicit approvals. Never attach private databases, live tokens, customer text or real model responses.

## 前端维护入口

- [工作台](soloradar/web/workspace.js) 负责装配。状态放在 session，传输放在 transport，列表与详情分别在 desk、detail，路由和快捷键分别在 routes、shortcuts。提交前检查 draftForms，写入统一走 receipt，版本冲突在 submitForms 处理。保持原生 ES 模块和零构建。
- 新增模块需维护 HTTP 静态文件白名单和打包清单。颜色和尺寸只引用 tokens，外壳与响应式清单由 layout 维护。功能样式限定在自己的组件内。新增控件检查触屏、读屏和高对比状态。
- 改业务时同步检查工作台、CLI、Skill 和新旧数据。对照 [本轮复核](docs/review-0.9.md) 与 [复跑步骤](docs/verification.md)。脱敏、客户稿允许字段、CSV 合计、二次确认和冲突恢复有独立回归。

## Contributing in English

Start with a clean checkout, Python 3.11+ with SQLite, and `python3 -B tools/verify.py`. See the [architecture map](docs/architecture.md) and [browser setup](docs/ci.md). Small first contributions include a synthetic counterexample for an ambiguous price, a sample field mapping or a documentation fix.

For bilingual changes, follow the [translation guide](docs/architecture.md) and compare the demo in both languages. Preserve original evidence and plug-in field values. Use the [English user guide](docs/manual.en.md) to check the names of actions.

Keep scope narrow. Show a failure before the fix and the expected behavior afterwards. For data, network, consent or financial changes, describe compatibility and rollback. Review licenses for additions, update `tools/release-files.txt` and check the three archives with `python3 -B tools/showcase.py` and `python3 -B tools/verify.py --archives dist`. Document what was tested and which environments were unavailable. Keep screenshots synthetic and free of pointers or overlays.

Use the [issue templates](https://github.com/HamsinD/solo-radar/issues/new/choose) and the pull request template. Follow the [code of conduct](CODE_OF_CONDUCT.md). Handle sensitive findings under the [security policy](SECURITY.md).
