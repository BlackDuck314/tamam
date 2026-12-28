# Tamam UI stack — decision (2026-11-27)

Evaluated by Daedalus against live repo/npm evidence (stars, license, last push, package
structure). Goal: the object-desktop + team-of-Tams wireframe from v3, built fast and kept
something we own, not something we fight.

## Core (must have, MIT, actively maintained)

| Layer | Choice | Why it wins | Note |
|---|---|---|---|
| Shell + threads | **assistant-ui** (`@assistant-ui/react`) | Owns thread/stream/tool state; the monorepo ships every runtime incl. React + a `react-mcp` and `react-generative-ui` package. ~13.5k stars, pushed today. | Its `react-generative-ui` and `react-mcp` packages overlap with OpenUI — choose one generative path, not both. |
| Generative layer | **OpenUI** (`@openuidev/react-ui`) | Model streams typed components (table/plan/form) instead of text; a compact Lang (up to 67% fewer tokens than JSON); first-party React chat surface `AgentInterface`. ~15.5k stars, pushed today. | Model renders only components you register — the prompt-injection/broker surface we want. |
| Base components | **shadcn/ui** on Radix | 129k stars, accessible, keyboard-friendly, tokens live here. | The foundation everything else builds on. |
| Agent activity (legibility) | **affectUI** | Exactly our concern — tool-call cards, approvals, traces, handoffs. MIT, 1 open issue. | Small (987 stars) but aligned and cheap. |
| Bot identity | **Rive** (`rive-wasm`) | Animations with idle/thinking/working states give each Tam presence. Web runtime MIT, zero cost. | Editor is commercial; runtime is free. |

## Design decision: one generative layer, not two

assistant-ui now ships `react-generative-ui` and OpenUI ships `@openuidev/react-ui`, both
mit-licensed and overlapping. **Use OpenUI as the single generative language**, and let
assistant-ui own thread + tool state (its generative-ui package stays unadopted so the two
never fight over the same message area). Rationale: OpenUI's token-compact Lang and registered-
component-only rendering are the better fit for a governed broker that must know exactly which
components a model may emit.

## Effect / polish (only where it earns its keep)

| Layer | Verdict |
|---|---|
| **Motion** (motiondivision/motion) | YES, sparingly: message entry, panel transitions, layout shifts. MIT, 35k stars. |
| **magicui** | YES, cherry-pick a few animated primitives; avoid adopting its whole kit. MIT, 23k stars. |
| **paper-design/shaders** | Landing/hero only, Apache-2.0. Zero-dependency canvases; impressive but not core UX. |
| **react-bits** (`react-bits`) | Landing/hero flourishes. Repo metadata says `NOASSERTION` (no LICENSE file committed) but the npm package is MIT. Use very selectively and confirm the LICENSE file before shipping anything copied verbatim. |
| **clean99/liquid-glass** | Adds glassmorphism styles. Fine as a skin, but it does not co-compose with our component set; adopt its CSS ideas, not the dependency. |
| Kokonut UI (`kokonut-labs/kokonutui`) | NOT a prerequisite. Packs animation/3D effects via R3F; heavier than we need. Reach for it only if a specific panel needs it. |
| **Cinematic 3D Scroll** (Codrops demo) | A reference technique for landing/hero, not a library. Borrow the idea, implement with Motion, don't install it. |

## Not chosen (and why)

- **Thesys OpenUI `channels` / `lang-core` `server`** — server-side generative runtime; evaluate
  only when we add a model backend, not for v1 client work.
- **affectUI as the whole activity UI** — adopt its patterns; it is small enough that we should
  fork-adapt rather than depend on it if we diverge.

## Resulting dependency footprint (minimal, all MIT/Apache-2.0)

assistant-ui (thread/tool state) · thesysdev/openui (generative components) · shadcn/ui (base)
· Motion (transitions) · magicui (a few primitives) · paper-design/shaders + react-bits (landing)
· Rive (Tam avatars) · affectUI (activity cards, license-checked).

## Open items before we commit

1. React 19 required by OpenUI `react-ui` peer deps — pin the React version across the app now.
2. Confirm the react-bits LICENSE file exists before copying any of its code verbatim.
3. Verify affectUI's "Pro" items claim in its README and exclude any gated components at import.


## Status 2026-12-28 — assistant-ui thread adopted (in use)

The shell's chat surface now uses **assistant-ui 0.16** (`@assistant-ui/react`) with the
shadcn-styled `Thread` (`components/assistant-ui/elements/thread.aui.tsx`, ui components under
`components/ui/`), wired through a `ChatModelAdapter` over the cell's `/send` (NDJSON tokens; a
403 shows the cop's reason in-thread). Tailwind v4 + shadcn tokens are bridged to the Ledger skin
(`--background`/`--foreground`/`--border`/... = `--t-paper`/`--t-ink`/`--t-line`/...).

Two things learned while wiring it:
- Tailwind v4 utilities live in `@layer utilities`; the legacy handmade CSS must live in
  `@layer base` or its `* { margin: 0; padding: 0 }` overrides every Tailwind spacing utility.
- `useLocalRuntime(adapter)` is the custom-backend seam; the adapter yields accumulated text per
  token and the thread renders token-by-token (the old `res.text()` client waited for close).
