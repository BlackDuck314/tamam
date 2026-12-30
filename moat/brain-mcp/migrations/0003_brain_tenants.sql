-- Per-organization brain tenant keys. A tenant (organization id) exists here once it is
-- provisioned: the key lets its MCP callers (x-tamam-org + x-tamam-key, or ?org=&key=) in.
CREATE TABLE IF NOT EXISTS brain_tenants (
  tenant_id   text PRIMARY KEY,
  key         text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
