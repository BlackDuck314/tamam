# Tamam — buildable backlog (post-pivot)

Status: working backlog. Author: Daedalus. Marks the path to the 28-Dec Championship milestone.
Each item: estimate (S ≤½d / M 1d / L 2–3d), owner (Daedalus / Heph / Dante), and whether it is
**real** (works end-to-end) vs **simulated** (stubbed adapter / scripted trigger) for the demo.

## Milestone M1 — the canary runs end to end, demoable (target 28 Dec)

The onboarding-manager loop (PRD §6) as the spine. The goal is **not** every editor polished; it is
the *model* proven: attention-directed surface + brain memory + Tams doing work + cop guarding,
with all of model/host/persona/adapters demonstrably swappable.

### S1 — Foundation (real, no simulation allowed for this tier)
- **S1-01** L · **Skin loader** (skeleton/skin split) + Ledger (default) + Graphite/Foundry/Dusk. **Daedalus.**
- **S1-02** M · **Token/design foundation** — the CSS variable layer every component reads from; the
  semantic roles (sealed/urgent/needs-you/neutral). **Daedalus.**
- **S1-03** L · **TamRuntime adapter + model routing** — the thin seam the shell talks to; the routing
  layer that makes model/host config. Real (routes to DeepSeek on this host now). **Daedalus.**
- **S1-04** M · **Letta CoS + one specialist Tam** — real agents, scoped memory, behind the adapter. **Daedalus.**
- **S1-05** M · **Brain read/write from Tams** — recall + write-outcome; the brain is the memory. **Daedalus.**
- **S1-06** M · **Inline censor first** — Jev + local DLP, quiet-by-default, threshold→loud (composes
  jev_guard/jev_io_guard). **Daedalus.** (Delayed re-review + escalation modal come in S3.)

### S2 — The engine surfaces (essential editors + recipes)
- **S2-01** M · **Document editor** (native, minimal). **Heph.**
- **S2-02** M · **Table editor** (native, minimal). **Heph.**
- **S2-03** M · **Chart editor** (native, minimal). **Heph.**
- **S2-04** M · **Flow editor** (chat-drawn, native; xyflow). **Heph.**
- **S2-05** L · **Recipe engine** (platform + user recipes; consistent/informationally-correct/
  policy-aligned) + the seed library (role-onboarding, security-training, compliance-dashboard). **Daedalus.**
- **S2-06** M · **External-tool trigger** — delegate to an external editor with context; pull result back. **Heph.**

### S3 — Security pillar (complete the cop)
- **S3-01** M · **Delayed random re-review** — weighted-random, variable-rate, hindsight-context. **Daedalus.**
- **S3-02** L · **Escalation cop modal** — resolution to the principal; the no-override rule; hash-chained
  decision log. **Daedalus.**

### S4 — Team + attention layer (the model's heartbeat)
- **S4-01** M · **CoS briefings** — morning+evening, courses-of-action (not tasks). **Daedalus.**
- **S4-02** M · **Autonomy + notification policy** per Tam, kill switch, "no orphan Tam" enforcement. **Daedalus.**
- **S4-03** M · **Interrupt flow** — CoS-only interrupt, decision-only, worth-it rating. **Daedalus.**
- **S4-04** M · **Move-the-needle nudge** — the observe→inform→nudge→act→verify ladder. **Daedalus.**

### S5 — The canary as a live run (the 12 steps, §6)
Every step mapped. **Simulated** = stubbed adapter / scripted trigger; everything else **real**.

| Step | What | Real / Sim |
|---|---|---|
| 1 | HRMS hire email inbound | **Simulated** (scripted trigger via a stub adapter) |
| 2 | Brain assembles role/department/regulated/context | **Real** |
| 3 | Helpdesk ticket drafted + filed | Real draft; **simulated** filing (stub helpdesk) |
| 4 | Gap discovery ("no security training for cyber role") | **Real** |
| 5 | Grounded research (what the training must cover) | **Real** |
| 6 | Generate course via policy-aligned recipe (HR+Security) | **Real** |
| 7 | HR + Security approval via the sheet | **Real** (simulated approvers) |
| 8 | Publish to training portal + send link | **Simulated** portal + real link flow |
| 9 | Attendance + eval capture; compliance tracker | **Simulated** tracker |
| 10 | Move-the-needle ("X of N incomplete" → suggest flow) | **Real** |
| 11 | Chat-drawn reminder/escalation flow; simulate; publish | **Real** |
| 12 | Boss dashboard: recommend → build → publish → share | **Real** (dashboard is a recipe) |

Owner for the canary run-through: **Daedalus** (integrates the Tams + cop), with **Heph** on the editor surfaces.

## Deferred (post-M1, explicitly NOT in the Dec sprint)
- The full avatar "wardrobe" editor + kit extension (the *inline* avatar tweak lands in M1; deep editor is post-demo).
- Skin-authoring UI (the 4 skins + token file ship now).
- Real (non-simulated) HRMS/helpdesk/LMS/compliance/BI adapters.
- Model/host fluidity beyond "DeepSeek on this host" (proven swappable by the routing layer, not by wiring alternates for the demo).

## Critical path
S1 (foundation+security-inline) → S2 (editors+recipes) → S5 (canary run) with S3/S4 feeding in
parallel. Estimated ~3–4 working days of real engineering; the binding constraint is the canary
integration (S5), not the individual surfaces.

## Decisions to confirm (low-stakes → I decide; high-stakes → logged in docs/runtime/high-stakes-decision-log.md)
- **Low**: skin token naming, the exact seed recipe contents, avatar part-set composition, the simulated
  adapter message shapes. → I decide and record.
- **High**: (a) exact "real vs simulated" line for steps 3/8/9 if the stub depth matters to judging;
  (b) whether the demo is a recorded video vs a live walkthrough; (c) any model/host decision beyond
  "DeepSeek on this host." → logged, asked when Dante returns.

## Next-steps (pinned 2026-12-11 ~04:15, for the next working session)
Ordered, with what blocks what:
1. **S1-03/04 — TamRuntime wiring** — BLOCKED on port decision (see decision-log A). This is the
   critical path: nothing "runs" until the shell talks to a real CoS + specialist Tam.
2. **S1-06 finish — cop escalation modal (S3-02)** — compose local DLP (done) + Jev judge + the
   modal against the broker; independent of (1).
3. **S2-01..04 — editors** — document MODEL is done (d92d474); do table/chart/flow models, then the
   React views in apps/shell (skin-token driven).
4. **S5 — canary run-through** — unblocks once (1)+(3) land; uses recipes (8b4b738) + adapters (831f93c).
