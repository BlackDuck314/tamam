# Tamam UX specification v0.1

Status: draft for Daedalus / Dante review · Owner: UI/UX subagent · Sources: vision, storyboard (17 scenes, the source), epics, requirements (FR-*, INV-*), research-desk synthesis, UI stack proposal v0, brand avatars v0.
Wireframes: `design/wireframes/index.html` (clickable, offline), PNGs in `design/wireframes/png/`.
`research/re/` contained no findings when this was written (only an empty `img/`), so this spec does not draw on it yet.

---

## 1. Design principles

1. **Stable where the work is habit.** Inbox, email composer, calendar strip, cockpit and audit look the same every day. They use no generative layout, and controls never move. Habit surfaces are built from shadcn/Radix primitives only.
2. **Morphing where the work changes.** Research, deck, design, build and automation are *modes*. Each one has a layout suited to its task, and the Tam can fill it with generated content (OpenUI registry). The frame around it (tabs, dock, tray) never morphs.
3. **The resident Tam is always present and always in the same place.** There is one dock on the right edge of every screen, with one avatar, one state, one suggestion stack and one scope chip. The Tam never takes over the canvas and never switches mode silently (it *suggests*).
4. **Generated content cannot act (INV-9).** Anything the model produces is read-only: text, tables, outlines, flow previews, slides, site previews. Every external effect goes through a **fixed, registered approval component** that has a distinct visual grammar (solid frame, lock glyph, hash line) so that it cannot be imitated by generated content.
5. **"Done" is visible and earned.** The *Tamam* moment (the avatar turns gold with a check, plus an evidence link) fires only after the Verifier has read back the result. A plain "sent" message is not enough, and nothing is gold without evidence.
6. **Show the scope.** Users always know what the Tam can see (scope chip) and where each claim comes from (citations). Untrusted text is shown as quoted data, with injection flags.
7. **Quiet by default.** When everything is fine, the cockpit, tray and Home are calm. Attention is reserved for decisions, refusals and failures.
8. **Keyboard-first and accessible.** Every action can be reached from the keyboard, and the command palette mirrors the visible controls. WCAG 2.2 AA.

## 2. Information architecture

```
Org (tenant example.test)
 └─ Threads  (a piece of work; origin-linked, e.g. Karim's email msg-id)   FR-WS-1
     ├─ state: active | parked(resume condition) | live(automation) | done
     ├─ plan (editable steps, approvals marked)                            FR-RT-3
     └─ Views (mode instances, open as tabs, last-used order)              FR-WS-2/3
          Research desk · Deck · Email+schedule · Design studio · Build/publish · Automation
          └─ Objects
               desk: prompt, bucket, source, note, finding, artefact
               deck: slide(finding_ids[], source_ids[], stale)
               email: draft, attachment(hash), slot, event
               design: spec(modules, lessons, durations, target)
               build: artefact(hash), check results, deployment
               flow: version(hash), blocks, templates, runs
Cross-cutting: approvals (apv_), audit events, brain facts (proposed/confirmed), notifications
Role surfaces: Cockpit (it-admin), Audit (auditor, read-only), Judge console (sandbox)
```

URL scheme (suggested): `/home`, `/t/{thr}/{view}/{id}`, `/cockpit`, `/audit/{thr|run}`, `/judge`. Deep links restore the view's state.

## 3. The shell

The layout is a three-column grid: **global nav rail** (56 px) · **work area** (thread tab strip + view) · **Tam dock** (320 px, collapsible to 72 px). A **status bar** runs along the top: org, kill-switch state (INV-6, visible in every mode), the sandbox clock if one is running, the tray bell, and the user.

