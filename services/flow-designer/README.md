# services/flow-designer

S1-14 automation designer v0. Chat → **plan** (model gateway `flow_drafter` role, strict schema, no recipient field)
→ **compile** (every name resolved through the brain service, recipients fixed by the catalogue, approval fixed by
policy, `validateDefinition` from `@tamam/flow-runtime`) → saved as a **draft** version. One drafter repair round,
then "needs human". Payroll and other refused domains are refused by `core-policy` before anything is drafted.

- `src/palette.ts`: premade blocks filtered by the person's permission sets (FR-AU-3).
- `src/edit.ts`: edits (wait days, template text, reorder, add/remove) re-validated and saved as a NEW version.
- `src/designer.ts`: draft, edit, dry run (flow runtime, no Actor call), activation (standing approval over the
  exact version hash, owner + manager; fixed control + signed link), bind + verify.
- `src/server.ts`: `/v1/flows/*` routes mounted by `services/api` behind S1-08 auth.
- `src/eval.ts`: 10 paraphrases of storyboard scene 12 and the structural evaluator (AC ≥ 7/10).
- `src/testing.ts`: scripted / gullible drafter replies for tests only.
