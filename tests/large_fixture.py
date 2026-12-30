"""CLI helper for the browser benchmark. Only run with a trusted unpacked source."""

import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(sys.argv[1]).resolve()))
from threading import Thread

from soloradar import __version__, httpd, projects
from soloradar.model import DEFAULT
from soloradar.store import Store

n = int(sys.argv[2])
english = os.getenv("SOLO_LANG") == "en"
with tempfile.TemporaryDirectory(prefix="solo-scale-") as home:
    store = Store(home, demo=True)
    with store.session(True) as tx:
        tx.configure(
            dict(
                DEFAULT,
                skills={
                    "sheets": dict(
                        status="已实测", tools="Python", sample="合成门店测试表，需逐列对照"
                    )
                },
            )
        )
        for i in range(n):
            # Use the shared 0.3.0 row shape, so both servers start with the same legacy inputs.
            text = (
                "找人做 Excel 对账工具，需要按月核对门店流水，"
                if i % 3
                else "求制作视频剪辑，需要输出两套版本，"
            ) + f"整单预算{2000 + i % 600}元，验收看样本。批号 {i}。"
            if english:
                text = (
                    "We need an Excel reconciliation script for monthly store orders. "
                    if i % 3
                    else "Please edit video footage and deliver two versions. "
                ) + f"Total project budget CNY {2000 + i % 600}. Batch {i}."
            row = projects.new(
                dict(
                    title=f"Order review {i:05}" if english else f"门店任务 {i:05}",
                    text=text
                    + ((" Blue wind chime" if english else "蓝色风铃") if i == 1 else ""),
                    source=f"Source {i % 6}" if english else f"渠道 {i % 6}",
                )
            )
            row["id"] = f"{i + 1:016x}"
            tx.add(row, str(i))
    with httpd.create(store, 0) as server:
        t = Thread(target=server.serve_forever, daemon=True)
        t.start()
        print(server.url, __version__, flush=True)
        sys.stdin.readline()
        server.shutdown()
        t.join()
