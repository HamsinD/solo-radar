# 可复现的检查

在可信的解压目录或开发副本运行。工作台只依赖 Python 3.11+、标准库里的 SQLite 和浏览器。测试不需要客户资料、扩展配对码或云模型密钥。

```sh
python3 -B tools/verify.py
```

Windows 用 `py -3 -X utf8` 替换 `python3`。脚本核对版本、发布清单、包内链接、ZIP 内容与权限，在中文带空格的路径解包重建，再跑 Python 测试、中文固定业务集、独立留出集和英文合成回归集。失败时以非零状态退出。它会启动临时回环服务，受限环境中应使用允许本机回环的隔离环境。

- 完整、干净的 Git 克隆可增加 `--repository`，核对跟踪文件与发布清单、可达历史和本地引用。临时的解压包请省略。此检查不能发现已删除的远端引用、站点日志，也不判断截图语义和素材权属。
- 复核下载包时使用 `--archives 目录`，对照可信的当前源码检查整组文件与 SHA-256。摘要文件和 ZIP 若同被替换，单独核验摘要不能证明来源。
- 完整界面检查请先安装开发依赖。Node 24、Playwright 和 axe-core 仅用于测试。安装需要网络，运行测试不依赖真实模型和渠道。

```sh
npm ci --ignore-scripts --no-fund --no-audit
npx --no-install playwright install chromium
python3 -B tools/verify.py --browser
```

可以用环境变量 `CHROME_PATH` 指向支持扩展的 Chrome for Testing。已安装测试依赖时，单独运行 `npm test`。界面回归和读屏相关的自动规则分开运行。实体设备、系统读屏和浏览器平台差异需另测。用 `node tools/screens.cjs` 只启动一份临时合成演示，将界面原图写到打印出的临时目录。查看所有图片后再决定是否替换文档素材。

## 托管平台选项

[手动检查模板](../examples/ci/verify.yml.example) 放在示例目录，默认不运行。包含三个操作系统与 Python 3.11–3.14 的矩阵，另有一个 macOS 浏览器作业。它没有推送、发布、定时触发、上传测试产物或业务凭据步骤。使用前须在自己授权的仓库内核对固定的 Actions 版本、执行时长和费用，将示例作为 `.github/workflows/verify.yml` 纳入受信默认分支，同时将该新路径列入 `tools/release-files.txt` 并检查打包内容后，才可按需在 Actions 页手动启动。不要在存有个人业务数据或凭据的运行器上执行陌生代码。仅在预先审查了执行与开销策略后考虑变更触发事件。

[手动触发说明](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch) · [GitHub Actions 安全指南](https://docs.github.com/en/actions/reference/security/secure-use)

## 维护者核对

对照检查输出中的系统和 Python 版本，区分失败、跳过和环境不可用。只对已实际运行的组合声称通过。固定依赖升级时检查来源、许可和锁文件差异。检查源码 ZIP 中不得出现本机库、依赖目录和临时输出。公开发布还需要[归属、隐私与回退检查](release-checklist.md)。

## 离线介绍页

运行 `python3 -B tools/showcase.py` 构建两个软件包和介绍站。将 `dist/solo-radar-site.zip` 解压至新的临时目录。双击其中的 `site/index.html` 即可浏览。两个 ZIP 与校验清单均在 `site/download`。浏览器限制本地下载时，页面直接显示文件名，可用文件管理器解压。原始 `docs/index.html` 使用相对路径，未嵌入安装包。不要单独复制主页或在压缩包预览器中打开。

安装浏览器测试工具后，可用 `node tests/site.cjs` 核对源码主页。将 `SITE_ROOT` 指向上一步解出的 `site` 目录再执行，可额外核对离线下载与校验清单。浏览器若缺 H.264 解码能力，只核对文字回退，结果会明确说明。

## 其他浏览器

主测试使用 Chromium。可选用 Playwright 的 WebKit 额外核对工作台与离线页面。下面的命令适用于 POSIX 终端。安装浏览器需要网络，测试使用私有临时配置。使用 `SOLO_ENGINE=firefox` 也可尝试相同的用例，启动失败时要单独标注。不要关闭操作系统或浏览器的保护机制。

```sh
npx --no-install playwright install webkit
SOLO_ENGINE=webkit node tests/browser.cjs upgrade decision reply pocket worklog scenarios workflow trends sizes viewport conflict
SOLO_ENGINE=webkit node tests/site.cjs
```

WebKit 的模拟断网会连 `file:` 导航一起阻止。文件测试对这种引擎使用本地文件打开和 HTTP 请求拦截，记录意外资源。其余引擎同时启用离线模拟。WebKit 侧验证本地文件名和校验清单。Chromium 侧额外验证实际下载字节、扩展与打印，不把其他浏览器标为已完整通过。

## In English

Run `python3 -B tools/verify.py` from a trusted checkout or an extracted source archive. Add `--repository` only for a clean, full Git clone. Use `--archives dist` to compare existing artifacts with trusted source bytes. The default checks run the Chinese regression, holdout and English regression datasets. The browser suite needs the locked test dependencies and compatible Chromium. Use `--browser` to include UI, accessibility and offline homepage checks. To additionally exercise downloads, point `SITE_ROOT` at a freshly unpacked `site` folder and run `node tests/site.cjs`.

The sample CI file is inert. Enabling it requires a deliberate repository change and a matching manifest update. Review runtime costs, action revisions and permission scopes before activation.

## Bilingual checks

`tools/verify.py` includes `english` and `english-edges`. Inspect an individual run with `python3 -B tools/evaluate.py . english-edges`. All data is synthetic. Keep evaluation labels independent from the parser.

```sh
python3 -B -m unittest tests.test_messages tests.test_english
SOLO_AXE=1 node tests/browser.cjs english firstEnglish pocket
SOLO_ENGINE=webkit SOLO_AXE=1 node tests/browser.cjs english firstEnglish upgrade decision reply pocket worklog scenarios workflow trends sizes viewport conflict
SOLO_LANG=en node tests/performance.cjs . 1000,5000,10000
node tools/screens.cjs --en
```

These shell examples use the browser prerequisites above. The performance test uses synthetic projects and logs its browser version. Timings depend on the machine. Inspect each screenshot manually. For the packaged English homepage test, point `SITE_ROOT` at the extracted site directory containing `en.html`. The site and pocket calculator are local files, independent of the running workspace.

## 官网本地构建 · Public site preview

在仓库根目录运行 `python3 -B tools/pages.py pages-preview`。目标目录必须尚不存在。打开生成目录中的 `docs/index.html`、`docs/en.html` 和两份随身试算页。命令只生成静态文件，不联网、不上传，也不修改 Git 分支。自定义发布时同步核对 `SITE`、`REPOSITORY`、`TAG` 和真实发布包的校验值。不要用本地文档重建包的摘要替换已有版本的下载校验值。

Run `python3 -B tools/pages.py pages-preview` in a clean copy. The new directory contains the bilingual public pages under `docs/` and the license. It excludes local data and unpublished ZIP files. The command never deploys. Check the site URL, repository, release tag and published hashes before deploying a fork. For the separate offline bundle with embedded downloads, use `python3 -B tools/showcase.py`.
