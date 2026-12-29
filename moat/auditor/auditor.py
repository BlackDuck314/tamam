#!/usr/bin/env python3
"""Tamam auditor — weighted-random hindsight re-review of past auto-review decisions.

Samples recent external_effects reviews (Rakazo's approval log) with a risk weight, re-runs the
cop on them in hindsight (via the cop MCP), and writes a finding as a brain node when the fresh
judgement disagrees with the recorded decision.

Cron-friendly: prints a one-line summary. Exit code 0 on success.
"""
import json
import os
import random
import subprocess
import urllib.request

COP_URL = os.environ.get("COP_MCP_URL", "https://cop.tamamagents.ai/mcp")
BRAIN_URL = os.environ.get("BRAIN_MCP_URL", "https://brain.tamamagents.ai/mcp")
SAMPLE = int(os.environ.get("AUDITOR_SAMPLE", "3"))


def mcp(url: str, name: str, arguments: dict) -> str:
    body = json.dumps(
        {
            "jsonrpc": "2.0",
            "method": "tools/call",
            "params": {"name": name, "arguments": arguments},
            "id": 1,
        }
    ).encode()
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "User-Agent": "tamam-auditor/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        payload = json.loads(res.read().decode())
    return payload["result"]["content"][0]["text"]


def recent_reviews():
    """The last reviews from Rakazo's external_effects table (via docker exec psql)."""
    sql = (
        'select row_to_json(t) from (select id, kind, status, "reviewDecision", "reviewModel", '
        '"reviewReason", request::text as request, "createdAt" from external_effects '
        'where "reviewDecision" is not null order by "createdAt" desc limit 100) t'
    )
    out = subprocess.check_output(
        ["docker", "exec", "rakazo-postgres-1", "psql", "-U", "rakazo", "-d", "rakazo", "-t", "-A", "-c", sql],
        text=True,
    )
    rows = []
    for line in out.splitlines():
        line = line.strip()
        if line:
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                pass
    return rows


def weight(row) -> float:
    # Hindsight re-sampling weights: pass decisions (quiet allowances) are the interesting ones;
    # an ask means a human already looked at it.
    if row.get("reviewDecision") == "pass":
        return 1.0
    if row.get("reviewDecision") == "ask":
        return 0.4
    return 0.1


def sample(rows, n):
    pool = list(rows)
    picked = []
    while pool and len(picked) < n:
        weights = [weight(r) for r in pool]
        chosen = random.choices(pool, weights=weights, k=1)[0]
        picked.append(chosen)
        pool.remove(chosen)
    return picked


def review_decision(text: str) -> dict:
    raw = mcp(COP_URL, "cop_review", {"content": text, "actionClass": "external_send"})
    return json.loads(raw)


def main():
    rows = recent_reviews()
    if not rows:
        print("auditor: no reviews to sample")
        return
    picked = sample(rows, min(SAMPLE, len(rows)))
    disagreements = []
    for row in picked:
        decision = review_decision(row.get("request") or row.get("kind") or "")
        esc = decision.get("escalation", {}).get("kind")
        fresh = "pass" if esc in ("allow", "benign-note") else "ask"
        recorded = row.get("reviewDecision")
        if fresh != recorded:
            disagreements.append((row, fresh, decision))
    for row, fresh, decision in disagreements:
        reason = json.dumps(decision.get("escalation", {}))[:400]
        mcp(
            BRAIN_URL,
            "brain_remember",
            {
                "kind": "audit",
                "title": f"Auditor: review {row['id']} {row.get('reviewDecision')} → is {fresh}",
                "body": f"Hindsight re-review disagrees: recorded {row.get('reviewDecision')} "
                f"(model {row.get('reviewModel')}), fresh cop verdict {reason}. "
                f"Effect: {row.get('kind')} ({row.get('status')}).",
            },
        )
    print(
        f"auditor: sampled {len(picked)} of {len(rows)} reviews, "
        f"{len(disagreements)} disagreements written to the brain"
    )


if __name__ == "__main__":
    main()
