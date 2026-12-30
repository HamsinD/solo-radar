"""Reproduce a real 0.1.0 through 0.8.0 upgrade using only a trusted old source tree and synthetic data."""

import argparse
import hashlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

from soloradar import __version__, assistant, plugins, projects, settings
from soloradar.model import now
from soloradar.store import Store

SEED = """
import sys
sys.path.insert(0, sys.argv[1])
from soloradar import demo, store, __version__, projects
if __version__ not in ("0.1.0", "0.2.0", "0.3.0", "0.3.1", "0.4.0","0.5.0","0.6.0","0.7.0","0.7.1","0.8.0"):
    raise SystemExit("Use a trusted SoloRadar 0.1.0 through 0.8.0 source directory")
print(__version__)
db = store.Store(sys.argv[2], demo=True)
demo.seed(db)
with db.session(True) as tx:
    row = next(r for r in tx.all() if r["title"] == "三家门店的月报")
    projects.change(tx,dict(id=row["id"],v=row["v"],op="quoted"))
"""


def exercise(source, work, version):
    legacy = source / "demo.sqlite3"
    checksum = hashlib.sha256(legacy.read_bytes()).digest()
    work.mkdir()
    shutil.copyfile(legacy, work / "solo.sqlite3")
    db = Store(work)
    # Two reads around a settings-only edit must compare the same instant.
    # Work summaries carry a live asOf even when the project has already settled.
    with db.session(True) as tx, patch("soloradar.worklog.now", return_value=now()):
        data = projects.dashboard(tx)
        rows = {r["id"]: tx.history(r["id"]) for r in data["items"]}
        assert len(rows) == 12
        assert data["stats"]["total"]["net"] == 5100
        assert data["calibration"]["sheets"]["n"] == 3
        old = next(r for r in data["items"] if r["title"] == "三家门店的月报")
        assert old["analysis"]["ready"] == (version != "0.1.0")
        assert ("verdicts" in old["facts"]) == (version != "0.1.0")
        assert assistant.public(tx)["provider"] == "offline"
        assert settings.read(tx)["v"] == 0
        settings.change(
            tx,
            dict(v=0, op="service", value=dict(name="演示新服务", words=["月报"])),
            plugins.REGISTRY,
        )
        settings.change(
            tx, dict(v=1, op="switch-service", key="report", enabled=False), plugins.REGISTRY
        )
        assistant.save(tx, dict(v=0, provider="ollama", features=["risk"]))
        updated = projects.dashboard(tx)
        assert updated["items"] == data["items"]
        assert updated["stats"] == data["stats"]
        assert len(rows[old["id"]]) == 4 and len(old["quotes"]) == 1

        def edit(row, op, **fields):
            return projects.change(tx, dict(id=row["id"], v=row["v"], op=op, **fields))

        tagged = edit(old, "facts", facts=dict(old["facts"], niche="月末"))
        assert tagged["plan"] == old["plan"] and tagged["quotes"] == old["quotes"]
        try:
            edit(tagged, "quoted", reason="历史已发")
        except ValueError as exc:
            assert "相同版本" in str(exc)
        else:
            raise AssertionError("duplicate quote accepted")
        won = edit(tagged, "won", quote=1, amount=2600, reason="演示接受第一版")
        edit(
            won,
            "settled",
            amount=2600,
            fee=10,
            cost=30,
            production=4,
            acquisition=0.5,
            meeting=0.5,
            rework=1,
            on=now().date().isoformat(),
            reason="合成收款",
        )
    with db.session() as tx:
        new = projects.dashboard(tx)
        for key, events in rows.items():
            assert tx.history(key)[3 if key == old["id"] else 0 :] == events
        assert new["stats"]["total"]["net"] == 7410 and new["stats"]["total"]["settled"] == 4
        assert new["calibration"]["report"]["n"] == 1
        assert tx.con.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert hashlib.sha256(legacy.read_bytes()).digest() == checksum
    print(
        f"PASS {version} → {__version__} | 12 projects |",
        sum(map(len, rows.values())),
        "unchanged revisions | net 5100 → 7410",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "previous", type=Path, help="Trusted extracted 0.1.0 through 0.8.0 source directory"
    )
    args = parser.parse_args()
    if not (args.previous / "soloradar" / "demo.py").is_file():
        parser.error("Provide an extracted SoloRadar 0.1.0 through 0.8.0 source directory")
    if not __debug__:
        parser.error("Do not disable assertions")
    with tempfile.TemporaryDirectory() as d:
        root = Path(d)
        legacy = root / "old"
        version = subprocess.check_output(
            [sys.executable, "-I", "-B", "-c", SEED, str(args.previous.resolve()), str(legacy)],
            text=True,
            cwd=d,
        ).strip()
        exercise(legacy, root / "new", version)


if __name__ == "__main__":
    main()
