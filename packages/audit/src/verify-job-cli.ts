/**
 * CLI for the scheduled chain-verify job (S1-22). `pnpm --filter @tamam/audit chain-verify`.
 * Reads TAMAM_DATABASE_URL (vault-injected at run time; never committed). The connection's login role must be a
 * member of `tamam_auditor`. Exit codes: 0 = every chain verified, 2 = tamper detected (alert raised), 1 = job error.
 * Scheduled by the `chain-verify` job in .gitlab-ci.yml (pipeline schedule, every 15 min); cron alternative in
 * docs/architecture/s1-safety-core-report.md.
 */
import pg from "pg";
import { runChainVerifyJob } from "./verify-job.js";

async function main(): Promise<number> {
  const url = process.env["TAMAM_DATABASE_URL"];
  if (!url) {
    console.error("TAMAM_DATABASE_URL is not set");
    return 1;
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const r = await runChainVerifyJob(client, {
      onAlert: (a) => console.error(`ALERT ${a.kind} tenant=${a.tenantId} ${JSON.stringify(a.failure)}`),
    });
    for (const c of r.checked) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.tenantId} events=${c.events}`);
    return r.tampered.length ? 2 : 0;
  } finally {
    await client.end();
  }
}

main().then((code) => process.exit(code), (e: unknown) => {
  console.error(e);
  process.exit(1);
});
