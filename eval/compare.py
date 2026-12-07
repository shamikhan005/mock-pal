"""Run from the project root. Default mode checks the policy with oracle labels."""
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

live = "--live" in sys.argv
source = Path("eval/cases.jsonl").read_text(encoding="utf-8")
cases = [json.loads(s) for s in source.splitlines()]
assert len(cases) == 40 and len({c["answer"] for c in cases}) == 40
proc = subprocess.run(["node", "--import", "tsx", "eval/runner.ts"] + (["--live"] if live else []),
                      input=source, stdout=subprocess.PIPE, encoding="utf-8", check=True)
rows = [json.loads(s) for s in proc.stdout.splitlines()]
assert len(rows) == len(cases)
summary = {"dataset": hashlib.sha256(source.encode()).hexdigest(), "live": live}
for split in ["dev", "heldout"]:
    out = dict(count=0, failed=0, level_match=0, action_match=0, static_match=0,
               always_probe_match=0, abstained_correctly=0, checked_quotes=0, input_tokens=0, output_tokens=0)
    latency = []
    for case, row in zip(cases, rows):
        if case["split"] != split:
            continue
        level = case["level"]
        action = {None: 0, 0: 1, 1: 1, 2: 2, 3: 0}[level]
        out["count"] += 1
        out["static_match"] += int(action == 0)
        out["always_probe_match"] += int(action == 1)
        if "error" in row:
            out["failed"] += 1
            continue
        out["level_match"] += int(level == row["level"])
        out["action_match"] += int(action == row["probe"])
        out["abstained_correctly"] += int(level is None and row["level"] is None)
        if row["level"] is not None:
            assert row["quote"] and row["quote"] in case["answer"]
            out["checked_quotes"] += 1
        latency.append(row.get("ms", 0))
        out["input_tokens"] += row.get("input", 0)
        out["output_tokens"] += row.get("output", 0)
    out["p95_ms"] = sorted(latency)[math.ceil(.95 * len(latency)) - 1] if latency else None
    summary[split] = out
    if not live:
        assert out["level_match"] == out["action_match"] == out["count"] == 20

print(json.dumps(summary, indent=2))
if live:
    Path("eval/results.json").write_text(json.dumps(dict(summary=summary, rows=rows), indent=2), encoding="utf-8")
