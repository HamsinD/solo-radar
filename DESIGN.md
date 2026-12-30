# SoloRadar · 接单判断的界面规范

从清单挑出值得追问的一单，在原文里找到判断依据，算清投入，再决定下一步。界面沿着这条路径组织。浅底、纸白工作区、靛蓝操作、雷达绿光点。把目光留给要下的判断和影响这个判断的数。

[离线组件目录](docs/components.html) 可从解压目录直接打开。全局颜色、字号与尺寸见 [tokens.css](soloradar/web/tokens.css)，外壳、清单与响应式布局见 [layout.css](soloradar/web/layout.css)，基础控件见 [ui.css](soloradar/web/ui.css)，业务语义见 [判断口径](docs/decisions.md)。

## 阅读顺序

1. 清单统计区区分当天入库和当前积压，点数字能回到清单。渠道覆盖不完整时分开说明未读取与读到零条。
2. 清单一眼看到委托、来源、预算性质和卡点。默认展开信息，需要并排比较再切紧凑模式。数量与金额使用等宽数字。保持当前项、草稿与滚动位置。
3. 详情第一屏给结论、下一步、含预留净时薪、距目标、报价底线与时间差。金额用大字，单位与依据退一级。整单、上限、单价、假设、实收分别标明。只显示能追溯的确定数，空值用「待核」或「—」。
4. 一个操作区只有一个高强调动作。让解释跟着有疑问的数字；复杂内容按需展开。优先留白和一条细分隔线，阴影留给浮层。避免套卡、整屏渐变、装饰性大标题、自动轮播和中文负字距。

## 接单判断与任务切换

- 宽屏左栏占视口约 27%，限制在 320–390px。右侧阅读区约 850px。未联系项目先展示原文，再给首问和工时尺。标记预算、日期、数量或风险的原文可直接打开对应字段，长文保留完整展开入口。
- 向买方确认范围、核对新增回复、缩小范围、预览客户版、记录反馈、计时和登记回款各有适用阶段。已发生事实独立显示。危险、过期、排除及锁定优先于可继续操作的建议。
- 工时尺用实色表示计划、斜纹表示预留、竖针表示可用时间、红纹表示缺口。每种图形都有等价文字。试算净时薪保留两位小数。没有整单金额时不画缺少参照的标尺。
- 桌面主按钮用 38px，图标 16–18px。控件、清单行、当前任务圆角依次为 8、10、14px。手机详情收起工作区主导航，操作滚出视野后复用原按钮吸底，输入时让出空间。未确认的内容限本页，禁止写入路由和持久存储。
- [接单视图](soloradar/web/decision.js) 和 [对应样式](soloradar/web/decision.css) 负责首问、工时和视图状态，计算使用本地试算接口。客户版草稿与已发版本分别核对，正式打印只渲染审核通过的对外字段。

## 可复用基础

|角色|变量与颜色|使用|
|---|---|---|
|行动|`--accent` #394ACA|主按钮、焦点、当前项目与计划时长|
|识别|`--pulse` #D0FFBC|深色标记中的发现点，浅底上不用作文字|
|达标|`--good` #096951|经过核实且保守达标，实收达标，配文字|
|风险|`--danger` #A23A25|超限、时薪不足、错误、真实冲突|
|待核|`--warn` #914708|待确认、到期、假设|
|候选|`--candidate` #7046B8|未采纳的候选，注明来源，拒绝与修改同等可达|
|层次|`--ink` #191D2C、`--sub` #565E74、`--ground` #F4F6FA、`--paper` 白|正文、说明、页面、工作区|

系统中文字体，正文 15/1.6。`--fs-number/title/module/section/body/label/sm/tag` 对应 32、24、20、16、15、14、13、12 px。常规 400，辅助 500，动作 600，关键数 700。`--space-1` 至 `--space-8` 每级 4px，优先 4/8/12/16/24/32。`--r-sm/md/lg` 分别为 8/12/16px，圆形用于点、进度和状态标识。图表精度、像素对齐、触控区允许例外。

## 组件与输入

- 按钮桌面 36–40px，悬停变底色，按下加深，选中要有文字或边标和语义属性。禁用项保留理由。加载显示进度与忙状态，避免重复提交。成功提供结果，部分成功保留失败项与重试方向，冲突可对照，错误紧贴字段，撤销说明生效范围。
- 编辑保留上次有效结果，标明过期。颜色之外再给正负号、文字和刻度。金额列右对齐，单位在标题或数字旁标明。试算代入只修改草稿。未核预算不能产生绿色结论。
- 输入、日期、选项、页签、命令框优先使用浏览器原生语义，键盘可选中并返回。保留焦点环，输入法组合期间暂停快捷键。弹窗 Esc 返回触发点。编辑内容、搜索词、原文和秘密不得写入 URL。每次外发前复核最终文本。
- 悬停 120ms，切换与浮层 180ms，工时反馈 220ms。只在状态变化时提示一次。用户减少动效时停用动画和平滑滚动。正文对比至少 4.5:1，重要轮廓 3:1。
- 宽屏双栏，较窄时清单与详情分屏，窄屏主要按钮、页签、菜单及底部操作至少 44px。行内原文链接保留自然断行。320px 也要看到关键数字，表格用分行或具名局部滚动。考虑软键盘、底部安全区、焦点和返回位置。

## 后续实现与 AI 协作

先确认字段来源、状态和保存边界。复用现有样式与核心计算函数，禁止在视图另算金额、自动把模型输出写成事实或引入外部字体、追踪脚本。新增变体同时更新目录和浏览器测试。用长标题、0、无数据、部分失败、超预算、历史结算、中文输入和键盘验证。用合成数据检查桌面与窄屏实屏；截图无操作标记，保留原图。

## 设计阅读索引

以下链接仅作思路索引，界面和文档独立编写。阅读第三方材料请查看[原仓库](https://github.com/VoltAgent/awesome-design-md)与[相关许可说明](https://getdesign.md/license)。

- 层级与效率　[linear.app](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/linear.app/DESIGN.md) · [ramp](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/ramp/DESIGN.md) · [raycast](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/raycast/DESIGN.md)
- 计算、证据与表格　[algolia](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/algolia/DESIGN.md) · [basecamp](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/basecamp/DESIGN.md) · [mixpanel](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/mixpanel/DESIGN.md) · [coinbase](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/coinbase/DESIGN.md)
- 配置与候选　[cal](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/cal/DESIGN.md) · [perplexity](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/perplexity/DESIGN.md) · [retool](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/retool/DESIGN.md)
- 组件、协作与任务　[storybook](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/storybook/DESIGN.md) · [github](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/github/DESIGN.md) · [todoist](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/todoist/DESIGN.md)

## 双语界面验收 · Bilingual review

- 同一判断保留一个主要动作。英文标签优先使用短动词，关键含义放在可见文案里。请在 320、390、768、1280 和 1440 像素下检查按钮、金额、图例与读屏名称。
- 日期按北京时间显示。英文视图标示 CNY 和 UTC+8，原文中的金额与证据不做外币折算。无预算、上限、单价、预计和实收各有独立的可见说明。
- Treat language as a display preference. Match the English demo, screenshot captions, client draft and tour to the same calculation. Never replace user notes with a generated translation. Switching languages should preserve the selected project and protect unfinished input.
- Validate focus return and shortcuts with a keyboard. Check wrapping with long labels and reduced motion. Review screenshots from synthetic data without cursors, overlays or click indicators. [Implementation guide](docs/architecture.md)
