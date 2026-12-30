"""Version 1 data-only sector bundles. No free prose, links, credentials or skill claims."""

import hashlib
import json
import re
from pathlib import Path

from . import settings
from .model import mapping, require, stamp
from .store import check_version, dump

EXAMPLES = {"sheets": "表格自动化", "image": "电商图片", "video": "短视频剪辑"}
EN_EXAMPLES = {
    "sheets-en": "Spreadsheet automation",
    "image-en": "Product images",
    "video-en": "Video editing",
}
ROOT = Path(__file__).resolve().parent.parent / "examples" / "industry"
FIELDS = {
    "services": (
        "name",
        "words",
        "support",
        "exclusions",
        "priority",
        "production",
        "rework",
        "cost",
    ),
    "plans": (
        "name",
        "include",
        "exclude",
        "mode",
        "hours",
        "minimum",
        "maximum",
        "priced",
        "language",
    ),
}
# Match the whole term as a sequence of public vocabulary items. Unknown text stays local.
VOCAB = """
业务 自动化 表格 报表 脚本 对账 核对 流水 订单 导出 数据 清洗 汇总 合并 拆分 透视 转换
automation spreadsheet reconciliation data cleanup merge orders payments briefs requests editing video short clips reels
product images photos background removal resize image batch retouch cuts captions footage job closed employment
PDF CSV Excel WPS Python SQL AI OCR API BI PowerQuery 表单 财务 票据 台账 自动 处理
电商 图片 商品 主图 白底图 白底 图 修图 去底 批量 抠图 调色 美化 详情页 设计 素材 轮播图
视频 短视频 剪辑 口播 粗剪 精剪 成片 转场 动画 宣传片 录屏 制作 交付 片头 后期 播客 降噪
配音 音频 配乐 字幕 多语言 双语 翻译 中英 版本 转写 校对 访谈 教程 培训 操作 课件 文档
文字 提取 结构化 表单识别 材料 帮助中心 周报 月报 看板 图表 可视化 门店 报告 生成 统计
开发 软件 应用 小程序 公众号 支付 微信 预约 机器人 客服 助手 工作流 管理 系统 知识库 网站
定制 需求 项目 外包 外协 专项 专用 方向 服务 策略 搜索 合作 模板 整单 预算 明确 询价 手动
委托 新增 导入 求职 全职 招聘 兼职 驻场 远程 线上 不限 坐班 到岗 接单 广告 已结单 结单 中文 英文
标准 版 组 优先 基础 进阶 轻量 专业 通用 扩展 公开 分析 新 旧 类 与 和 及 化 代做 有偿
""".split()


def public_word(value, *, name=False):
    require(isinstance(value, str) and 1 <= len(value) <= 32, "仅接受 1–32 字的公开行业词")
    if name and "导入" in value:
        prefix, _, suffix = value.rpartition("导入")
        if prefix and suffix.isascii() and suffix.isdigit() and 1 <= len(suffix) <= 2:
            value = prefix
    # Dynamic programming bounds ambiguous overlapping tokens even on hostile input.
    ends = {0}
    for i in range(len(value)):
        if i in ends:
            for word in VOCAB:
                if value[i : i + len(word)].lower() == word.lower():
                    ends.add(i + len(word))
            if i and value[i] == " " and i + 1 < len(value) and value[i - 1] != " ":
                ends.add(i + 1)
    require(len(value) in ends, "包含公开词表以外的内容。请改用通用行业词，私人配置请留在本机。")


def signature(obj):
    return hashlib.sha256(
        json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False).encode()
    ).hexdigest()


def validate(raw):
    p = mapping(raw)
    require(
        set(p) == {"kind", "version", *FIELDS}
        and p["kind"] == "solo-radar"
        and type(p["version"]) is int
        and p["version"] == 1,
        "仅兼容 SoloRadar 版本 1 的纯数据行业包",
    )
    require(len(dump(p).encode()) <= 48000, "行业包超过 48 KB")
    result = dict(kind="solo-radar", version=1)
    for group, keys in FIELDS.items():
        rows = p[group]
        require(isinstance(rows, list) and len(rows) <= 12, "每类最多 12 项")
        result[group] = []
        names = set()
        for raw_item in rows:
            item = mapping(raw_item)
            require(set(item) <= set(keys), "不允许地址、脚本、凭据、自由文本或未知字段")
            public_word(item.get("name"), name=True)
            require(item["name"].casefold() not in names, "包内名称重复")
            names.add(item["name"].casefold())
            for k in ("words", "support", "exclusions", "include", "exclude"):
                words = item.get(k, [])
                require(isinstance(words, list) and len(words) <= 24, "请提供最多 24 个公开词")
                for word in words:
                    public_word(word)
            for k in ("production", "rework", "cost", "priority", "minimum", "maximum", "hours"):
                if k in item:
                    require(type(item[k]) in (float, int), "请使用数字参数")
            build = settings.service if group == "services" else settings.strategy
            out = build(item, "")
            result[group].append({k: out[k] for k in keys})
    require(result["services"] or result["plans"], "请至少选择一个方向或策略")
    require(len(dump(result).encode()) <= 48000, "补全默认值后超过 48 KB，请拆分配置")
    return result


