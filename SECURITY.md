# 安全报告 · Security policy

0.9.x 是目前的修复目标。旧版本用于升级回归，没有单独维护的安全分支。此项目面向自己控制的电脑和单人本机浏览器。个人 SQLite 文件未加密。

## 如何私下报告

请在 [SoloRadar 的安全页面](https://github.com/HamsinD/solo-radar/security) 选择 **Report a vulnerability**，或直接[发起私密报告](https://github.com/HamsinD/solo-radar/security/advisories/new)。若入口不可用，请仅向维护者询问私下报告方式。不要把细节发到公开 Issue、PR 或社区聊天。

报告请包含版本、系统、受影响的本地功能、预期与实际结果及使用合成数据的最小复现。只使用自己的隔离环境。不要附私钥、模型凭据、配对码、真实委托、数据库、可识别的路径、浏览器资料或未脱敏日志。

维护者应先限制报告的可见范围，复核影响版本，再准备修复、回归测试和更新指引。披露时间应兼顾用户升级和报告者的意愿。维护者不承诺固定响应时限。

## 发生意外时

- 怀疑共享了数据目录时，先停止服务并限制文件访问。在可信环境里检查共享范围，不要再上传副本。
- 配对信息可能泄露时，在渠道页撤销配对。模型凭据可能泄露时，先在对应提供方撤销，再清除本机绑定。
- 升级前保留离线备份。出现记录丢失、错账或非预期外发时，停止使用该版本，保留证据并按上面的方式报告。

[数据去向与删除](PRIVACY.md) · [发布前检查](docs/release-checklist.md) · [私下报告设置](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository)

## Reporting in English

The current fix target is 0.9.x. Use [Report a vulnerability](https://github.com/HamsinD/solo-radar/security/advisories/new) in the official repository. If the form is unavailable, ask a maintainer for a private route without revealing any details. Keep reports out of public issues and pull requests. Include the version, platform, impact and a minimal synthetic example. Never attach private data, authentication material or raw logs. Revoke exposed credentials or pairing codes promptly.
