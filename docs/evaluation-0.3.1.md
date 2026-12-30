# 业务评测 · 610 条中文合成委托

在这组样例中，原先被硬排除的 34 条买方委托全部离开了排除队列。新版有 2 条仍需人工判断。整单预算下界误识别由 25/99 降至 0/99。脱敏测试中未发现指定词残留，但仍须逐次核对预览。

## 口径与结果

固定输入和预期见 [business.jsonl](../tests/business.jsonl)。每个文本只有一个主测试目标。人工编写预期并保存，运行时不调用被测规则生成标签。120 条买方，90 条广告，70 条招聘与兼职，140 条预算，70 条多交付物，60 条否定和歧义，60 条隐私。前 530 条用于回归，后补 80 条新表述用于压力测试。两组都参与过问题定位与修复，属于开发回归，不是独立盲测。没有真人帖子，没有真实密钥或外部请求。

| 指标 | v0.3.0 全集 | v0.3.1 全集 | v0.3.1 后补 80 条子集 |
| --- | ---: | ---: | ---: |
| 三分类正确率 | 237/340 (69.7%) | 338/340 (99.4%) | 38/40 (95.0%) |
| 买方二分类准确率 | 280/340 (82.4%) | 338/340 (99.4%) | 38/40 (95.0%) |
| 买方精确率 | 92/99 (92.9%) | 143/143 (100.0%) | 13/13 (100.0%) |
| 买方召回率 | 92/145 (63.4%) | 143/145 (98.6%) | 13/15 (86.7%) |
| 真实买方被排除 | 34/145 (23.4%) | 0/145 (0.0%) | 0/15 (0.0%) |
| 广告正确排除 | 67/90 (74.4%) | 90/90 (100.0%) | 10/10 (100.0%) |
| 招聘正确排除 | 49/70 (70.0%) | 70/70 (100.0%) | 10/10 (100.0%) |
| 否定和歧义分类正确 | 39/60 (65.0%) | 60/60 (100.0%) | 10/10 (100.0%) |
| 预算语义分类正确 | 61/140 (43.6%) | 140/140 (100.0%) | 20/20 (100.0%) |
| 无下界误认整单下界 | 25/99 (25.3%) | 0/99 (0.0%) | 0/14 (0.0%) |
| 有下界漏判 | 11/41 (26.8%) | 0/41 (0.0%) | 0/6 (0.0%) |
| 主交付物正确 | 28/70 (40.0%) | 70/70 (100.0%) | 10/10 (100.0%) |
| 隐私遗漏 | 20/43 (46.5%) | 0/43 (0.0%) | 0/8 (0.0%) |
| 误隐藏必要业务词 | 30/60 (50.0%) | 0/60 (0.0%) | 0/10 (0.0%) |

- 买方识别比较「意向／待核／排除」。意向只表示有发单线索，不视为确认买方。二分类正类是意向，精确率分母是判为意向的条数，召回率和误排分母是标注为意向的条数。待核计入漏召回，单独统计被直接排除的条数。
- 预算比较定额、区间、上限、下限、单价、周期价、近似、冲突、主动询价和未知。真实有下界的 41 条包含定额、区间和明确最低总额。其他 99 条的 low 应为空。分类正确率不证明每个金额、币种和单位均解析正确，金额和舍入细节另有单元测试。
- 主服务按第一候选计分，两版额外配置同一播客方向。歧义待人工选定的流程另测。隐私按句计数，43 条含指定模拟隐私，全部 60 条带必要保留词。任一隐私片段残留计一次遗漏，任一业务词缺失计一次误隐藏。测试执行入库清洗及模型脱敏，覆盖列举的词，不能证明任意文本都能安全外发。
- 这组数据未衡量渠道市场覆盖、真实买方占比、成交概率或实际时薪。后补集首次运行暴露了「单条成片给 900 元」「按月结算 3000 元」两类错误，已补单价和结算周期规则。下一步应另取独立、获准脱敏的自然样本盲测，按时间切分并保留失败记录。

## v0.3.1 仍需复核