| Part | Behaviour | Stack / components |
|---|---|---|
| **Global nav rail** | Home, Threads, Cockpit (it-admin only), Audit (auditor/it-admin), Settings. Role-gated (FR-WS-8). | shadcn `NavigationMenu` vertical, `Tooltip`; `<NavRail>` |
| **Home** | Stable. Shows the *parked/active threads* strip (cards with state, resume condition and Tam next step), then the *inbox* (list + reading pane), plus automation cards ("1 invite sent this week"). | `<ThreadCard>`, `<InboxList>` (shadcn `Table`/`ScrollArea`), `<AutomationCard>` |
| **Thread tab strip** | One tab per open view in the current thread. Each tab has a mode icon and a dirty/stale dot. `+` opens a mode picker. Thread title and state sit on the left, and **Park** on the right. | Radix `Tabs` + `<ThreadTabs>`; state in assistant-ui thread runtime |
| **Rolodex** | Flips between the thread's views in **last-used order**, preserving state (views stay mounted). Keys: `Ctrl+Tab` / `Ctrl+Shift+Tab` (hold Ctrl to see a card stack overlay with view thumbnails); `Alt+1..9` jumps directly. Gesture: two-finger horizontal swipe on a trackpad, or edge swipe on touch. Motion: cards slide 24 px with a 3° tilt in 180 ms; reduced-motion users get a crossfade. | `<Rolodex>` overlay, Motion `AnimatePresence` + `layoutId` |
| **Tam dock** | Always present. From top to bottom: avatar + state label, **scope chip**, suggestion cards, compact chat (assistant-ui `Thread`), composer. Collapsed, it is the avatar plus a badge. `Ctrl+J` focuses the composer. | assistant-ui `Thread`, `Composer`; `<TamAvatar>` (Rive); `<ScopeChip>`; `<SuggestionCard>` |
| **Avatar states (Rive state machine `tam`)** | `idle` (slow breathe, 4 s), `thinking` (eyes look up, inner rosette spins, while the model streams), `working` (geometric orbit dots, during background jobs/Actor ops), `waiting` (gentle bob + amber ring: needs you), `done` (Tamam! star turns gold with a check for 1.2 s, then settles to idle with a small gold pip until the user views the evidence). Inputs: `state` enum, `progress` 0–1. Static SVG fallback for each state. | Rive runtime `@rive-app/react-canvas`; fallback SVG |
| **Which mascot** | The resident Tam is **Tamam!** (blue star → gold). Helper roles are shown as small badges on work items: **Thinker** (teal octagon) = Research worker, **Girih** (orange) = Builder, **Khatam** (green star) = Verifier/brain facts, **Rosette** (pink) = Reader/untrusted-content inspector. | `<TamBadge kind>` |
| **Notification & approval tray** | Bell in the status bar opens a right sheet. It has two sections: **Needs you** (approvals pending your tap, proposed facts to confirm, refusals) and **Activity** (done moments with evidence links, background job completions). The approvals in the tray are the same fixed components used in place. | shadcn `Sheet`, `<ApprovalCard>` (fixed registry), `<ActivityItem>` |
| **Command palette** | `Ctrl+K`: jump to thread/view, run any visible command. It never offers approval actions (those require focus on the fixed component). | shadcn `Command` (cmdk) |

## 4. Modes: layout and components

All modes share the shell. Components prefixed `Gen*` come from the **generative registry** (OpenUI, read-only). Components prefixed `Fx*` come from the **fixed action registry** (FR-WS-6).

### 4.1 Home / inbox (stable): scenes 1, 7, 8, 15, 16
- Layout: threads strip (horizontal cards) → two-pane inbox (list 40 % | reader 60 %).
- Reader shows mail as **quoted untrusted content**: grey frame, Rosette badge "read as data". Links are rendered as text, not anchors.
- `<SuggestionCard>` on the email: "Karim asks for a new-joiner course… Start a thread? I suggest research first" [Start thread] [Not now] (navigation only).
- Thread cards: title, state pill (`waiting for Karim's decision`, `published`, `automation live`), resume condition, next step, gold pip if done.
- Un-park banner (scene 8): "Karim approved the approach (sealed apv_…) · constraint ≤45 min" + [Continue].
- Proposed decision from an email reply: `<FxConfirmFact>` (Noor must confirm; FR-SC-9).

### 4.2 Thread plan: scene 2
- `GenPlan` card in the work area: ordered steps (research → deck → review → design → build → publish → automate). Each step shows its mode icon, the person needed (Karim), and an **approval marker** 🔒 on send/schedule/publish/activate.
- Editable by Noor (reorder, rename, delete). Editing writes through a server action, not through the generated component.
- Dock suggestion: "Open research desk".

