# Tamam — decision log

Newest first. **[D]** = Dante decided. **[P]** = proposed, waiting for Dante. **[TEAM]** = engineering call.

## 2026-11-27 (Dubai): pivot away from the M365 shared-folder flow

Decided by Dante in the Daedalus CLI, conversation `tamam_build`.

| # | Decision | Status |
|---|---|---|
| D-001 | Seed v1's first flow (M365 shared-folder access request) is too narrow. Rethink the first flow so it is useful end to end. | [D] |
| D-002 | **No Microsoft Teams and no Microsoft 365.** The managed surface is a **Totul Digital** tenant (totuldigital.com: the team's own integrated platform covering cloud office, cloud/VPS, SOC/security and compliance, and network). Tamam takes over one tenant as an organisation and runs it: users, VMs, security monitoring, etc. | [D] |
| D-003 | Agent runtime: **grok-build** (xai-org, Apache-2.0) or **Letta**. Not decided yet. | [D] open |
| D-004 | Models: the usual open-weight families (DeepSeek, Kimi and similar). | [D] |
| D-005 | Tam avatars: the five mascots Dante sent on Telegram (Khatam, Thinker, Girih, Tamam!, Rosette) are the base. Optimise them as Rive animations. Source: `brand/avatars/`. | [D] |
| D-006 | Code lives at `gitlab.nmais1.pt/GreyDuck314/tamam` (private). | [D] |
| D-007 | Deploy on an estate server and publish through Cloudflare Tunnel. Prefer all-Cloudflare serverless if it fits the free tier. | [D] |
| D-008 | Reverse-engineer NotebookLM and Fabric (fabric.so), using Dante's accounts, Playwright and the REA skill, and reuse what we learn for the workspace modes. Grok Bot may be reverse-engineered too if useful. | [D] |

### Consequences for seed v1 and PRD v0.9
- PRD v0.9 (`prd/tamam-build-prd-v0.9.md`) is **superseded in part**. What carries over unchanged is the safety architecture: Reader without tools, deterministic policy, one-tap approval, least-privilege Actor without an LLM, Verifier, hash-chained audit, reconciler, kill switch, the generative-UI invariant, the originality rule, and the evidence rules. What changes is the flow, the channels (no Teams), the target platform (Totul Digital instead of M365/Graph), hosting (estate plus Cloudflare instead of Azure) and the runtime ADR.
- With Teams gone, the **Tamam workspace becomes the primary surface** for requesters and approvers, with email kept for notifications and approvals. This removes the conflict between seed v1 ("nobody learns a new portal") and the morphing-workspace vision.
