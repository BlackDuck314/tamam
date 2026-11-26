# packages/observability — S1-18 observability v0

- **Correlation IDs** (FR-OB-1): enforced in `@tamam/audit` `append()` and by the `events_correlation_has_id` CHECK
  (migration 0091). Cross-service proof: `tests/safety-core/test/s1-18-correlation.test.ts` and the injection gate.
- **Metric views** (FR-OB-2): `metrics.v_real_runs`, `metrics.v_unapproved_actions`, `metrics.v_verify_rate`
  (migration 0092, `view_version` 1), proven on a fixture audit log with known answers in `test/views.test.ts`.
- **Alerts** (FR-OB-4, NFR-OBS-3): `createAlertRouter` routes each kind to a named owner, records owner/channel/
  delivered_at on `ops.alerts` + an `alert.delivered` audit event, and fans out to sinks. Sinks today: `memorySink`
  (tests) and `stderrSink` (CI jobs). Real delivery channel: ADR-120, PENDING.
- **Probe** (FR-OB-4): `pnpm --filter @tamam/observability probe`, scheduled every 5 min by the `probe` CI job.
