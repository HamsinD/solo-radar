"""Offline example for a reviewed source. Run: python3 -B -m examples.source_plugin"""

import json

from soloradar.model import require
from soloradar.plugins.contract import check_sample
from soloradar.plugins.types import Source, denied


def read(fetch):
    doc = json.loads(fetch("/jobs"))
    require(not denied(doc) and isinstance(doc.get("jobs"), list), "来源受限或结构已改变")
    for item in doc["jobs"]:
        if not isinstance(item, dict):
            yield {}
            continue
        yield dict(
            url=item.get("link"),
            title=item.get("title"),
            published=item.get("created_at"),
            text=item.get("summary") or "",
        )


SOURCE = Source(
    key="example",
    name="公开委托示例",
    host="source.example.test",
    pattern=r"https://source\.example\.test/jobs/[0-9]+",
    read=read,
    note="公开委托第一页，不含私信与登录后内容",
    api_version=1,
)

SAMPLE = json.dumps(
    {
        "jobs": [
            {
                "link": "https://source.example.test/jobs/7",
                "title": "求做门店对账工具",
                "created_at": "2026-01-01T09:00:00+08:00",
            }
        ]
    }
)


if __name__ == "__main__":
    print(json.dumps(check_sample(SOURCE, SAMPLE)))
