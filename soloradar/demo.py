"""Entirely fictional. Uses exactly the same state transitions as a normal session."""

from datetime import timedelta

from . import attribution, settings
from .decision import base_plan
from .model import now
from .projects import add, change, dashboard


def seed(store, lang="zh"):
    from .localization import label

    tr = label if lang == "en" else str
    if not store.demo:
        raise ValueError("合成数据仅能写入演示库")
    store.demo_language = lang
    today = now().date()
    with store.session(True) as tx:
        if tx.all():
            return
        p = tx.configure(
            dict(
                v=0,
                skills={
                    "sheets": dict(status="已实测", sample=tr("演示两表合并，异常流水单列")),
                    "report": dict(status="已实测", sample=tr("演示月报，三项指标与账本一致")),
                    "document": dict(
                        status="已实测", sample=tr("文字型订单 PDF 抽取 20 行，未测手写页")
                    ),
                    "video": {},
                    "mini": {},
                    "subtitle": {},
                },
            )
        )

        if lang == "en":
            for skill in p["skills"].values():
                skill["tools"] = tr(skill["tools"])
            tx.put("profile", p)
        example = settings.strategy(
            dict(
                name=tr("演示 · 表格与字幕"),
                include=["reconcil", "Excel", "subtitle"]
                if lang == "en"
                else ["对账", "Excel", "字幕"],
            ),
            "demo",
        )

        def item(title, text, source="朋友推荐", minutes=40):
            title, text, source = tr(title), tr(text), tr(source)
            synthetic = source == tr("公开社区") and any(
                w.lower() in text.lower() for w in example["include"]
            )
            row, created = add(
                tx,
                dict(
                    title=title,
                    text=text,
                    source=source,
                    published=(now() - timedelta(minutes=minutes)).isoformat(),
                ),
                source_fields={} if synthetic else None,
            )
            if synthetic:
                attribution.record(
                    tx,
                    row["id"],
                    created,
                    source,
                    source_key="demo",
                    plan=example,
                    body=text,
                    batch=tr("合成演示"),
                )
                if "对账" in text or "reconcil" in text:
                    attribution.record(
                        tx,
                        row["id"],
                        False,
                        tr("行业社群"),
                        source_key="demo2",
                        plan=example,
                        body=text,
                        batch=tr("演示重复命中"),
                    )
            return row

        def act(row, op, **x):
            return change(tx, dict(id=row["id"], v=row["v"], op=op, **x))

        def proposal(r, sid, price):
            r = act(
                r,
                "facts",
                facts=dict(
                    role="买方",
                    verdicts=dict(accept="已约定", rights="已授权", pilot="通过"),
                    buyer=tr("演示委托方明确发单"),
                    service=sid,
                    budget=dict(kind="定额", low=price, proof=tr("模拟确认包干价")),
                    scope=tr("两份文件，三天交付"),
                    accept=tr("合计一致，含一轮修改"),
                    rights=tr("确认可用合成样表"),
                    pilot=tr("样表试做通过"),
                    cost=tr("本地制作，已测时"),
                ),
            )
            plan = dict(base_plan(sid, p, {}), price=price, basis=tr("约定范围，样本计时推算"))
            return act(r, "plan", plan=plan)

        for i, title in enumerate(("餐饮流水对账", "工作室订单合并", "快闪店库存对账")):
            price = (1800, 2400, 1600)[i]
            r = proposal(
                item(
                    title,
                    f"需要 Excel 表格对账，{title}，预算{price}元。",
                    ("转介绍", "转介绍", "公开社区")[i],
                ),
                "sheets",
                price,
            )
            r = act(r, "replied", reason=tr("确认范围"))
            r = act(r, "quoted")
            r = act(r, "won", quote=1, amount=price, reason=tr("演示接受第一版"))
            act(
                r,
                "settled",
                production=(3.5, 4.5, 4)[i],
                cost=40,
                acquisition=0.5,
                meeting=0.5,
                fee=10,
                rework=0.5,
                amount=price,
                on=(today - timedelta(days=i + 2)).isoformat(),
                reason=tr("合成收款"),
            )
        r = item("双语访谈校对", "求字幕校对，按条计价。", "公开社区")
        r = act(r, "contacted")
        act(r, "lost", loss="价格不合")
        r = item("门店周报图表", "想找人做门店周报，报价 900 元以内。", "行业社群")
        r = item("轻食预约工具", "需要预约小程序，每月有新菜单。", "公开社区")
        act(r, "contacted")
        item("剪辑服务推广", "专业接单，承接短视频剪辑和后期。", "公开社区")
        item("素材交付方式待核", "视频剪辑，8 段素材，竖屏导出。", "网页收藏")
        item("访谈字幕与时码", "求字幕校对，每条 280 元，希望长期合作。", "行业社群")
        proposal(
            item("三家门店的月报", "需要一份月报，整单预算 2600 元，已备样表。", "转介绍"),
            "report",
            2600,
        )
        item(
            "合同字段批量提取",
            "有偿找人从 30 份 PDF 提取合同日期，三天内交付，预算 1200 至 1800 元。",
            "公开社区",
            80,
        )
        item(
            "连锁门店订单对账",
            "需要合并 12 份 Excel，每周按门店对账。现有订单表和退款表，首期预算 2,000 至 2,600 元，希望周五前交付。",
            "转介绍",
            12,
        )
        assert len(dashboard(tx)["items"]) == 12
