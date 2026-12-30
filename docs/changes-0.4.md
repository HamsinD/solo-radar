# SoloRadar 0.4.0 · 从发现到复盘

## 一个可以复算的例子

演示中打开「连锁门店订单对账」。按原文下界 2,000 元、预留 1 小时和目标 200 元/时，制作 4 小时、返工 45 分、沟通和获客各半小时、成本 20 元、扣费 10%，到手 1,780 元。含预留共 6 小时 45 分，预计净时薪 263.70 元，报价底线 1,523 元，余量 129 分钟。改成制作 7 小时后，净时薪为 182.56 元，底线 2,189 元，缺口 51 分钟。原文识别的金额要经买方核实才能支撑正式判断。

## 验收路径

| 项目 | 操作与结果 | 回归入口 |
| --- | --- | --- |
| B1 今日雷达 | 点新发现、优先询问、保守达标或到期数字，切换全库范围。点击最近拉取查看同一截止时间的回执。项目先看下一步、原文、预算、含预留时薪与时间余缺 | pulse |
| B2 方案 | 报价试算比较下界、上界、拟价和达标底线，展开范围方案查看改工时的效果。代入仍是草稿。登记已发报价需另行操作 | test_pulse / pulse |
| B3 候选 | 补充证据中从委托或已保存回复提取原句，比较旧值，逐项改、忽略或采纳再保存。预算只读，改动已核实的依据要重新确认。离线可用，模型失败回退 | test_extract / extract |
| B4 手机 | 在接单判断页切换前后项、复制问询、安排跟进日期。日期只写本机，保留联系状态。浏览器返回恢复位置，编辑中切换有保护 | pulse / viewport |
| B5 渠道 | 在向导中选类型，填写地址或样本，核对映射和结果后保存。查看逐源成功、重复、缺字段、覆盖限制和失败原因 | channels |
| B6 经营 | 收益复盘按北京时间回款日对照最近与前一段 30 天。检查渠道、方向、返工占比和关联报价偏差。小样本只提示积累数据 | test_trends / trends |
| B7 操作 | 靛蓝主操作和雷达标识，风险配文字。键盘、触控、窄屏单列和对比度回归 | appearance / sizes / accessibility |

新发现按本机首次入库日，可能含导入记录和待复核项。其他计数是当前全库待办，互有交集。近期拉取取最近 30 条回执中同一截止时间的记录。未覆盖不能解释为没有需求。额外找单工时按累计记录，缺少日期时不摊进单个 30 天窗口。

## 使用与升级

先停旧服务，备份整个个人目录。用副本和新程序验证，避免两个版本同时写库。演示数据独立、退出丢弃。浏览器测试见 [测试说明](verification.md)。CLI 用 `python3 -m soloradar assist extract 项目编号 --source reply` 核对已登记的回复，原委托用 `brief`。模型发送仍须预览与逐次同意。不要将凭据写入项目、命令行参数或评审数据。

## English

Daily counts use the Beijing intake date or the current global queue. Inspect coverage before interpreting an empty result. Compare budget bounds, fees, reserve and scope changes without sending a quote. Extract candidate text from the brief or a saved reply, inspect its evidence and save deliberately. Mobile shortcuts and the local next-action date never contact the buyer. Review source health and compare the last two 30-day payment windows. Back up the data directory and try the upgrade on a copy first.
