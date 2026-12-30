"""Shared UI and CLI operations. Preview never changes settings or project data."""

from . import corrections, packs, settings
from .model import mapping, require


def handle(tx, x, *, write=False):
    task = mapping(x).get("task")
    if task == "pack":
        if write:
            require(x.get("op") in ("import", "undo"), "请选择导入或回退")
            return packs.apply(tx, x)
        return packs.preview(tx, x)
    if task == "rule":
        return corrections.change(tx, x) if write else corrections.preview(tx, x)
    require(not write and task == "list", "请选择查看、预览或确认")
    opts = settings.read(tx)
    last = tx.meta("lastPack")
    if last:
        last = dict(
            last,
            labels=[
                opts[group].get(key, {}).get("name", "已移除") for group, key, _ in last["added"]
            ],
        )
    return dict(
        v=opts["v"],
        examples=packs.EXAMPLES,
        latest=last,
        hints=corrections.entries(tx),
        vocabulary=packs.VOCAB,
        services={k: r["name"] for k, r in opts["services"].items()},
        plans={k: r["name"] for k, r in opts["plans"].items()},
    )
