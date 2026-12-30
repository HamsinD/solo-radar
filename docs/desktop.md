# 桌面启动与第一次使用

先完整解压可信来源的本地包。需要带 SQLite 的 Python 3.11 或更新版本，以及本机浏览器。启动脚本使用 Python 标准库，首次运行不会下载依赖，也不会注册系统任务。

默认打开中文界面。请优先使用终端打印的完整地址，保留其中的语言参数。

| 平台 | 体验合成演示 | 打开个人库 |
| --- | --- | --- |
| macOS | 双击 `demo.command` | 双击 `start.command` |
| Windows | 双击 `demo.cmd` | 双击 `start.cmd` |
| Linux | 以程序运行 `demo.sh` | 以程序运行 `start.sh` |

英文演示可双击 `demo-en.command`、`demo-en.cmd` 或运行 `sh demo-en.sh`，拥有独立临时库。英文个人入口使用 `start-en` 加相应后缀，和同一路径的中文入口共用数据。

Linux 文件管理器对脚本的启动方式不同。若只能看到文本，可从目录内的终端运行 `sh demo.sh` 或 `sh start.sh`。macOS 的备用入口是 `sh demo.command` 和 `sh start.command`。如果系统阻止未知来源的程序，请先核实文件及来源，保留系统的安全保护。

## 第一次打开

1. 先体验合成演示。终端会显示「合成演示」与本机地址。选一项商机，核对预算和工时，再试着调整报价情景。演示使用独立临时库，即使传入 `--home` 也会忽略。正常停止后清除演示记录。
2. 需要保存自己的数据时再打开个人库，确认终端显示「本地个人库」。默认位置为解压目录下的 `.local/solo.sqlite3`。请使用独立的数据库文件。启动时会核对已有表结构，遇到其他应用的同名数据库、符号链接或硬链接会停止。可用 `--home` 指向包含原始数据库文件的目录。核对个人能力，先用脱敏委托试算。无需模型密钥。
3. 运行时保留首次启动的终端。没有自动打开浏览器时，复制终端提示的完整本机地址。关闭浏览器标签页不会停止服务。切换到原终端按 Ctrl+C 可正常退出。升级前停止服务，备份整个个人目录，在副本上验证后再切换。

## 多次打开与端口占用

- 中文演示首选 8878，英文演示首选 8879，个人库首选 8877。服务只绑定 `127.0.0.1`。
- 在同一系统用户及临时目录下，同一份程序、同一模式、同一请求端口及同一个人目录的桌面入口会检查运行锁、版本与本次实例的身份。验证通过后只打开已有工作台。演示和个人库可同时打开。不要用不同版本同时编辑一个数据目录。
- 若首选端口被其他服务占用，启动器会绑定另一个空闲端口，终端会显示实际地址。不会根据端口号或公开健康检查结果直接打开陌生服务。浏览器扩展配对请使用本次工作台生成的配对信息。
- 如果已有实例未通过身份检查，请关闭原终端中的旧服务再启动。系统临时目录中的运行锁仅用于协调桌面进程。锁内是端口与随机验证值，正常停止后清空。异常结束时系统会释放锁，下次启动会清理旧值。运行中请勿移动或清理临时目录。
- 原命令行和 Skill 仍可独立使用。普通命令行服务保持原端口语义。桌面启动器不接管由普通命令行启动的旧服务。

从项目根目录执行以下命令也可使用桌面入口。Windows 将 `python3` 换成 `py -3`。指定 `--no-open` 可关闭自动打开浏览器，`--port 0` 让系统分配空闲端口。

```sh
python3 -m soloradar.launch demo --no-open --port 0
python3 -m soloradar.launch serve --home .local --no-open
python3 -B -m unittest tests.test_launch -v
```

## 选装或更新 Chrome 扩展

扩展的配对页和收藏入口首次使用中文。点配对页的 **English** 可单独切换，之后收藏的项目也用所选语言打开。扩展管理页里的名称和说明由 Chrome 按浏览器语言显示。

1. 先停用旧扩展并关闭旧工作台。保留旧目录的备份。
2. 打开新版工作台。在 Chrome 扩展管理页加载新目录下的 `extension`。若使用原路径完成更新，请手动重新加载扩展，并核对版本。
3. 在个人工作台的「渠道」页生成或更换配对码，只粘贴到此扩展选项中。重新生成会让旧码失效。以后若工作台端口改变，请再次更换配对码。
4. 每次主动点击收藏时，新扩展先向本机端口发送一次随机校验请求，核对工作台证明后才会发送配对凭据、标题、去掉查询和片段的网址与选区。校验失败就停止，请检查工作台运行状态、端口和配对。旧扩展没有此项检查，请勿继续使用。

## Desktop quick start

Extract the entire trusted folder. Install Python 3.11 or later with SQLite. Run `demo-en` for a temporary English demo (port 8879) or `start-en` for the shared personal workspace (8877). The `demo` launcher has Chinese examples (8878). Use `.command` on macOS, `.cmd` on Windows, or `.sh` on Linux. File managers may require you to run the shell script in a terminal.

Keep the first terminal open. The bare loopback address follows the initial launch language. Repeat launches reuse a verified running instance and open the requested language. If another service owns the preferred port, use the actual loopback URL printed by the launcher. Press Ctrl+C in the original terminal to stop the server and discard the demo. Back up the entire personal data directory before upgrading. No scheduled tasks or external services are required. The regular CLI and Skill stay available.

When upgrading from 0.3.1 or 0.4, disable the old extension. Load the new `extension` folder, generate a new pairing code under 渠道 and enter it in the extension settings. Repeat pairing when the port changes. Only the new extension verifies the paired listener before it sends page data.

## 0.7 手机离线试算

可将 [随身报价](pocket.html) 单独拷贝到自己的设备，用允许本机文件脚本的浏览器打开。示例可以清空。它只做人民币报价反算，不含项目数据或同步功能。部分文件预览器不执行脚本，请使用浏览器。工作台仍只监听本机回环地址。
