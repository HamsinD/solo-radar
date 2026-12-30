# 本机数据与操作边界

工作台只监听 127.0.0.1。默认个人数据文件在项目下的 `.local/solo.sqlite3`，属于未加密的个人资料，包含跟进、财务、证据、能力样件描述与历史修订。当前版本适用于自己控制的单人电脑。不要将端口暴露到公网，不要分享个人数据库、备份、浏览器资料或工作目录的完整压缩包。

## 官网与随身试算

在官网调节工时，或在随身试算里输入自己的金额，计算都在当前页面完成。本站没有接入统计脚本，试算内容不会写入网址、Cookie 或浏览器本地存储。沿用示例时，链接末尾的标识只选择预设案例。浏览器自身的历史记录、恢复标签页功能和扩展由你管理。

打开在线页面需要从 GitHub Pages 加载文件。[托管平台会为安全目的记录访客 IP](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection)。如需离线使用，先解压发布包，在本地打开 `site/pocket.html` 或源码中的 `docs/pocket.html`。外部链接只在主动打开时访问。

## 数据如何流动

- 粘贴后点分析只在本机预览。点保存、文件导入、拉取或扩展收藏才形成项目记录。应用尝试遮盖常见联系方式、令牌和链接参数，无法保证识别全部敏感信息。请在输入前脱敏。修订保留历史，覆盖字段无法删除旧版本。
- 订阅和公开搜索仅在用户主动测试入口或拉取时请求对应站点。站点可见请求地址、IP 和对应参数。只有带 `{query}` 的入口才接收设定的源端搜索词。配置中的渠道地址与词表保存在个人库。禁止填入私有订阅链接、签名、登录信息和令牌。拉取记录保存覆盖计数和新增项目编号。
- 本地策略预演只读最近录入的最多 200 个项目，合成样本测试只解析提交的内容。两者都不联网。无账号同步、自动外联、支付或后台定时任务。Agent 中处理的文字与 CLI 输出受所用宿主自身的数据策略约束。
- 扩展按 [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) 在点击后读取当前网页，使用 scripting 仅取主文档所选文字。默认不读输入框、整页、Cookie 或浏览历史。扩展的 [本机请求授权](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) 仅指向 HTTP 回环地址。请在使用前确认网页路径本身不含邀请密钥、私人文档标识等。查询参数或片段定位的网页可能无法通过保存的链接还原。
- 配对码保存在本机扩展存储中，服务端只存摘要。码仅授权新增收藏并返回结果摘要。配对时请确认工作台端口属于自己启动的程序。丢失或更换浏览器后，在渠道页撤销或重新配对。演示库关闭后旧配对码失效。
- 演示会话结束时自动丢弃临时数据库。若主动将真实网页收藏到演示实例，数据也会随会话结束而丢弃。请只用合成资料测试。

### 清单及映射字段

正式读取新项目时仅额外保留映射的地区和语言用于预演，请只映射非敏感的城市、地区或语言代码。大清单的搜索文本和统计摘要在本机服务进程内缓存，关停服务即可释放。检索词通过本机 POST 传递，不写入地址栏。打开详情按编号和版本读取。

## 模型与传输

预览中的勾选和编辑仅适用于本次调用。编辑后必须重新脱敏并预览，检查最终请求和目的地址后才能确认。姓名、地址、机构、业务用语的识别依赖上下文，仍可能误删或漏删，建议只使用提前脱敏的材料。不要在编辑区输入真实口令或密钥。

