# 渠道模板与可用性复盘

## 从模板开始

1. 打开「渠道 → 渠道模板」，选择随包示例或本机 JSON 文件。预览在本机生成一条合成委托，通过现有解析器验证结构。不会下载订阅或写入项目。
2. 选择「带入渠道向导」。核对名称、公开地址、原帖域名与发布时间。通用模板留空的地址由使用者本机填写。对照真实样本前请先脱敏。时间应使用带时区的 ISO 8601、RFC 2822 或 Unix 秒、毫秒。只将明确的整单人民币总额映射至预算。
3. 「仅核对设置」和「校验样本」不联网。「确认保存为停用渠道」另存一项，名称冲突时请改名。导入不会启用、拉取、替换同名配置或写入样本。
4. 需要验证时，先核对服务条款、公开可读性和当前策略，再点「测试公开入口」。它会请求一页，不入库。测试带搜索参数的自建渠道会发送当前策略里的源端搜索词。遇登录、限流、验证、内网解析或证书错误即停。演示库只支持本机样本。
5. 验证后需要正式采集时，手动「恢复启用」，勾选后点「拉取已选」。不要同时选择模板与对应的内置入口，以免发出重复请求。勾选和计数在当前标签页内存中保留，支持切页返回、切换策略与拉取后继续操作。停用、删除或修改渠道会清掉对应选择，重新加载网页会清空全部选择。

## 随包示例

| 文件 | 映射与范围 |
| --- | --- |
| [V2EX Atom](../examples/channels/atom.json) | 外包板块的当前订阅页，按首发时间筛选。 |
| [电鸭 RSS](../examples/channels/rss.json) | 当前最新发布页，仍需区分招聘、广告与委托。 |
| [GitHub JSON](../examples/channels/github.json) | 与内置接口共用固定的有偿开放议题查询。接口和原帖域名不同，不能由标题推断国别或预算。 |
| [通用 JSON](../examples/channels/json.json) | 嵌套列表、地区、语言、时间和预算示例，无预设地址。 |

这些模板说明读取结构。合成样本通过不能证明当前站点可访问、时间窗完整或存在真实买方。小红书仍由用户核对原帖后主动收藏。需要自定义解析逻辑时，按[受信插件规范](plugins.md)单独审阅代码。渠道模板不能加载脚本。

## 分享和维护

从「渠道模板 → 分享字段映射」选择已保存的自定义渠道，先核对所有下载内容，再点「下载模板」。文件只保存到本机，没有自动发布或远程目录同步。版本 1 使用 UTF-8 JSON，最大 8 KB，要求五个字段且拒绝未知键与重复键。

| 字段 | 约束 |
| --- | --- |
| `kind` | 固定为 `solo-radar-channel`。 |
| `version` | 整数 1。遇其他版本请升级或先手工审阅，程序不自动转换。 |
| `format` | `atom`、`rss`、`feed` 或 `json`。通用订阅可用 `feed`。 |
| `url` | 只接受本版清单中的固定地址，其他来源必须留空。收件人在本机补充自己的公开地址。 |
| `fields` | 订阅用空对象。JSON 需要示例中的八个键，标题、原帖和首发时间必填，根数组的 `items` 可留空。只允许公开字段名和点路径。 |

导出不含自定义名称、私有地址、个人策略、私人映射词、令牌、请求头、样本、商机或回款。非公开路径会被拒绝，不能通过模板转交。允许的词和地址见 [templates.py](../soloradar/templates.py)。若来源改版，请维护者重新检查无需登录的读取权限、最小覆盖边界、首发时间、原帖域名和字段含义，在隔离库补充合成回归。新增公开地址需单独审阅，不能由模板自行放行。

## 核对可用性与回款

「渠道 → 可用性与回款」只读本机回执。最近尝试可以失败，最近读取保留最近一次可读页面的时间与条数。当前页为空表示确实读到空页。仅部分覆盖、不可读或未测试分别标注。没有可核对记录或分母时显示「—」。

报告按北京日期计算含今天在内的 30 天，分三个口径。

- 本期首次发现的唯一项目中，有整单预算下界的占比。包含尚待复核的识别结果，上限和单位价没有整单下界。
- 有下界的项目中，按该下界与当前试算的含预留工时达到目标的占比。金额与工时仍需人工确认。这项测算本身不会解锁正式报价。
- 按成交日计成交笔数与约定金额，按回款日计实际结算笔数与扣费前金额。两项均可包含早先发现的项目。修订只计最新结算。

同一项目仅首次发现的渠道获得归因。后续重复命中、同名手动录入、只读测试、模拟提供器和缺少可追溯入口版本的旧回执不计入。渠道改名保留对应记录。修改地址、原帖域名、类型或映射后只显示当前版本。若同一渠道曾使用其他版本，卡片分别列出版本未确认与其他版本的历史回执数（全部历史，不限 30 天）。这里的 0 只适用于当前入口版本。旧项目与回款仍在「收益复盘 → 累计获客归因」保留。删除后同名新建的渠道有独立编号，不会继承原来的回执。单页数据和小样本不用于推断整个市场的收益。

## 离线复测

```sh
python3 -B -m unittest tests.test_templates tests.test_options tests.test_attribution
node tests/browser.cjs channels templates
```

浏览器测试需本机已有 Playwright 和 Chromium。两套测试均使用临时库和合成响应。运行[公开入口联测](integrations-0.5.md)前，请另外确认联网范围。

## English

Open **渠道 → 渠道模板** to inspect an offline example or local JSON. Only reviewed fixed URLs and public mapping tokens can travel in version 1 files. Other URLs stay local. Import creates a disabled source. Review it, then explicitly test, enable, select and pull when appropriate. A synthetic preview never verifies availability.

The channel report uses versioned first-touch receipts. Rates compare projects with a whole-job lower bound against all new projects, then those meeting their hourly target with reserve against the priced subset. Sales use agreement dates and payments use the latest receipt date. All three windows cover 30 Beijing calendar days. An em dash indicates unavailable evidence or a missing denominator. Tests use isolated stores and simulated responses.
