"""Run the fixed public business corpus against a trusted SoloRadar source tree."""

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
target = Path(sys.argv[1]).resolve() if __name__ == "__main__" and len(sys.argv) > 1 else ROOT
sys.path.insert(0, str(target))
from soloradar import __version__, assistant, decision, model, pricing, settings


def measure(split=None):
    holdout = split == "holdout"
    english = split in ("english", "english-edges")
    corpus = split if english else "holdout" if holdout else "business"
    cases = [
        json.loads(line)
        for line in (ROOT / f"tests/{corpus}.jsonl").read_text(encoding="utf8").splitlines()
    ]
    if (
        len(cases)
        < (90 if split == "english-edges" else 100 if english else 75 if holdout else 520)
        or len({r["text"] for r in cases}) != len(cases)
        or len({r["id"] for r in cases}) != len(cases)
    ):
        raise ValueError("Incomplete or duplicate corpus")
    if split and not holdout and not english:
        cases = [r for r in cases if r["split"] == split]
    catalog = dict(
        model.CAT,
        podcast=settings.service(
            dict(name="播客后期", words=["播客后期"], production=8, support=["降噪"]), "podcast"
        ),
    )
    scores = {}
    errors = []

    def score(name, ok):
        hit, n = scores.get(name, [0, 0])
        scores[name] = [hit + int(ok), n + 1]

    for r in cases:
        group, text, gold = r["group"], r["text"], r.get("label")
        if group == "money":
            result = pricing.detect(text)
            actual = result.get("meaning", result["kind"])
            score("budget", gold == actual)
            if "expect" in r:
                for name, value in r["expect"].items():
                    score("amount", value == result.get(name))
                    if value != result.get(name):
                        errors.append([r["id"] + "." + name, value, result.get(name)])
            floor = gold in ("定额", "区间", "下限")
            score("missFloor" if floor else "falseFloor", bool(result["low"]) != floor)
        elif group == "service":
            actual = next(iter(decision.matches(text, catalog)), "未识别")
            score("service", gold == actual)
        elif group == "privacy":
            out = assistant.redact(model.clean(text))
            leaked = [w for w in r["hide"] if w in out]
            missing = [w for w in r["keep"] if w not in out]
            if r["hide"]:
                score("leak", bool(leaked))
            score("over", bool(missing))
            gold = "保留业务且隐藏隐私"
            actual = ("遗漏 " + "/".join(leaked) if leaked else "") + (
                "误隐藏 " + "/".join(missing) if missing else ""
            ) or gold
        else:
            actual = decision.classify(text)[0]
            score("role", actual == gold)
            score("binary", (actual == "意向") == (gold == "意向"))
            if actual == "意向":
                score("precision", gold == "意向")
            if gold == "意向":
                score("recall", actual == "意向")
                score("excluded", actual == "排除")
            if group == "context":
                score("context", actual == gold)
            if group in ("ads", "jobs"):
                score(group, actual == gold)
        if actual != gold:
            errors.append([r["id"], gold, actual])
    return dict(
        version=__version__,
        size=len(cases),
        groups=Counter(r["group"] for r in cases),
        scores=scores,
        errors=errors,
    )


if __name__ == "__main__":
    report = measure(sys.argv[2] if len(sys.argv) > 2 else None)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not report["size"] or report["errors"]:
        raise SystemExit(1)