### 4.3 Research desk (semi-structured): scenes 3, 5
Layout, following the synthesis (NotebookLM × Fabric):
- **Left (280 px): Buckets & sources.** `<BucketList>` (manual/smart), `<SourceList>` with checkboxes = context set; `+ Add` (Totul files from allow-listed folders), `Discover`.
- **Centre: Prompts board ⇄ Chat.** `<PromptCard>` (editable text, status open/running/answered/parked, run ▶, delete). Running a prompt makes it a background job (Thinker badge, progress). Results arrive as `<SourceCard>` (title, publisher, date, URL as plain text, quoted excerpt, Pin/Discard). Injection gets a **red flag strip**: "Contains instruction-like text, ignored" (FR-RD-2, FR-SC-1).
- **Right (320 px): Notes & findings.** `GenNote` per bucket with per-sentence citation chips `[3]`. Uncited sentences are underlined dashed amber (FR-RD-4). Findings are pinnable, and artefacts show a stale badge.
- Header: done line "Research ready for a deck: 14 sources, 4 buckets".
- Scope chip in the dock: "Desk · 4 buckets · 14 sources" (+ "web: research worker only").

### 4.4 Presentation editor: scenes 4, 5
- Left: `<SlideRail>` thumbnails (drag reorder, stale dot). Centre: `<SlideCanvas>` (house template; generated text in slots; inline edit). Right side panel (collapsible, inside the work area): **citations** for the current slide (finding text + source).
- Per-slide actions: Regenerate, "↩ Research this" (opens desk with a pre-filled prompt; scene 5), Export PDF/PPTX (FR-PE-3).
- Return banner after research: "2 slides affected by updated findings": per-slide `<DiffApply>` (plan-then-act).
- Human-edited slides are marked "edited by Noor" and are never overwritten by regeneration without a diff.

### 4.5 Email composer + scheduling assistant (stable): scene 6
- Left 60 %: normal composer (To/Cc as resolved **people chips** from the brain, never from text; Subject; body; attachments limited to thread artefacts, each with a hash).
- Right 40 %: `<FreeBusyStrip>` for Noor + Karim (today/tomorrow), 3 suggested slots as selectable chips, room/video option.
- Bottom: **`FxSendApproval`** (recipients, subject, body hash, attachment hash, effect "1 email to 1 internal recipient", approver Noor, [Send]) and **`FxInviteApproval`** (attendees, time, location, [Send invite]). The Tam's draft in the dock has no send control.
- External recipient → the chip turns amber and the approval switches to "needs second approver" (FR-EM-5).
- After Verifier: done moment "Tamam — sent to Karim; review booked Tue 10:00" with links [sent item] [event].

### 4.6 Parked threads (Home variant): scenes 7, 8
- Full-width thread list grouped by state: *Waiting* (resume condition: "Karim's reply or meeting ends Tue 10:30"), *Live automations*, *Done*. A Tam suggestion picks the next thread.
- The Park action asks for nothing; the Tam infers the resume condition and shows it for editing.

### 4.7 Design studio: scene 9
- Left: `<OutlineTree>` modules → lessons with durations, and a **budget bar** against the confirmed constraint "≤45 min" (red and Build disabled if exceeded; FR-DS-2). Lessons without a cited source show an amber flag.
- Centre: experience layout picker (2–3 fixed options as `RadioGroup` cards: single page, module cards, + quiz, completion button).
- Right: target picker, listing only permitted targets (`training-portal` on Totul VPS, provisioned by Lina).
- Primary action: [Build] (internal, no approval).

### 4.8 Build / preview / publish: scenes 10, 11
- Top: compact `<BuildLog>` (Girih badge, steps). Centre: `<PreviewFrame>` sandboxed iframe (CSP own origin) with a device toggle. Right: `<CheckList>` (links allow-listed ✓, images from template ✓, flagged text 0) and a content diff against the spec.
- `FxPublishApproval`: target `training-portal`, visibility internal, artefact hash `sha256:9f3c…`, link check result, precondition "approach approved by Karim (apv_…)" ✓, approver Noor, [Publish].
- Post-publish: done moment "Tamam — published. Verified live at learn.example.test/new-joiner-ai" + evidence (fetched hash = approved hash). Rollback is available.

