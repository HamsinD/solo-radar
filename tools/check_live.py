"""Opt-in integration probe. Never reads a profile or takes project input."""

import argparse
import json
import platform
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from soloradar import __version__, assistant, httpd, plugins
from soloradar.model import require
from soloradar.store import Store

SYNTHETIC = "想找人做 Excel 对账，整单预算 3000 元。"
BUILT_INS = ("v2ex", "eleduck", "zbj", "github")
METRICS = (
    "source",
    "cutoff",
    "hours",
    "status",
    "read",
    "outside",
    "invalid",
    "filtered",
    "found",
    "message",
)


def probe_model(db, model, port):
    """Use only an explicitly selected, preinstalled local model, with no secret."""
    base = f"http://127.0.0.1:{port}/v1"
    cfg = dict(provider="ollama", base=base, model=model, features=["buyer"], storage="none")
    httpd.dispatch(db, "/api/ai-config", dict(cfg, v=0))
    ping = assistant.test(db, dict(v=1, consent=True))
    if not ping["ok"]:
        return {"ping": False, "advice": "skipped", "status": ping["message"]}
    view = assistant.assist(db, {"text": SYNTHETIC})["preview"]
    require(view["loopback"] and view["base"] == base, "本机地址不一致，已停止")
    result = assistant.assist(db, dict(text=SYNTHETIC, confirm=view["token"]))
    return {"ping": True, "advice": result["mode"], "status": result["status"]}


def check(channels=(), model=None, port=11434):
    require(all(k in BUILT_INS for k in channels), "仅支持固定的公开渠道")
    summary = dict(
        version=__version__,
        system=platform.system(),
        python=platform.python_version(),
        channels=[],
        ollama=None,
    )
    with TemporaryDirectory(prefix="solo-probe-") as home:
        db = Store(home)
        summary["offline"] = assistant.assist(db, {"text": SYNTHETIC})["mode"]
        if channels:
            rows = plugins.pull(db, list(channels), dry=True)
            summary["channels"] = [{k: row[k] for k in METRICS} for row in rows]
        if model:
            summary["ollama"] = probe_model(db, model, port)
        with db.session() as tx:
            require(not tx.all(), "只读检查失败")
    return summary


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--channels",
        nargs="+",
        choices=BUILT_INS,
        default=[],
        help="Explicitly request one public page per selected channel, without importing.",
    )
    parser.add_argument(
        "--ollama-model",
        help="Send only a synthetic example to an installed offline model on 127.0.0.1.",
    )
    parser.add_argument("--port", type=int, default=11434, help="Ollama loopback port")
    opts = parser.parse_args(argv)
    try:
        summary = check(opts.channels, opts.ollama_model, opts.port)
    except ValueError as e:
        parser.error(str(e))
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    missing = any(row["status"] == "未覆盖" for row in summary["channels"])
    if missing or (summary["ollama"] and summary["ollama"]["advice"] != "model"):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
