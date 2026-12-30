# Tamam multi-organization model

Tamam is going into a real beta (kinakuta first, more organizations after). Every organization is
its own compartment. In Rakazo an **organization** owns its **spaces**, and people join it as
**members** (`owner` / admin / member); every user gets a **Personal** organization. That
organization id is Tamam's tenant boundary.

## The tenant boundary: `organization.id`

| Layer | Per organization | State |
|---|---|---|
| **Brain** | `tenant_id = organization.id` | **done** — see below |
| **Vault / secrets** | Infisical project per org (planned; folder for now) | **wired**, one `/tamam` folder shared |
| **Cop** | stateless (DLP + Jev), no stored data | n/a — per-org policy next (brain nodes) |
| **Auditor** | samples only the org's approvals; findings into its brain tenant | to do (currently global) |
| **Knowledge bundle (browser)** | bundle scoped by org (not shared across orgs) | to do |
| **Rakazo harness** | org policies, members/roles, spaces, billing | n/a (Rakazo native) |

## Brain tenancy (implemented)

- `moat/brain-mcp` resolves the tenant **per request**:
  - `x-tamam-org: <organization id>` + `x-tamam-key: <key>` — validated against
    `BRAIN_TENANT_KEYS` (`{"<orgId>":"<key>",…}`); a wrong key → **401**.
  - no header → the legacy `default` tenant (demo data only).
- Every query is tenant-scoped; `brain_get` / `brain_promote` refuse nodes of another tenant.
- **Rakazo side**: the organization's brain MCP server is registered **org-level**
  (`/rpc/mcp/servers/createForOrganization`) with the org's `x-tamam-org` + `x-tamam-key`
  headers. Every member's agents in every Space of the org get the same org-scoped brain.
- **Knowledge Navigator drawer**: calls the same-origin `POST /api/tamam/brain`; the API resolves
  the signed-in user's organization from their Space and forwards the tool call to the brain MCP
  with that organization's headers. Only `brain_objects` / `brain_remember` are allowed. (The
  drawer never sees a brain key, and the brain is no longer a public unauthenticated URL.)
- Provisioning one organization (automatic): `moat/provision/provision_orgs.py` (cron every 2 min
  on Kiruna) gives every organization a brain tenant key (`POST /admin/tenants` on the brain MCP,
  stored in `brain_tenants`) and org-level `tamam-brain` (endpoint `…/mcp?org=<id>&key=<key>`) and
  `tamam-cop` MCP servers so every member's Tams get them. The drawer's API proxy also ensures a
  tenant on demand (org key from `BRAIN_TENANT_KEYS`, else the brain admin endpoint).

## Vault / Infisical (wired)

- `SECRET_STORE=infisical` with `INFISICAL_URL=https://keyvault.tailfafdbc.ts.net`,
  `INFISICAL_PROJECT_ID` (AI_Staff), `INFISICAL_ENVIRONMENT=prod`, `INFISICAL_FOLDER=/tamam`;
  machine-identity Universal-Auth client. New secrets land in Infisical (verified: a `vault.put`
  created a `rakazo_…` key in `/tamam`); legacy Postgres-encrypted refs still read fine (the
  store composes local encrypted + Infisical).
- **To do — per-org projects**: one Infisical project (or at least folder) per org, e.g.
  `tamam-<org-slug>`, with its own machine identity. Needs org-level permission on the Infisical
  server (or a Tamam Infisical organization), and Rakazo's secret store has to pick the project
  per organization (AdapterContext carries `spaceId`, not the organization — map space → org or
  add the org to the context).

## What else is per organization

- **Auditor**: filter `external_effects` by the org's spaces, write findings to that org's brain
  tenant.
- **Knowledge bundle**: include the org in the localStorage key (items are brain node ids of one
  tenant).
- **Cop policy**: per-org policy nodes in its brain (e.g. blocked tools, thresholds); the cop is
  stateless today so nothing leaks, but thresholds/policies should come from the org.
- **Quotas / rate limits**: per-org limits on brain size, cop calls, MCP requests (keys are
  per-org already, so a counter per key is natural).
- **Data rights**: per-org export/delete (brain: delete by `tenant_id`; Rakazo: account/space
  export).
- **Rakazo org controls** (already available): member roles, org-level MCP servers, org policy
  switches (`allowPersonalMcp`, `allowPersonalModels`, …), org billing.