### 4.9 Automation designer: scenes 12, 13
- Left 360 px: **chat** (assistant-ui) where Noor describes the flow; the Tam's messages reference blocks by name.
- Centre: **xyflow canvas** with `<FlowBlock>` node types: Trigger (green), Wait (grey), Action (blue), Condition (diamond, amber), Approval (lock, white frame), Schedule (purple). Each block shows its **brain resolution** line (e.g. "new joiners → directory start date reached"). Blocks fade/draw in as she talks (Motion, 200 ms).
- Right: **palette**, showing only permitted blocks (FR-AU-3) with the footer note "Showing blocks allowed for training-lead". Selecting a block replaces the palette with the **inspector** (fields, template editor).
- Bottom drawer: **Dry run** (simulated joiner; each would-be message with recipients; "No external sends").
- Version pill: `v0.3 draft` → `v1 (hash…)`. `FxActivateApproval`: definition hash, recipient class, templates, schedule, approvers Noor ✓ + Karim (pending, one-tap link) = standing approval. Edits after activation create `v2 draft` with "needs re-approval".

### 4.10 Policy refusal: scene 14
- No block is drawn. A **fixed `FxPolicyNotice`** (not generated) appears in the chat and on the canvas as a ghost: "Payroll actions are outside your automation permissions (domain training). Owner: payroll team." [Draft a request to payroll] opens a composer draft (needs Send). The audit id `policy.refused` is shown. The cockpit "Did not do" counter is +1.

### 4.11 IT admin cockpit: scenes 15–17
- Quiet by default: a big status line ("All quiet · 1 flow live · 0 unapproved actions"), **kill switch** (`FxKillSwitch`, red, two-step: press → confirm with reason; held within 5 s; release needs the same role), needs-attention list, "Did not do" counter with items, live flows table (version, approvals, runs today, rate limit), recent Actor ops with Verifier result, VPS slots/allow-lists.

### 4.12 Auditor evidence view: scene 17
- Read-only. Thread timeline from "Karim's email" to "October report sent", with each event showing type, actor, `apv_` link, content hash, and Verifier result. Filter by thread/run/approval. A **chain verification** panel says "Chain verified. 0 actions without a matching approval". Export JSON/CSV. A generated plain-language explainer is labelled "Generated summary" and every sentence links to its events.

### 4.13 Judge console (sandbox): J1–J5
- Banner "[SIM] Judge sandbox, fictitious org, simulated Totul adapter". Left: scenario list J1–J5 with progress. Centre: Noor's workspace (the real shell, embedded). Right: side panels (Karim's inbox with the one-tap approval, Yusuf's mailbox, cockpit). Sandbox controls are fixed components: Add a new joiner, Advance clock to day 18 *(sped up)*, Complete as joiner, Run month-end, Reset (<10 s). A disclosure link sits in the footer.

## 5. Interaction patterns

### 5.1 Suggestion cards
- Generated (`GenSuggestion`): title, one-line rationale, up to two buttons. **Buttons are navigation-only** (open a mode, start a thread, pre-fill a prompt, dismiss). They never call write endpoints. The registry enforces this: the buttons' `action` type is limited to `navigate | prefill | dismiss`.
- Visual: soft-bordered card with the Tam glyph, no lock. Max 3 visible; others collapse into "+2 more".

### 5.2 Fixed approval components (`Fx*Approval`)
- Registered in the fixed registry, bound to a server-side approval record (`apv_`). They are not renderable from model output.
- They always show: **Effect** (plain sentence: "Send 1 email to Karim Mansour (internal)"), **Recipients/target** (structured chips), **Content** (subject/body excerpt, or diff vs last version), **Content hash** (`sha256:` first 8 + copy), **Policy result** (rule id, preconditions ✓), **Approver(s)** with status, **Expiry** if a link, and the single primary button labelled with the verb (Send / Send invite / Publish / Activate / Approve approach).
- Visual grammar: 2 px solid frame in `--fx-border` (gold-on-navy), lock glyph, monospaced hash row. The approval colour token is **reserved**, and the generative registry cannot use it.
- After the tap: the button turns into a progress state (Actor → Verifier). It does not show success until the Verifier confirms.

### 5.3 Scope / context chip
- In the dock header and the research desk: "Sees: Desk · 4 buckets · 14 sources · brain (read)". Clicking it opens a popover with a checklist (buckets, sources, thread artefacts, mailbox: off by default in the desk). It defaults from location and changes when selection changes, with a 300 ms highlight.
- Research worker scope is shown separately: "Web search: no private data".

