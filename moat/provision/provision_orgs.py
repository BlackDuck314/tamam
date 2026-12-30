#!/usr/bin/env python3
"""Provision Tamam for every organization: a brain tenant key + org-level brain/cop MCP servers.

Idempotent; safe to run on a cron. Needs:
  - brain admin token in /opt/tamam-keys/brain-admin-token (x-tamam-admin)
  - docker exec access to rakazo-postgres-1 (psql as the owner role)
"""
import json
import os
import subprocess
import urllib.request
import uuid

ADMIN_URL = os.environ.get("BRAIN_ADMIN_URL", "http://127.0.0.1:8899/admin/tenants")
ADMIN_TOKEN = open(os.environ.get("BRAIN_ADMIN_TOKEN_FILE", "/opt/tamam-keys/brain-admin-token")).read().strip()
BRAIN_PUBLIC = "https://brain.tamamagents.ai/mcp"
COP_PUBLIC = "https://cop.tamamagents.ai/mcp"
PSQL = ["docker", "exec", "rakazo-postgres-1", "psql", "-U", "rakazo", "-d", "rakazo", "-t", "-A", "-c"]


def sql(q: str) -> str:
    return subprocess.check_output(PSQL + [q], text=True).strip()


def q(v: str) -> str:
    return v.replace("'", "''")


def ensure_tenant(org: str) -> str:
    body = json.dumps({"org": org}).encode()
    req = urllib.request.Request(
        ADMIN_URL,
        data=body,
        headers={"Content-Type": "application/json", "x-tamam-admin": ADMIN_TOKEN},
    )
    with urllib.request.urlopen(req, timeout=15) as res:
        return json.loads(res.read())["key"]


def ensure_server(org: str, name: str, slug: str, endpoint: str, description: str) -> bool:
    exists = sql(
        f"select count(*) from mcp_servers where \"organizationId\"='{q(org)}' and name='{q(name)}'"
    )
    if exists and exists != "0":
        return False
    sid = "t" + uuid.uuid4().hex[:24]
    sql(
        "insert into mcp_servers (id, slug, name, description, transport, endpoint, enabled, "
        '"allSpaces", "allBots", "organizationId", "organizationWide", "createdAt", "updatedAt") '
        f"values ('{sid}','{q(slug)}','{q(name)}','{q(description)}','streamable_http','{q(endpoint)}',"
        f"true,false,true,'{q(org)}',true,now(),now())"
    )
    return True


def main() -> None:
    orgs = [o.strip() for o in sql("select id from organization").splitlines() if o.strip()]
    created = []
    for org in orgs:
        key = ensure_tenant(org)
        if ensure_server(
            org,
            "tamam-brain",
            "tamam-brain-org",
            f"{BRAIN_PUBLIC}?org={org}&key={key}",
            "Tamam brain (knowledge graph) — organization tenant",
        ):
            created.append(f"{org}:tamam-brain")
        if ensure_server(org, "tamam-cop", "tamam-cop-org", COP_PUBLIC, "Tamam cop — review before consequential actions"):
            created.append(f"{org}:tamam-cop")
    print(f"provision: {len(orgs)} orgs, created {created or 'nothing'}")


if __name__ == "__main__":
    main()