- 默认本地规则，演示库不读密钥也不调用模型。个人库中，配置、保存和切换功能不会向模型服务发送项目。测试连接只发送用于验证响应的固定短句。测试和正式请求可能产生费用。
- 单项请求先展示脱敏预览、目的地址和模型，需逐次确认。委托节选最多 1,800 字符，可能含买方预算。按任务加入选中的技能名称和验证状态、待问项或待核项。复盘仅发送匿名统计。原帖链接字段、个人备忘、工具清单、样件说明和结算明细不作为载荷字段。规则会尽力遮盖常见联系方式、链接和长令牌，无法保证完全匿名。先手动脱敏，拒绝未经授权的传输。见[逐项说明](docs/guide-0.3.md)。
- 外部接口只使用校验过的公开 HTTPS 地址。本机模型仅请求指定回环地址，不携带云端密钥。回环服务仍可能转发请求，须自行核实所用模型和本机服务的行为。自定义兼容接口能收到为它提供的密钥，务必确认运营方和域名。第三方数据留存与收费政策由对方决定。
- 本机库仅保存模型名、基础地址、凭据保管方式、功能开关、版本和必要的随机引用。密钥只经工作台密码输入框或专用环境变量提供。应用不主动写入浏览器持久存储、回执、控制台、业务库或导出包。浏览器自动填充、开发者工具、操作系统和外部代理的记录不受本程序控制。
- 钥匙串条目绑定到数据文件绝对路径、提供方、基础地址及本次引用。换目录或复制库后需要重新配置钥匙串。临时密钥仅活在当前进程。环境变量由运行环境提供，切回本地或清除绑定不会移除变量。更换凭据时先提交新配置再解除旧绑定，系统拒绝删除旧项时会提示检查 `SoloRadar.local.model`。若有异常中断，先核对系统凭据和当前工作台状态。
- 模型没有工具权限。输出须符合结构、脱敏和原文引用要求，失败即返回本机结果。即便引用真实存在，解释也可能错误，须核实原文。建议不作为事实入库，不进入报价、评分和成交逻辑。复制后的内容由用户控制。
- 本地传输限制参考 [OWASP 目标地址校验](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) 和 [OWASP 模型输入隔离](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)。这些是工程防护措施，未经过独立安全审计。

## 工作台的暂存与冲突处理

- 页面地址只带页面名、随机项目号和页签。搜索、筛选、滚动位置与未提交草稿在标签页内存中保留，不写入本地存储。刷新、关闭或明确放弃编辑会使其丢失。浏览器仍可能按自身设置保存地址和表单记录。
- 工作台用随机操作号核对写入。数据库仅额外保留最近 128 个操作的必要回执，如项目号、版本号与导入计数。回执不存正文、备注、配对码或整份提交内容。外部来源分别提交，按渠道记录核对。
- 版本冲突仅在本机提供三方对照。不自动合并，也不会把本页输入发给外部服务。手动复制会进入操作系统剪贴板，可能受设备的剪贴板共享设置影响。不要将配对码贴到聊天或公开页面。

## 备份、迁移和移除

卸载前可在模型设置中清除绑定，并从系统中移除专用环境变量。备份时先结束使用该库的工作台和 CLI，再复制整个个人数据目录到自己控制的安全位置。迁移后通过 `python3 -m soloradar --home 备份目录 serve --open` 打开副本。更换设备时重新配对。彻底移除个人数据前请自行确认范围并核对备份，再移除对应的个人数据目录与扩展设置。删除源代码或卸载浏览器扩展不会自动清理外部备份。

发布候选包应使用 `python3 tools/pack.py`，只包含允许清单中的合成材料、源码和文档。即使是清单内文件，若修改过，也应人工检查。第三方站点、委托内容、用户资料、配套浏览器及模型不随代码许可授予使用权。

## 0.5 新增的数据与控制

- 发现记录包含时间、批次、来源、当时的策略名称和版本标记、本机命中词及实际发送到公开搜索源的查询。重复命中单独记录。旧项目缺失的映射不会用后来记录补成首次来源。备份中包含这些信息。
- 从委托或已保存的回复提取证据默认使用本机规则。可选择的模型只处理经用户预览和确认的脱敏内容。候选在弹窗中，采纳后成为本机草稿，保存才形成修订。原句可能含私人信息，仍需人工复核。
- [行业包](docs/changes-0.5.md)无法携带外部入口、账户、样件和自由备注。工时、成本、筛选条件也可能涉及业务偏好，下载前检查完整内容。规则短语、原项目编号和版本保存在本机，撤销规则不会移除历史判断。不要把客户身份用作短语。
- 请停用旧扩展并重新配对。新版验证当前本机端口的配对身份。若来源未通过校验，扩展不发送配对码和页面数据。配对无法保护已被其他应用控制的电脑。本机运行标记含临时实例认证材料，仅用于重复启动判断，不要分享工作目录或临时文件。
- `tools/check_live.py` 默认不请求外部网站。显式探测仅使用预设公开入口或固定的合成短句。测试工具和桌面启动脚本不会设置常驻服务或计划任务。

