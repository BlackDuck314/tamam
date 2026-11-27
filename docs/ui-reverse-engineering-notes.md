# UI reverse-engineering notes — fabric + NotebookLM (2026-11-27)

Mined for the Tamam object-desktop design. Companion to DECISIONS.md "UI/UX foundation".

## fabric (danielmiessler/fabric, commit d3ee2c3)
- 268 named "patterns", each `data/patterns/<name>/system.md` (+ optional user.md/README.md).
- One fixed shape: **IDENTITY/PURPOSE → STEPS → OUTPUT INSTRUCTIONS (often a JSON schema) → INPUT**.
- A pattern = a deterministic, named transform: raw input in, structured output out. No state, no memory.
- Verb families (the taxonomy): analyze_*, extract_*, summarize_*, create_*, write_*, explain_*,
  review_*, compare_*, translate_*, rate_*, judge_*, plus lens_* perspective filters and DSRP frames.
- TAKEAWAY FOR TAMAM: a pattern is the VERB applied to an object. The "desks" collapse to the top
  pattern families. The workspace is "object + chosen pattern + grounded context", not a separate room.

## NotebookLM (public model; verify live on Dante's Brave session)
- The notebook = a bounded set of sources (PDFs, docs, URLs, pasted text) — a user-curated context.
- Chat is grounded to ONLY those sources; every answer cites inline back to a source.
- Proactive: suggested questions, a summary of the notebook, audio overview; notes saved beside sources.
- TAKEAWAY FOR TAMAM: "brain points to data elsewhere" made visible — a workspace is a set of typed
  pointers (the sources) + a grounded conversation (the edit log) over them. Citations = the audit line.

## Synthesis → the wireframe (brand/mockups/wireframes-v1.html)
- Notch = ambient presence, minimizes to a dock, opens a conversation that is the focused object's edit log.
- Desktop of objects; focusing an object morphs it into its renderer (editor / source workspace / flow canvas / media).
- Verbs strip = patterns applicable to the focused object.
- Four active corners = intent gestures: drop an object, the Tam proposes the follow-up (confirm before act).
- Flow object carries the "move the needle" nudge (value) + governance (owner/kill-switch/audit/reversible, always on).

## Grok Bot Linux app (big-owl2, observed 2026-11-27)
Evidence: running `/opt/Grok Bot/grok-bot` (Electron, product version 1.3.0) and its packaged
`resources/app.asar` UI strings. GNOME denied the desktop screenshot; this is shipped-package
evidence, not a claim of a live visual walkthrough.

- **Primary Bot:** "Your main point of contact. It checks in proactively and coordinates work with
  your other Bots." Maps directly to Tamam's CoS Tam.
- **Specialists:** "Create a teammate" / "You built a Bot. Now your whole team gets a teammate."
  Bots have appearance, model, connectors, skills, secrets and memory; they can start fresh or copy
  an existing Bot. Maps to create/clone a Tam.
- **Routines:** recurring tasks each Bot runs on a schedule, set up through chat; schedules can pause
  when a workspace is unlinked or the user is away. Maps to Tam-owned flows and their run policies.
- **Async tasks and Bot-to-Bot exchanges:** tasks have their own inspectable threads; Bots can work
  with other Bots. Add Tam-to-Tam exchanges as inspectable objects in Tamam.
- **Permissions:** read-only, auto-review before changes, approval when required, or automatic;
  team rules always override personal rules, built-in safety always applies. Matches Tam autonomy
  levels + policy precedence.
- **Attention:** "Get notified when this Bot finishes or is waiting for you" — completion and
  blocked-on-human, not every event. Add per-Tam notification rules to the roster.
- **Tasks UI:** a compact tasks-peek/island surfaces running work without navigating away; task
  threads can open beside the main chat. Useful for the notch's ambient/notify states.