def export(opts, x):
    pack = dict(kind="solo-radar", version=1)
    for group, keys in FIELDS.items():
        ids = x.get(group, [])
        require(
            isinstance(ids, list)
            and len(ids) <= 12
            and all(isinstance(k, str) and k in opts[group] for k in ids),
            "仅支持选择本机的自定义方向与策略",
        )
        pack[group] = [{k: opts[group][i][k] for k in keys if k in opts[group][i]} for i in ids]
    return validate(pack)


def differences(group, old, row):
    """Only show fields admitted by v1. Do not echo private local terms."""
    fields = []
    for key in FIELDS[group]:
        if key == "name":
            continue
        previous = old.get(key) if old else None
        hidden = False
        if isinstance(previous, list):
            try:
                for word in previous:
                    public_word(word)
            except ValueError:
                hidden = True
        fields.append(
            dict(
                field=key,
                before=None if hidden else previous,
                hidden=hidden,
                after=row[key],
                changed=previous != row[key],
            )
        )
    return fields


def preview(tx, x):
    opts = settings.read(tx)
    if x.get("export") is True:
        return dict(pack=export(opts, x))
    if "example" in x:
        key = x["example"]
        require(
            isinstance(key, str) and (key in EXAMPLES or key in EN_EXAMPLES), "请选择内置示例"
        )
        raw = json.loads((ROOT / (key + ".json")).read_text(encoding="utf8"))
    else:
        raw = x.get("pack")
    pack = validate(raw)
    mode = x.get("mode", "skip")
    require(mode in ("rename", "skip"), "请选择跳过或另存")
    choices = mapping(x.get("choices", {}))
    require(all(v in ("rename", "skip") for v in choices.values()), "仅允许保留本机并跳过或另存")
    conflicts = set()
    result = []
    summary = {}
    for group, get in [("services", settings.catalog), ("plans", settings.plans)]:
        counts = dict(new=0, renamed=0, skipped=0)
        summary[group] = counts
        original = {v["name"].casefold(): v for v in get(opts).values()}
        # Allocate aliases only after reserving every incoming original name.
        occupied = set(original) | {r["name"].casefold() for r in pack[group]}
        remaining = 40 - len(opts[group])
        for index, row in enumerate(pack[group]):
            name = row["name"]
            key = f"{group}:{index}"
            old = original.get(name.casefold())
            if old:
                conflicts.add(key)
                name = ""
                if choices.get(key, mode) == "rename":
                    for n in range(1, 100):
                        alias = (
                            re.sub(r"(?<=.)导入[0-9]{1,2}$", "", row["name"]) + "导入" + str(n)
                        )
                        require(len(alias) <= 32, "名称过长无法另存，请改用跳过或缩短包内名称")
                        if alias.casefold() not in occupied:
                            name = alias
                            break
                    require(name, "请先整理重复名称")
            if name:
                remaining -= 1
                occupied.add(name.casefold())
            action = "new" if not old else "renamed" if name else "skipped"
            counts[action] += 1
            result.append(
                dict(
                    group=group,
                    index=index,
                    original=row["name"],
                    name=name,
                    key=key,
                    action=action,
                    conflict=bool(old),
                    fields=differences(group, old, row),
                )
            )
        require(remaining >= 0, "本机自定义配置最多 40 项，请先整理后再导入")
    require(choices.keys() <= conflicts, "重名项已变化，请重新预览")
    data = dict(pack=pack, items=result, v=opts["v"], mode=mode, choices=choices, summary=summary)
    return dict(data, token=signature(data))


def apply(tx, x):
    opts = settings.read(tx)
    check_version(opts["v"], x.get("v"))
    if x.get("op") == "undo":
        history = tx.meta("lastPack")
        require(history and history["token"] == x.get("token"), "请重新确认上一次导入")
        for group, key, signature_before in history["added"]:
            row = opts[group].get(key)
            require(
                row and signature(row) == signature_before,
                "导入后配置已编辑或删除，为保护改动请逐项停用或删除",
            )
        paused = 0
        for group, key, _ in history["added"]:
            op = "remove-" + group[:-1]
            try:
                settings.change(tx, dict(op=op, key=key, v=settings.read(tx)["v"]), {})
            except ValueError as exc:
                if group != "services" or "仍引用" not in str(exc):
                    raise
                settings.change(
                    tx,
                    dict(op="switch-service", key=key, enabled=False, v=settings.read(tx)["v"]),
                    {},
                )
                paused += 1
        tx.put("lastPack", None)
        return dict(
            v=settings.read(tx)["v"], removed=len(history["added"]) - paused, paused=paused
        )
    data = preview(tx, x)
    require(data.get("token") and data["token"] == x.get("token"), "内容已变，请重新预览")
    added = []
    for row in data["items"]:
        if not row["name"]:
            continue
        group = row["group"]
        value = dict(data["pack"][group][row["index"]], name=row["name"])
        new = settings.change(tx, dict(op=group[:-1], value=value, v=settings.read(tx)["v"]), {})
        saved = settings.read(tx)[group][new["id"]]
        added.append([group, new["id"], signature(saved)])
    require(added, "没有可新增的项目")
    current = settings.read(tx)
    current["selected"] = opts["selected"]
    tx.put("radar", current)
    tx.put(
        "lastPack", dict(token=data["token"], at=stamp(), added=added, summary=data["summary"])
    )
    return dict(v=current["v"], added=len(added), summary=data["summary"])
