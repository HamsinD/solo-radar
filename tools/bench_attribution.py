"""Time the attribution query and aggregation separately from fixture setup and HTTP."""

import json
import statistics
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from soloradar import attribution, settings
from soloradar.store import Store


def run():
    if not __debug__:
        raise ValueError("Keep assertions enabled")
    paid = dict(
        amount=1800, cost=40, fee=10, production=4, acquisition=0.5, meeting=0.5, rework=1
    )
    items = []
    with tempfile.TemporaryDirectory() as tmp:
        db = Store(tmp, demo=True)
        plans = [
            settings.strategy(dict(name="周报" + str(i), include=["对账", "合并"]), str(i))
            for i in range(5)
        ]
        with db.session(True) as tx:
            tx.put("extra", {"表格委托": 250})
            for i in range(10000):
                pid = str(i)
                row = dict(id=pid, source="表格委托")
                if i % 4 == 0:
                    row.update(sale=dict(amount=1800), paid=paid)
                items.append(row)
                tx.con.execute(
                    "INSERT INTO leads(id,fingerprint,doc) VALUES(?,?,?)", (pid, pid, "{}")
                )
                for j in range(3):
                    attribution.record(
                        tx,
                        pid,
                        j == 0,
                        "协助" if j else row["source"],
                        plan=plans[(i + j) % len(plans)],
                        body="需要对账合并",
                    )
        timings = []
        with db.session() as tx:
            for _ in range(5):
                start = time.perf_counter()
                report = attribution.report(tx, items)
                timings.append(round((time.perf_counter() - start) * 1000, 2))
                assert report["events"] == 30000 and not report["unknown"]
                for axis in ("channels", "plans", "terms"):
                    for key, total in (
                        ("count", 10000),
                        ("settled", 2500),
                        ("net", 3950000),
                        ("hours", 15000),
                        ("extra", 250),
                    ):
                        assert sum(g[key] for g in report[axis]) == total, (key, axis)
    return dict(
        events=30000,
        unique=10000,
        paid=2500,
        net=3950000,
        runsMs=timings,
        medianMs=statistics.median(timings),
    )


if __name__ == "__main__":
    print(json.dumps(run()))
