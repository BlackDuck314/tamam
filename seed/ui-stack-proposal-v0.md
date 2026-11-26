# Tamam UI stack — initial proposal (Dante, 27 Nov 2026)

Received from Dante in the CLI. Licences checked by Daedalus against the GitHub API on 27 Nov 2026.

| Layer | Choice | Role | Licence / status (27 Nov 2026) |
|---|---|---|---|
| Shell and threads | assistant-ui — https://github.com/assistant-ui/assistant-ui | Owns thread, stream and tool state; React, Vue, React Native, Ink; multi-thread handling for workstream-heavy app | MIT, ~13.4k stars, active |
| Generative layer | OpenUI (Thesys) — https://github.com/thesysdev/openui | Registered components stream into replies (table, plan, form) | MIT, ~15.5k stars, active |
| Base components | shadcn/ui on Radix | Accessible, keyboard-friendly, stable; design tokens live here | MIT, ~129k stars, active |
| Motion | Motion + Motion Primitives | Message entry, panel transitions, layout shifts, subtle micro-interactions; use sparingly | Motion MIT ~35.6k; Motion Primitives MIT ~7k (last push Sep 2026) |
| Bot identity | Rive — https://rive.app | Small animated avatar per Tam: idle, thinking, working states | Runtime free; editor is a commercial product |
| Agent activity | affectUI — https://github.com/flohoeller/affectui, or Kokonut UI — https://kokonutui.com/ | Tool-call cards, approvals, traces, handoffs | affectUI repo MIT (~1k stars) but has Pro items: check licence per component. Kokonut UI not yet checked. |

Not covered yet: the canvas for the flow designer (candidate xyflow/React Flow, MIT, ~39k stars), backend and runtime, brain storage, hosting.
