# 素材、依赖与分发范围

这份清单针对 SoloRadar 0.9.1 的发布包。仓库原有[许可正文](../LICENSE)和 SoloRadar contributors 署名保留。文本可与 [Open Source Initiative 的 MIT 模板](https://opensource.org/license/mit)核对。许可证和打包检查本身不能证明所有历史素材的权利链，也不能授予第三方站点资料或商标的使用权。

## 包内材料

| 材料 | 来源和用途 | 交付与复核 |
| --- | --- | --- |
| Python 核心、网页、命令行、启动器、Agent Skill、浏览器扩展 | 本仓库实现及其可见版本历史 | 源码包与独立扩展包均携带根目录许可。扩展权限见[清单](../extension/manifest.json)。未包含 Python、操作系统、浏览器或模型。 |
| 雷达标志、控件图形与扩展图标 | 沿用[仓库图形](../soloradar/web/logo.svg)、内嵌 SVG 及 `extension` 下三张 PNG。主页复制同一雷达图形 | 采用设备系统字体。没有附带字体文件、外部图标包或品牌样稿。[设计参考](../DESIGN.md)以链接说明。 |
| 使用手册与界面实屏 | `docs/intro` 使用当前合成演示。`docs/screens-0.*` 和 docs 根目录的较早图片用于记录旧版 | [重新生成实屏](../tools/screens.cjs)使用独立临时库。PNG 检查文件结构和附加信息。文字、样本、个人信息和操作标记另需逐图查看。 |
| 60 秒演示 | 以合成工作台实屏、雷达图形及本项目中英文说明编排，用本机构图与渲染工具生成 | 仅随包提供中英文两支静音 H.264 成片及[中文图文步骤](tour.md)和[英文图文步骤](manual.en.md)。不含音乐、配音、第三方模板、字体文件或渲染工具代码。精确摘要见[检查程序](../tools/release_checks.py)。替换成片时先复查再更新摘要。 |
| 样例、渠道映射、行业配置与评测 | [examples](../examples)、[固定回归](../tests/business.jsonl)、[英文回归](../tests/english.jsonl)、[英文边界](../tests/english-edges.jsonl)、[独立留出样本](../tests/holdout.jsonl) 和演示生成器 | 均作合成练习，保留故意无效的链接、假联系字段及拒绝测试。不可把客户原文、真实站点响应或用户密钥作为新样例。 |
| 外部服务 | 公共入口、订阅、推理服务和 Agent 宿主 | 只随包提供适配与说明。任何模型权重、账户、使用额度、平台内容与再发布权均需独立取得。 |

### 开发者资料

官网和 README 中的 `docs/intro/author.png` 来自 [HamsinD 的公开 GitHub 头像](https://github.com/HamsinD)，用于标明作者。图片保存在项目内，打开页面不会请求社交平台。小红书主页仅在点击链接时打开。创建自己的分支站点时，请将作者资料和链接换成自己的。原 v0.9.1 下载包保持不变。

The website and READMEs use a local copy of HamsinD’s public GitHub avatar. The Xiaohongshu link opens only on request. Replace these profile details when creating a site for your own fork.

## 开发依赖

工作台运行只调用 Python 标准库与浏览器 API。打包清单不收录 `node_modules`、虚拟环境、浏览器、系统库、CI 运行器或渲染依赖。以下元数据来自[本版锁文件](../package-lock.json)，用于检查开发环境，不能据此推定外部软件全部适用 MIT。

| 组件 | 版本 | 声明许可 | 使用位置 |
| --- | --- | --- | --- |
| Playwright、playwright-core | 1.62.1 | Apache-2.0 | 界面、扩展测试与实屏生成 |
| axe-core | 4.10.3 | MPL-2.0 | 自动无障碍检查 |
| fsevents | 2.3.2 | MIT | Playwright 的 macOS 可选依赖，测试安装禁用安装脚本 |

Ruff、Prettier、Chrome for Testing、HyperFrames 和 FFmpeg 用于本地检查、排版、实屏或演示制作。源码中没有捆绑这些程序。相关工具与托管平台由使用者各自提供。更新依赖时审查包源、锁定的完整性值、许可与实际分发物。

## 权利人确认

发布前由有权决定的人核实既有代码、历史贡献、图标及截图的再分发权，确认项目名与标志、署名、公开渠道的展示边界和公开维护者。若有任何来源不明的材料，先替换或从允许清单和说明中移除，再重新检查历史及交付包。这里没有代替权利人做对外授权，也没有完成商标检索或独立法律审查。

## English

The original MIT notice is preserved. First-party code, documentation, project artwork, synthetic examples, screenshots and two silent tours make up this release. The table above records the development packages from the lockfile. Their binaries and tools are excluded. Third-party content, applications, inference services, platform terms and names have separate rights. Verify authority over earlier contributions, names and materials with the rights holder before distribution.
