"""Ephemeral browser test server. No credentials, personal data or real providers."""

import json
import os
import tempfile
from datetime import timedelta

from soloradar import httpd, network, vault
from soloradar.model import now
from soloradar.store import Store, dump


def fake(url, *, body=None, secret="", local=False, timeout=10):
    if body is None:
        assert not secret and not local
        assert url.startswith("https://list.example.test/")
        if "denied" in url:
            raise network.RemoteError("HTTP 403，请核对授权、访问限制或地址，已停止")
        if "feed" in url:
            return (
                "<feed><entry><title>想请人做订单汇总</title><published>"
                + now().isoformat()
                + "</published><link href='https://list.example.test/jobs/123'/></entry></feed>"
            )
        assert "q=podcast" in url

        def entry(i, h, name):
            return dict(
                headline=name,
                body="线上完成，整单预算 2400 元",
                link="/jobs/" + str(i),
                published_at=(now() - timedelta(hours=h)).isoformat(),
            )

        return dump(
            dict(
                data=dict(
                    jobs=[
                        entry(1, 4, "想找人做播客后期"),
                        entry(2, 5, "全职播客后期"),
                        entry(3, 102, "播客后期超时样本"),
                    ]
                )
            )
        )
    assert (local and not secret) or (
        url == "https://api.openai.com/v1/chat/completions" and secret.startswith("sim-")
    )
    assert len(body["messages"]) == 2
    msg = body["messages"][1]["content"]
    if msg == "OK":
        content = "OK"
    elif body["model"] == "bad-format":
        content = "invalid response"
    elif body["model"] == "timeout":
        raise network.RemoteError("连接超时")
    else:
        assert secret not in msg or not secret
        assert "人工备忘" not in msg and "13800000000" not in msg
        value = json.loads(msg)
        proof = "播客后期" if "播客后期" in msg else "订单"
        data = dict(
            summary="建议先确认素材和交付清单。",
            uncertainty="数量和格式需要买方确认。",
            evidence=[proof],
        )
        if "待问项" in value:
            data["questions"] = [dict(key="scope", text="请问要处理几期节目？")]
        if "candidates" in body["messages"][0]["content"]:
            data = dict(
                candidates=[
                    dict(
                        key="scope", evidence=["输出三份汇总表"], uncertainty="交期需再次确认吗？"
                    )
                ]
            )
        content = dump(data)
    return dump(dict(choices=[dict(message=dict(content=content), finish_reason="stop")]))


if __name__ == "__main__":
    for k in list(os.environ):
        if k.startswith("SOLORADAR_"):
            os.environ.pop(k)
    network.request = fake
    vault.KEYCHAIN = False
    with tempfile.TemporaryDirectory() as home, httpd.create(Store(home), 0) as server:
        print(server.url, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
