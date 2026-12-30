"""SoloRadar CLI. Local UTF-8 JSON commands, CSV ledger export and interactive server."""

import argparse
import json
import sys
import webbrowser
from contextlib import nullcontext
from pathlib import Path
from tempfile import TemporaryDirectory

# Direct source launches may use an older system Python. Exit before importing
# modules that rely on the standard library features added in 3.11.
if sys.version_info < (3, 11):  # noqa: UP036
    raise SystemExit("SoloRadar requires Python 3.11 or newer. 需要 Python 3.11 或更新版本。")

from . import __version__, assistant, demo, plugins, projects, settings, templates
from .httpd import create, dispatch
from .store import HOME, Store, dump


def run(store, args):
    action = args.action
    if action == "offer":
        path = "/api/offer-review" if args.check_terms else "/api/offer"
        return dispatch(store, path, json.load(sys.stdin))
    if action in ("earnings", "settlements"):
        mode = "csv" if action == "settlements" else "compare"
        return dispatch(store, "/api/earnings", dict(mode=mode))
    if action == "privacy":
        return dispatch(store, "/api/privacy", dict(after=args.after, end=args.end))
    if action == "template":
        # Preserve raw JSON for duplicate-key validation. Never accept an operation from stdin.
        request = dict(op="preview", key=args.example or "")
        if not args.example:
            request["content"] = sys.stdin.read(templates.LIMIT + 1)
        with store.session() as tx:
            return templates.view(
                tx, dict(request, v=settings.read(tx)["v"]), getattr(args, "lang", "zh")
            )
    if action == "assist":
        request = dict(task=args.task, confirm=args.confirm)
        if args.task == "extract":
            request.update(source=args.source)
        if args.id:
            request.update(id=args.id)
        elif args.task != "review":
            request.update(text=sys.stdin.read(8001))
        if args.scope:
            if not args.id and args.task != "review":
                raise ValueError("自选范围请指定本机项目编号或复盘任务")
            request["scope"] = json.load(sys.stdin)
        return assistant.assist(store, request, getattr(args, "lang", "zh"))
    if action in ("ai-status", "ai-config"):
        with store.session(action == "ai-config") as tx:
            if action == "ai-status":
                return assistant.public(tx)
            conf = json.load(sys.stdin)
            if conf.get("storage") == "session" or conf.get("secret"):
                raise ValueError("命令行请使用独立环境变量，勿在配置中附密钥")
            return assistant.save(tx, conf)
    if action == "ai-test":
        with store.session() as tx:
            version = assistant.read(tx)["v"]
        return assistant.test(store, dict(v=version, consent=args.confirm))
    if action == "pull":
        return plugins.pull(store, args.channels, dry=args.dry)
    if action in ("channels", "settings"):
        with store.session() as tx:
            opts = settings.read(tx)
            return plugins.describe(opts) if action == "channels" else settings.public(opts)
    if action in ("library", "library-save"):
        from . import library

        request = json.load(sys.stdin)
        writing = action == "library-save"
        with store.session(writing) as tx:
            return library.handle(tx, request, write=writing)
    if action == "trace":
        from . import attribution

        with store.session() as tx:
            return attribution.trace(tx, dict(id=args.id, offset=args.offset))
    if action == "set":
        with store.session(True) as tx:
            return settings.change(tx, json.load(sys.stdin), plugins.REGISTRY)
    if action == "plan-preview":
        plan = json.load(sys.stdin)
        return plugins.preview_plan(store, plan["value"] if plan.get("op") == "plan" else plan)
    if action == "source-test":
        return plugins.check_source(store, json.load(sys.stdin))
    if action == "import":
        path = Path(args.file)
        with store.session(True) as tx:
            return plugins.ingest(
                tx, path.read_text(encoding="utf-8-sig"), path.suffix[1:].lower()
            )
    if action in ("add", "analyze"):
        data = dict(
            text=args.text or sys.stdin.read(8001),
            title=args.title,
            source=args.source
            or ("Manual entry" if getattr(args, "lang", "zh") == "en" else "手动录入"),
            url=args.url,
        )
        if action == "analyze" and args.preview:
            return dispatch(store, "/api/preview", data)
        with store.session(action == "add") as tx:
            if action == "analyze":
                return projects.preview(tx, data)
            r, created = projects.add(tx, data)
            return dict(projects.enriched(r, *tx.context()), created_new=created)
    with store.session(action in ("configure", "change")) as tx:
        if action == "configure":
            return tx.configure(json.load(sys.stdin))
        if action == "change":
            return projects.change(tx, json.load(sys.stdin))
        if action == "profile":
            return dict(
                profile=tx.meta("profile", settings.DEFAULT),
                services=settings.catalog(settings.read(tx)),
            )
        if action == "show":
            return projects.enriched(tx.one(args.id), *tx.context())
        if action == "history":
            return tx.history(args.id)
        data = projects.dashboard(tx)
        if action == "review":
            return dict(
                data["stats"], calibration=data["calibration"], abilities=data["abilities"]
            )

        def short(r):
            if getattr(args, "lang", "zh") == "en":
                from .localization import project

                r = project(r)
            a = r["analysis"]
            return dict(
                id=r["id"],
                v=r["v"],
                title=r["title"],
                source=r["source"],
                stage=r["stage"],
                lane=a["lane"],
                budget=a["budget"],
                service=a["name"],
                why=a["reasons"],
                sample_verified=a["validated"],
                recent=a["recent"],
                stale=a["stale"],
                confirmed=a["confirmed"],
                ready=a["ready"],
                quoteStatus=a["quoteStatus"],
                reviewable=a["reviewable"],
                ambiguous=a["ambiguous"],
                missing=a["missing"],
                draft=a["draft"],
                rank=a["rank"],
                robust=a["robust"],
            )

        return [
            short(r)
            for r in sorted(data["items"], key=lambda r: -r["analysis"]["rank"])
            if action == "list" or r["analysis"]["lane"] == "优先询问"
            if not getattr(args, "recommended", False)
            or (r["analysis"]["robust"] and r["stage"] != "quoted")
        ]


