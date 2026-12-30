# 渠道与模型联测

[联测脚本](../tools/check_live.py) 使用一次性 SQLite 目录，退出时清理。它不读取个人工作台、浏览器登录状态或模型密钥。默认只运行离线规则。显式选择渠道时，每个公开来源最多读一次当前页，使用统一截止时间，不写商机与拉取历史。输出仅含环境、状态、计数和覆盖说明，省略标题、链接、原文及模型回复。渠道响应不会成为模型输入。

## 在本机复验

在解压目录的根目录执行。前两条命令无需访问外部服务。第二条中的 HTTP 模拟在回环地址使用临时端口，测试结束即关闭。

```sh
python3 -B tools/check_live.py
python3 -B -m unittest tests.test_contract tests.test_live tests.test_intake tests.test_assistant.Loopback
```

仅在允许公开只读访问且需要复验时选择下列入口。可只填一个渠道。登录、限流、验证或公网检查失败即止。遇到「部分」或「当前页为空」也要核对时间窗，这两种状态无法推断整个站点的需求量。

```sh
python3 -B tools/check_live.py --channels v2ex eleduck zbj github
```

已有可信、已安装、只在离线运行的 Ollama 模型时，替换下方模型名。脚本只支持 `127.0.0.1`，不下载模型，不启动服务。仅当已核实该端口的服务不会向外转发时使用。检查先发送 `OK`，通过后对固定合成句「想找人做 Excel 对账，整单预算 3000 元。」走一遍预览、确认和本地响应校验。`ping=true` 只说明接口确认成功，`advice=model` 才说明这次建议通过校验。`local` 表示本次响应不合规或调用失败，已保留本地规则。`skipped` 表示连接未通过，没有发送合成委托。不要填写任何密钥或个人材料。

```sh
python3 -B tools/check_live.py --ollama-model YOUR_LOCAL_MODEL --port 11434
```

进程返回 0 代表所选检查执行完且没有「未覆盖」或模型回退，仍需检查「部分」等状态。返回 1 表示至少一个渠道未覆盖，或模型未通过。参数错误返回 2。

## 本轮验证边界

| 类型 | 结果 | 未能证明 |
| --- | --- | --- |
| 本机实测 | macOS、Python 3.14.6，零密钥默认调用返回 `local`。未写入项目。 | 其他操作系统的原生环境。 |
| 公开入口实测 | 北京时间 2026-12-29 22:54:35 初测，23:03:20 在 0.5.0 复测，V2EX、电鸭、猪八戒、GitHub 均解析到非公网范围。沙箱内和外部复验均按设计在 TLS 前停止。四个状态均为「未覆盖」。 | 未收到真实页面，无法推断零结果、页面结构、覆盖率或真实项目量。 |
| 隔离渠道模拟 | 四个合成响应使用生产解析器和同一截止时间。首次入库 4 条，再次读取记录 4 次重复。只读检查不入库。另测缺字段、限流、登录、空页和协议错误。 | 真实站点当前是否可读。 |
| 隔离模型模拟 | 临时回环 HTTP 服务响应确认和合成建议，无 Authorization，重定向被拒绝。另模拟超时、非法输出、拒绝云模型和关闭后回退。 | 本机没有可用的离线对话模型服务，未做真实推理。未使用商业 API、私人凭据或付费服务。 |

两轮探测均在独立开发副本完成。出现非公网解析时保留原有地址保护，不替换 DNS 或代理，也不把模拟值补入实测结果。真实站点可读性与模型质量需在具备条件的环境单独复验。

## Reproduction notes

The default command is offline. The integration tests use synthetic fixtures and a temporary loopback server. Explicit public probes request one anonymous page per selected source and report aggregate counts only. The model probe is restricted to an operator-verified offline loopback service with a preinstalled model. It sends a fixed synthetic sentence after a successful health check. Public hosts failed the local public-address check in this run. No real model inference or cloud API was tested.