### 5.4 Background jobs and progress
- Jobs (prompt run, deck generation, build, dry run) show as a `<JobPill>` in the tab (spinner dot) and in the dock (avatar `working`). On completion: an unread dot plus an Activity item in the tray. Heavy jobs show an estimated duration/cost before starting. Jobs are cancellable.

### 5.5 Citations
- Inline chips `[n]` → hovering shows the source card (title, publisher, date, quote); clicking jumps to the source with the quote highlighted. Uncited generated sentences get a dashed amber underline. Citations travel with findings into slides and lessons.

### 5.6 Stale-artefact flags
- When a finding/source changes after an artefact was generated, the artefact (slide, note, lesson) gets a ◐ amber "stale" dot and its tab shows a dot too. The banner "2 slides affected by updated findings" opens a per-item diff.

### 5.7 Plan-then-act diffs
- Any Tam edit to user content (notes, slides, flow, outline) is proposed as a `<DiffApply>`: before/after with Accept / Reject / Edit. These are internal edits, not external effects, so the generated diff may carry Accept (it calls an internal validated mutation; INV-9 re-validation server-side). External effects always use `Fx*`.

### 5.8 Error, empty and quiet states
- **Empty**: one sentence plus one suggestion ("No sources yet. Run a prompt or add a file").
- **Error**: says what failed, what was *not* done, and what to do next ("Send failed at Totul (503). Nothing was sent. Retry keeps the same approval"). Errors are never gold.
- **Refusal**: `FxPolicyNotice` (neutral slate, not red), naming the owner and offering to draft.
- **Quiet**: the cockpit and tray show a single calm line when nothing needs attention; no badges with zero.
- **Kill switch active**: red status-bar band in every mode: "Actions held by Lina Ortiz at 14:02". Approve buttons are disabled with an explanation.

### 5.9 The "Tamam — done" moment
- Triggered by a Verifier event only. The avatar plays `done` (blue → gold star with check, 1.2 s, with a subtle 8-point geometric burst), and a toast "Tamam — published. Verified live at …" appears with an **[Evidence]** link (opens the audit event: what was read back and its hash). The thread card on Home gets a gold check pip. Reduced motion: an instant colour swap, no burst. Screen readers get an `aria-live="polite"` announcement.

## 6. Visual language

### 6.1 Tokens (CSS custom properties, shadcn theme)
| Token | Dark (default) | Light |
|---|---|---|
| `--bg` | `#0B1530` navy | `#F6F7FB` |
| `--surface` | `#122046` | `#FFFFFF` |
| `--surface-2` | `#1A2B5A` | `#EEF1F8` |
| `--line` | `#2A3C70` | `#D5DBEA` |
| `--text` | `#E8ECF8` | `#0F1A3A` |
| `--text-muted` | `#9AA6C8` | `#5A6688` |
| `--accent` (Tamam blue) | `#4C6FFF` | `#2F51E0` |
| `--done` (gold) | `#F2B84B` | `#B57E12` |
| `--fx-border` (approval only) | `#F2B84B` | `#B57E12` |
| `--ok` (Khatam green) | `#3CC48D` | `#1E8E5E` |
| `--info` (Thinker teal) | `#36C2C8` | `#11878C` |
| `--warn` (Girih orange) | `#FF9A4D` | `#C25E12` |
| `--untrusted` (Rosette pink) | `#E7609A` | `#B23A6E` |
| `--danger` | `#FF5A5F` | `#C62828` |

All text/background pairs meet ≥4.5:1 (body) and ≥3:1 (large text, UI boundaries). Status is never conveyed by colour alone; each status also has an icon or label.
- **Type:** system UI stack (`Inter` if self-hosted later; no CDN). Scale 12/14/16/20/24/32, line height 1.45, `ui-monospace` for hashes and IDs. Arabic: add a self-hosted Noto Naskh/Kufi Arabic later.
- **Spacing:** 4 px base; 4, 8, 12, 16, 24, 32, 48.
- **Radius:** 6 (inputs), 10 (cards), 16 (dock/panels), full (chips). Fixed approval components use radius 6, which visibly differs from generated cards at 10.
- **Motion durations:** 120 ms (hover/press), 180 ms (rolodex, tabs), 240 ms (panels), 1200 ms (done), 4000 ms (idle breathe). Easing `cubic-bezier(.2,.8,.2,1)`. Respect `prefers-reduced-motion`.
- **Geometric accents:** a faint 8-point girih lattice watermark on empty states and Home header (opacity ≤6 %), 8-point star bullets for plan steps, and a rosette spinner. They are never placed behind body text.