def main():
    from .localization import label

    # Read the language before argparse handles --help. Never inspect a value of --text.
    locale = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
    locale.add_argument("--lang", choices=("zh", "en"), default="zh")
    language = locale.parse_known_args()[0].lang

    def title(key):
        return label(key) if language == "en" else key

    parser = argparse.ArgumentParser(
        prog="soloradar", description=title("SoloRadar · 个人接单决策工作台")
    )
    parser.add_argument("--version", action="version", version=f"SoloRadar {__version__}")
    parser.add_argument(
        "--home", type=Path, default=HOME, help=title("个人库目录，默认源码根目录内的 .local")
    )
    sub = parser.add_subparsers(required=True, dest="action")
    for action in ("demo", "serve"):
        p = sub.add_parser(action)
        p.add_argument("--open", action="store_true")
        p.add_argument("--port", type=int, default=None)
    for action in ("analyze", "add"):
        p = sub.add_parser(action)
        p.add_argument("--text")
        p.add_argument("--title", default="", help=title("指定脱敏标题，留空自动提取"))
        if action == "analyze":
            p.add_argument(
                "--preview", action="store_true", help=title("附录入预览与脱敏处数，不保存")
            )
        p.add_argument("--url", default="")
        p.add_argument("--source")
    for action in (
        "profile",
        "configure",
        "change",
        "channels",
        "ai-status",
        "ai-config",
        "settings",
        "set",
        "library",
        "library-save",
        "source-test",
        "plan-preview",
        "ask",
        "review",
    ):
        sub.add_parser(action)
    quote = sub.add_parser("offer", help=title("标准输入 JSON 预览客户报价或试算增项，不登记"))
    quote.add_argument(
        "--check-terms",
        action="store_true",
        help=title("分列客户稿和交期冲突提示，仅用于内部核对"),
    )
    sub.add_parser("earnings", help=title("比较已结算项目的报价预估与实际收益"))
    sub.add_parser("settlements", help=title("向标准输出写入 UTF-8 BOM 脱敏结算 CSV"))
    p = sub.add_parser("privacy", help=title("检查最多 100 个历史版本，不输出命中原文"))
    p.add_argument("--after", type=int, default=0, help=title("上一页的 after 游标"))
    p.add_argument("--end", type=int, help=title("首页返回的 end 截止游标"))
    p = sub.add_parser(
        "template", help=title("离线预演渠道示例，省略示例时从标准输入读取模板 JSON")
    )
    p.add_argument("example", nargs="?", choices=tuple(templates.EXAMPLES), default=None)
    sub.add_parser("list").add_argument(
        "--recommended", action="store_true", help=title("仅列出未发报价且保守达标的项目")
    )
    for action in ("show", "history"):
        sub.add_parser(action).add_argument("id")
    p = sub.add_parser("trace", help=title("核对首次发现及近期重复命中"))
    p.add_argument("id")
    p.add_argument("--offset", type=int, default=0)
    p = sub.add_parser("assist", help=title("本地判断与按次预览，不默认发送"))
    p.add_argument("task", choices=list(assistant.TASKS))
    p.add_argument("id", nargs="?")
    p.add_argument(
        "--source",
        choices=["brief", "reply"],
        default="brief",
        help=title("提取候选的来源，委托或已登记的买方回复"),
    )
    p.add_argument(
        "--scope", action="store_true", help=title("从标准输入读取本次选定的范围 JSON")
    )
    p.add_argument("--confirm", help=title("仅在审阅传输内容后提供本次 preview.token"))
    sub.add_parser("ai-test", help=title("使用固定短句测试已配置模型")).add_argument(
        "--confirm", action="store_true"
    )
    sub.add_parser("import").add_argument("file")
    p = sub.add_parser("pull")
    p.add_argument("channels", nargs="+", help=title("channels 列出的已启用渠道编号"))
    p.add_argument("--dry", action="store_true")
    # Both CLI placements work, before the command or immediately after it.
    parser.add_argument("--lang", choices=("zh", "en"), default="zh", help=title("显示语言"))
    for command in sub.choices.values():
        command.add_argument(
            "--lang", choices=("zh", "en"), default=argparse.SUPPRESS, help=title("显示语言")
        )
    args = parser.parse_args()
    if args.action in ("demo", "serve") and args.port is None:
        args.port = 8877 if args.action == "serve" else 8879 if args.lang == "en" else 8878
    with (
        TemporaryDirectory(prefix="solo-demo-")
        if args.action == "demo"
        else nullcontext(args.home)
    ) as home:
        try:
            store = Store(home, args.action == "demo")
            if args.action not in ("demo", "serve"):
                # Redirected Windows pipes can use a local code page and translate CRLF twice.
                if hasattr(sys.stdin, "reconfigure") and not sys.stdin.isatty():
                    sys.stdin.reconfigure(encoding="utf-8-sig")
                result = run(store, args)
                if args.lang == "en":
                    from .localization import command_view

                    result = command_view(args.action, result)
                if args.action == "settlements":
                    # The shared CSV writer supplies the BOM and exact record terminators.
                    sys.stdout.buffer.write(result["csv"].encode("utf-8"))
                else:
                    if hasattr(sys.stdout, "reconfigure") and not sys.stdout.isatty():
                        sys.stdout.reconfigure(encoding="utf-8")
                    print(dump(result))
                return
            if store.demo:
                demo.seed(store, args.lang)
            with create(store, args.port, lang=args.lang) as server:
                url = server.url + ("/?lang=en" if args.lang == "en" else "")
                print(
                    "SoloRadar",
                    (
                        ("Demo · Temporary data" if store.demo else "Local workspace")
                        if args.lang == "en"
                        else ("合成数据 · 退出后丢弃" if store.demo else "本地个人库")
                    ),
                    url,
                    flush=True,
                )
                if args.open:
                    webbrowser.open(url)
                try:
                    server.serve_forever()
                except KeyboardInterrupt:
                    pass
        except (
            OSError,
            ValueError,
            TypeError,
            KeyError,
            AttributeError,
            OverflowError,
        ) as exc:
            from .localization import message

            parser.error(message(str(exc)) if args.lang == "en" else str(exc))


if __name__ == "__main__":
    main()
