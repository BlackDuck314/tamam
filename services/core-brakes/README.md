# @tamam/core-brakes

Kill switch (S1-04; FR-SC-10, INV-6). No LLM client. `engage` / `release` are the IT-admin fixed controls: one transaction
flips `ops.brakes`, holds (or re-queues, in `seq` order) Actor ops, audits and `NOTIFY tamam_brakes`. The Actor's pre-op
check takes the same per-tenant advisory lock (shared), so no op starts after engage commits. `BrakesFeed` is the SSE
banner stub (`event: brakes`) for the api to fan out.