## 0.7 本地材料和导出

- 在保存前检查脱敏结果。历史检查按版本读取，仅返回位置与类别，不修改或清除旧资料。自动规则可能遗漏，完整目录和备份仍需保密。[核对范围](docs/privacy-0.7.md)
- 工作日志、计时开始时刻、增项确认与结算修订保留在项目版本内。删除草稿不会清除已登记的历史。暂停、停止或放弃运行中的计时需要主动操作。
- 客户版只输出指定对外字段。手填条款与历史范围仍需人工检查。打印应关闭页眉页脚。结算 CSV 省略可识别的自由文本，仍含敏感的金额和日期。复制、下载或打印到本机后的文件由本人管理。
- [渠道模板](docs/channels-0.7.md)只分享白名单字段映射与允许的公开入口。导入不联网。随身报价自包含，不访问本机库，不持久保存输入。设备截图、浏览器的会话恢复和其他软件不在本应用控制范围内。

## 语言与本地存储

- 工作台使用地址中的 `lang` 参数选择显示语言，地址可能保留在浏览器历史中。语言切换仅向同一台电脑重读数据。既有委托、用户字段、历史和财务数值不做机器翻译，不向外发起翻译请求。
- Chrome 扩展把所选语言、配对端口及配对密钥保存在该浏览器扩展本机存储中。清除配对会移除端口和密钥，语言偏好仍可保留。工作台撤销可使旧码失效。选择界面语言不授权读取网页或调用模型。
- 英文下的可选模型请求也须逐次确认。界面切换不会把上一次预览视作其他语种请求的授权。脱敏规则并非完整保证，仍需人工检查。

## 介绍页和发布包

- 从本地文件打开介绍页，图片、静音演示、试算逻辑和可选下载均来自同一份解压目录。没有统计脚本、在线字体、第三方播放器、模型请求或工作台数据接口。只有点击复制时才申请写入固定演示命令，失败时只选中该命令。不会读取剪贴板。
- 浏览器自身可能保存下载、历史或播放记录。若将来把介绍页放在托管平台，取回静态文件的网络请求仍由该托管方处理。个人数据库、备份、计时和客户材料不得放入静态站目录。
- 打包只使用经审查的清单。审核当前内容和可达历史，见[核验说明](docs/ci.md)。自动检查不能确定图中可见的名字是否属于真实客户，也不能判断素材权属。请逐项确认。

## The website and quick estimate

The calculators run in the current tab. There are no analytics scripts. SoloRadar does not put your entries in links, cookies or browser storage. Public example links select a fixed preset by ID. Your browser may separately keep history or restore tabs.

Loading the online site requests files from GitHub Pages, which [logs visitor IP addresses for security](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection). For offline use, open `site/pocket-en.html` in the extracted site bundle or switch to English in `docs/pocket.html` in the source.

## Privacy in the English workspace

**Your personal database is unencrypted.** Run SoloRadar on a computer you control. Keep the loopback listener private. The Chinese and English personal launchers share the same data directory. The two demos use separate temporary data. Keep backups, pairing codes, API credentials, screenshots of real projects and settlement exports private. Revision history may contain earlier text even after you edit it.

The language button requests a fresh view from the same local server. It does not use a translation service. Original briefs, typed evidence, notes and client text stay in their original language. Your browser can retain the language URL and project identifiers in history. The extension keeps its pairing key and port locally. Clear pairing in the extension and revoke the code in Sources when finished. The extension can retain its language preference.

Pasting a brief previews it locally. A save, file import, explicit source pull or extension capture can create a record. Remove private data yourself and review the masked preview. Automatic masking can miss material. The privacy check reports possible locations without rewriting history. The pocket calculator and extracted introduction run from local files without access to the database.

A live source test or pull contacts the configured destination. Review its address and any query first. Model features are optional. A connection test sends a test message. Before a model request, verify the destination and every character in the new preview. The provider may keep logs or charge for calls. Review the data policy of any separate agent host. No model request, bid, message or payment follows from switching languages.

To retire a workspace, stop all writers, back up only what you intend to retain, revoke pairings and remove the local data, exports and credentials you no longer need. Check backups and browser downloads separately. [Report a privacy concern](SECURITY.md)