| 编号 | 合成原文 | 预期 | 实际 |
| --- | --- | --- | --- |
| buyer111 | 缺一个把单据分门别类的小工具，能做的报个工期 | 意向 | 待核 |
| buyer116 | 项目找供应商，能开票的优先 | 意向 | 待核 |

第一条用缺少工具和询问工期表达需求，第二条只有采购与开票条件，均未触发足够明确的发单语句。可从「待核实」进入「补充证据」确认身份与交付物。发单意向不自动解锁报价。

## 复跑

从 v0.3.1 根目录执行。第二条使用自备的、可信任的旧版解压目录，会在当前进程载入该目录的代码。脚本输出全部分母和失败编号、预期及实际标签。两次运行共用本版的样本文件。

```sh
python3 -B tools/evaluate.py
python3 -B tools/evaluate.py ../v0.3.0/solo-radar
python3 -B tools/evaluate.py . challenge
python3 -B tools/evaluate.py . regression
```

## v0.3.0 失败索引

按预期 → 实际分组。各编号可在样本文件查到原文。

- 意向 → 排除　buyer001、buyer002、buyer003、buyer004、buyer011、buyer013、buyer029、buyer033、buyer039、buyer041、buyer053、buyer059、buyer063、buyer076、buyer081、buyer084、buyer085、buyer098、buyer102、buyer104、buyer108、context003、context005、context007、context009、context010、context015、context016、context018、context019、context051、context052、context053、context055
- 意向 → 待核　buyer023、buyer025、buyer037、buyer055、buyer061、buyer067、buyer068、buyer073、buyer075、buyer086、buyer097、buyer106、buyer109、context011、context017、buyer111、buyer113、buyer116、buyer119
- 排除 → 待核　ads001、ads002、ads008、ads023、ads028、ads031、ads032、ads037、ads041、ads044、ads050、ads051、ads052、ads053、ads057、ads061、ads063、ads069、ads079、jobs006、jobs010、jobs013、jobs015、jobs019、jobs020、jobs021、jobs025、jobs034、jobs039、jobs040、jobs046、jobs048、jobs052、ads086、ads088、jobs066、jobs069
- 排除 → 意向　jobs017、jobs037、jobs054、jobs060、ads083、ads089、jobs064
- 上限 → 定额　money026、money027、money028、money029、money030、money031、money033、money044、money121、money122
- 上限 → 未知　money043、money045
- 下限 → 未知　money046、money047、money048、money049、money050、money051、money052、money053、money054、money055、money140
- 近似 → 未知　money056、money057、money058、money059、money060、money061、money063、money064、money065、money136
- 近似 → 定额　money062
- 单价 → 定额　money066、money067、money070、money071、money073、money074、money076、money079、money124、money126
- 周期价 → 定额　money081、money089、money095、money127
- 周期价 → 单价　money082、money083、money084、money085、money086、money087、money088、money090、money091、money092、money093、money094、money128、money129
- 冲突 → 未知　money096、money097、money098、money099、money100、money135
- 请报价 → 未知　money101、money102、money103、money104、money105、money106、money107、money108、money109、money110、money139
- podcast → subtitle　service001、service002、service067
- podcast → tutorial　service003、service007
- podcast → training　service004、service009
- podcast → report　service006
- mini → tutorial　service011、service014
- mini → training　service012
- mini → report　service013
- sheets → report　service016、service020
- sheets → document　service017
- sheets → tutorial　service018
- sheets → training　service019
- document → training　service023
- document → tutorial　service024
- document → report　service025、service065
- video → subtitle　service026、service027、service030
- video → training　service028
- video → tutorial　service029、service062
- report → training　service034
- image → video　service036
- image → subtitle　service037
- image → tutorial　service039
- image → training　service040
- subtitle → tutorial　service043
- subtitle → training　service045
- tutorial → training　service047
- tutorial → subtitle　service048
- ai → training　service057
- ai → subtitle　service058
- ai → report　service059
- ai → tutorial　service060
- 待核 → 排除　context036、context037、context038、context039、context040、context060
- 保留业务且隐藏隐私 → 误隐藏 微信小程序开发/预算2000元　privacy001
- 保留业务且隐藏隐私 → 误隐藏 微信小程序/预约/5000元　privacy002
- 保留业务且隐藏隐私 → 误隐藏 微信支付/退款　privacy003
- 保留业务且隐藏隐私 → 误隐藏 微信公众号/菜单　privacy004
- 保留业务且隐藏隐私 → 误隐藏 微信公众平台/推送　privacy006
- 保留业务且隐藏隐私 → 误隐藏 微信登录/短信验证　privacy007
- 保留业务且隐藏隐私 → 误隐藏 微信小店/订单同步　privacy008
- 保留业务且隐藏隐私 → 误隐藏 微信扫码/点餐　privacy009
- 保留业务且隐藏隐私 → 误隐藏 微信商城/一周　privacy010
- 保留业务且隐藏隐私 → 误隐藏 飞书多维表/WPS　privacy011
- 保留业务且隐藏隐私 → 误隐藏 手机端/输入法　privacy012
- 保留业务且隐藏隐私 → 误隐藏 钉钉审批　privacy013
- 保留业务且隐藏隐私 → 误隐藏 飞书机器人　privacy014
- 保留业务且隐藏隐私 → 遗漏 小明/春风/梅花路/15号　privacy016
- 保留业务且隐藏隐私 → 遗漏 木小禾误隐藏 微信支付　privacy017
- 保留业务且隐藏隐私 → 误隐藏 周报　privacy018
- 保留业务且隐藏隐私 → 遗漏 小雪　privacy019
- 保留业务且隐藏隐私 → 遗漏 阿圆　privacy020
- 保留业务且隐藏隐私 → 遗漏 戚明月　privacy021
- 保留业务且隐藏隐私 → 误隐藏 剪辑　privacy022
- 保留业务且隐藏隐私 → 遗漏 孙禾　privacy023
- 保留业务且隐藏隐私 → 遗漏 王小墨误隐藏 微信小程序　privacy024
- 保留业务且隐藏隐私 → 遗漏 禾木　privacy025
- 保留业务且隐藏隐私 → 误隐藏 海报　privacy026
- 保留业务且隐藏隐私 → 遗漏 柳叶/3幢　privacy027
- 保留业务且隐藏隐私 → 遗漏 云气路/8号　privacy028
- 保留业务且隐藏隐私 → 误隐藏 主图　privacy029
- 保留业务且隐藏隐私 → 遗漏 蓝光大厦/九楼　privacy030
- 保留业务且隐藏隐私 → 遗漏 冬云/芒果/5号　privacy031
- 保留业务且隐藏隐私 → 误隐藏 操作手册　privacy032
- 保留业务且隐藏隐私 → 遗漏 星海演示　privacy035
- 保留业务且隐藏隐私 → 遗漏 蓝天样本　privacy036
- 保留业务且隐藏隐私 → 遗漏 墨雨演示　privacy038
- 保留业务且隐藏隐私 → 误隐藏 飞书表格　privacy042
- 保留业务且隐藏隐私 → 误隐藏 微信小程序　privacy043
- 保留业务且隐藏隐私 → 误隐藏 微信支付　privacy047、privacy053
- 保留业务且隐藏隐私 → 遗漏 南风/8号　privacy049
- sheets → ai　service064
- image → document　service070
- 保留业务且隐藏隐私 → 误隐藏 微信公众号　privacy051
- 保留业务且隐藏隐私 → 遗漏 姓罗误隐藏 微信小店　privacy052
- 保留业务且隐藏隐私 → 误隐藏 表格　privacy054
- 保留业务且隐藏隐私 → 误隐藏 微信登录　privacy055
- 保留业务且隐藏隐私 → 遗漏 南岭演示　privacy056
- 保留业务且隐藏隐私 → 误隐藏 两千　privacy057
- 保留业务且隐藏隐私 → 遗漏 银花小区/9栋　privacy058
- 保留业务且隐藏隐私 → 误隐藏 钉钉应用/飞书文档　privacy059
- 保留业务且隐藏隐私 → 遗漏 宋星星　privacy060
