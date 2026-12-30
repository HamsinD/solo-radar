# 本地交付与发布前检查

[素材与开发依赖](provenance.md) · [本机复验](ci.md) · [0.9 说明与升级](release-0.9.md) · [候选复核](review-0.9.md)

## 核对下载文件

源码包与可选扩展共用 `SHA256SUMS`。离线主页包对应 `SITE-SHA256SUMS`。请从可信渠道取得同一版校验值，在 ZIP 所在目录核对，匹配后再解压。站点包内的 `site/download/` 也有源码包、扩展和对应清单。只核对包内附带的清单无法证明外层站点包来自谁。

| 系统 | 计算源码 ZIP 的 SHA-256 |
| --- | --- |
| macOS | `shasum -a 256 solo-radar-source.zip` |
| Linux | `sha256sum solo-radar-source.zip` |
| Windows PowerShell | `Get-FileHash -Algorithm SHA256 .\solo-radar-source.zip` |

核对其他 ZIP 时换成相应文件名。比较文件名和完整的 64 位十六进制摘要，字母大小写不影响结果。若不一致，先停止安装，重新核实来源及版本。清单未经签名。

## 归属核对

仓库保留原有 [MIT 文件](../LICENSE) 和 SoloRadar contributors 的署名。此版本没有重新选择许可或作出发布决定。源码包、独立扩展包和离线站都携带同一份许可文件。对外授权主体、商标及名称使用、各项历史贡献的处分权和平台条款仍由维护者在发布前确认。

| 范围 | 本地检查与待确认项 |
| --- | --- |
| 工作台、Skill、CLI、扩展、插件和桌面启动脚本 | 运行依赖为 Python 标准库和本机浏览器。没有打入 Python 解释器、浏览器或模型权重。扩展只含本地实现和许可文本 |
| UI、图标和文档图片 | 沿用本仓库的 SVG、内嵌图标和历史合成界面图，无新增外部字体或图库。图中版本见说明，发布前再核对历史设计素材的出处和再分发权限 |
| 样本与测试 | 合成示例与固定回归集。测试用的 Playwright、Chromium、axe-core、Prettier 与 Ruff 均不随包分发。检查任何新增依赖的来源、版本、锁文件和许可后再决定是否纳入 |
| 公开渠道与模型 | 平台名称只用于说明适配目标。渠道接口、内容、模型、私有订阅和用户数据各有独立使用范围，需逐项核实。包中不附抓取的真实页面、授权凭据或个人资料 |

## 操作清单

1. 确认检出的版本、目标分支和本机修改。代码、扩展和工作台版本一致。核对新增文件与 `tools/release-files.txt`，避免把整个工作目录压缩分享。
2. 从全新解压目录运行[复验](verification.md)、[联测脚本](integrations-0.5.md)和[旧版回放](review-0.5.md)。复核本机模式不需要密钥，外发按次授权，旧扩展已停用。记录无法访问的来源和实际运行的平台。
3. 分别打开中英文启动器，确认介绍页语言、演示委托、报价、视频、扩展与随身试算使用预期语言。仅用合成数据检查入口、样件、报价、付款、模型预览和导出。检查历史记录、合成地址、扩展权限和每一张要交付的插图。检查日志、压缩包和 Git 历史是否存在不适合发布的信息。自动扫描有漏检可能。
4. 运行 `python3 -B tools/showcase.py` 和 `python3 -B tools/verify.py --archives dist --repository --browser`。在 `dist` 核对 `SHA256SUMS` 和 `SITE-SHA256SUMS`。从新路径解压重建，比较文件集合、许可、启动脚本权限和逐字节摘要。
5. 外发前需确认上述归属和实际生产环境兼容性，以及发布范围、隐私说明、漏洞反馈及维护人。未授权前停留在本地。打包工具没有创建仓库、上传、投标或发布到扩展商店的步骤。

## 主页和 README 验收

- 从包含 README.md 和 soloradar/ 的源码目录照抄中文与英文快速启动命令。核对临时演示与个人库区别、关闭方法、最低 Python 版本、示例、升级与回退入口。
- 用英文浏览器首次打开普通入口，核对简体中文主页、随身试算、工作台与扩展配对。再试英文按钮、英文启动器、收藏回跳、禁用脚本的静态说明、窄屏与键盘。按[离线站检查](ci.md)分别测试源码页面和解压后的站点。
- 在待发布的托管预览中再核对中英文 README 的实际渲染、动图或视频回退、文档链接和下载路径。确认对外说明区分合成样本、预估收益、真实覆盖和未验证平台。静态站只使用已验收的 `site/` 目录，勿将源码工作区作为站点目录。

## 取得公开授权后再做

- 明确权利人与维护者、官方仓库和可公开的范围。保留原许可及归属，不要把临时验证目录、原始工作树、个人 Git 配置、凭据或业务数据一起上传。
- 核对要分享的分支历史、提交及标签身份。若只分享干净源码包，另行说明来源版本与摘要。SHA-256 清单不带签名。
- 若采用 GitHub，由仓库管理员启用并验证[私下漏洞报告](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository)，或提供能实际接收的其他渠道。同步更新 SECURITY.md 和行为准则。参照[社区资料页](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/about-community-profiles-for-public-repositories)检查首次贡献入口。
- 在发布目标的原生系统上补测，明确说明实测与未验证范围。托管检查只是可选的示例文件，未主动启用。公开入口和模型需分别获得使用授权，面向初次用户保留无密钥试用。
- 发布目录只选择已经验收的版本，复核主页、截图、视频、ZIP 和摘要均与标签匹配。若发布，替换本地候选状态说明。更新后须重新打包复测，避免把候选摘要用于不同内容。

## English

Compare the full SHA-256 digest of each ZIP against a trusted copy of the matching list before extracting. Use `SHA256SUMS` for the source and extension, `SITE-SHA256SUMS` for the offline site. The lists are unsigned. The platform commands above calculate the source ZIP digest. Substitute the actual file name for other packages. Stop if the digest differs.

The original MIT notice and contributor attribution are retained in all three archives. Packaging is local only. Platform content, trade names, model rights, historical assets and contributor permissions require separate review before distribution. Recheck dependencies, permissions, credentials, tests, screenshots and clean-room rebuild hashes before any public release.