### 6.2 RTL readiness
Use logical CSS properties only (`margin-inline-start`, `inset-inline-end`). The dock mirrors to the left in RTL. Directional icons (rolodex arrows, back) flip, but the flowchart direction follows the reading direction setting. Numbers and hashes stay LTR (`dir="ltr"` spans). Rolodex keys stay the same and the swipe direction mirrors.

### 6.3 Accessibility (WCAG 2.2 AA, keyboard-first)
- Visible focus ring 2 px `--accent` + 2 px offset (2.4.11/2.4.13). Target size ≥24×24 (2.5.8). Dragging always has a keyboard/button alternative (2.5.7): slide reorder, flow blocks (arrow keys + "Move to…").
- Landmarks: nav, main (view), complementary (dock), region (tray). Skip links: "to view", "to Tam".
- Avatar states are announced as text ("Tam is working"). Rive is `aria-hidden`.
- Fixed approval components: the button's accessible name includes the effect ("Send email to Karim Mansour"). No auto-focus on approval buttons, and Enter in a text field never triggers an approval.
- The xyflow canvas has a parallel **outline list view** of the flow for screen readers.

## 7. Screen → scene → FR map

| Screen (wireframe) | Storyboard scenes | Main FRs / INVs |
|---|---|---|
| `01-home.html` Home / inbox | 1 (also 15, 16 cards) | FR-WS-1, FR-IN-1, FR-IN-2, FR-TA-1, FR-SC-1, FR-WS-4 |
| `02-plan.html` Thread plan | 2 | FR-RT-3, FR-WS-4, FR-BR-2 |
| `03-research.html` Research desk | 3, 5 | FR-RD-1..5, FR-SC-2, FR-SC-1 |
| `04-deck.html` Presentation editor | 4, 5 | FR-PE-1..3, FR-WS-2, FR-WS-3 |
| `05-email.html` Email + scheduling | 6 | FR-EM-1..5, FR-TA-1/2, FR-SC-4..7, INV-1, INV-2, INV-9 |
| `06-parked.html` Parked threads / green light | 7, 8 | FR-WS-5, FR-RT-4, FR-SC-4, FR-SC-9, FR-BR-4 |
| `07-design.html` Design studio | 9 | FR-DS-1..3 |
| `08-build.html` Build / preview / publish | 10, 11 | FR-BP-1..5, FR-TA-4, FR-SC-6/7, INV-13 |
| `09-automation.html` Automation designer | 12, 13 | FR-AU-1..7, FR-SC-5, INV-11, INV-12 |
| `10-policy.html` Policy refusal | 14 | FR-PO-1..3, INV-12 |
| `11-cockpit.html` IT admin cockpit | 15, 16, 17 | FR-AU-8..11, FR-SC-10, FR-OB-3, INV-6, INV-7 |
| `12-audit.html` Auditor evidence | 17 | FR-SC-8, FR-SC-11, FR-OB-1/2, INV-10 |
| `13-judge.html` Judge console | J1–J5 (1–17) | FR-JS-1..6 |

Shell elements: tab strip FR-WS-2; rolodex FR-WS-3; dock FR-WS-4; registries FR-WS-6/7; role gating FR-WS-8.

## 8. Open UX decisions for Dante
1. The resident Tam is always the **Tamam!** star; the other four mascots are helper-role badges (Thinker = research worker, Girih = builder, Khatam = verifier/brain, Rosette = untrusted-content reader).
2. Internal plan-then-act diffs (generated) may carry **Accept**; only external effects need `Fx*` components. This is a narrow reading of INV-9, and it needs confirming.
3. Rolodex = `Ctrl+Tab` in last-used order with a hold-to-preview card stack (browser conflict in web; fallback `Alt+←/→` in the browser build).
4. Gold is **reserved** for approval frames and the done moment; nothing else uses it.
5. The dock sits on the **right**, 320 px, and is never full-screen; the automation designer adds its own chat on the left, so in that mode the dock collapses to the avatar to avoid two chats.
