# Synthesis: Tamam "Research Desk" mode spec recommendations

- **Inputs:**
  - `notebooklm.md` (refs N\*, B\*);
  - `fabric.md` (refs F\*);
  - `docs/vision/vision-and-canonical-scenario.md` (§3 and scenario steps 3–5).
- **Status:** recommendations from public sources only. Patterns are learned; no proprietary code or assets are copied (Championship originality rule). The full URL for each ref tag is in the per-product files.

## 0. The one-paragraph thesis

NotebookLM is a **corpus-first, artefact-producing** desk: sources left, chat centre, typed outputs right, with every claim cited [N3][N5]. Fabric is a **library-first, AI-as-contextual-layer** workspace: the assistant's scope comes from *where you are* and what you select, and it *acts* through approve-or-diff gates [F-ai][F-ctx]. Tamam's desk should combine the two:
- NotebookLM's **three-pane corpus → chat → artefacts loop**, with notes as sources;
- Fabric's **context chip, buckets and tags, act-with-approval**;
- grounded in Tamam's **organisational brain** rather than an isolated notebook. Hard isolation is the one NotebookLM pattern that contradicts Tamam's thesis [N5][vision §3].

## 1. Objects

| Tamam object | What it is | Borrowed pattern (ref) | Tamam twist |
|---|---|---|---|
| **Desk** | One research workspace tied to a *Thread of work* (e.g. "Onboarding course") | Notebook [N5]; Space [F-org] | It is a view on a Thread, so the same Thread also owns the Deck, Email and Flow. It is not a silo. |
| **Bucket** | A user- or Tam-created grouping inside a desk (Dante's "folders/buckets") | Auto-labels [N6]; folders and smart collections [F-smart] | Tam proposes buckets from the research prompts. A bucket can be **smart**, defined by a query against the brain. |
| **Source** | A file, URL, video, email, brain entity or Totul Cloud Office file, pinned into a desk | Sources and types [N6][F-files] | Sources from the brain are **live references** (the Fabric reference-versus-embed distinction [F-canvas]), not copies. Totul Drive files auto-sync, like Drive in NotebookLM [N6]. |
| **Note** | User- or Tam-written. Saved answers keep their citations. | Notes-as-sources [N7]; answer→note [F-asst] | Notes are always also sources, and can be promoted to the brain (with governance). |
| **Research prompt** | A suggested question or line of enquiry, laid out by Tam (scenario step 3) | Suggested options [N5]; Discover [B2] | First-class cards with status (open, answered, parked). Each owns its answer, sources and notes. |
| **Finding** | An atomic, cited claim extracted from answers or notes | Quote-level citations [N3] | **The unit that crosses into the presentation.** A slide binds to findings, not to free text. |
| **Artefact** | A generated output (brief, outline, table, mind map, audio) | Studio [N5] | Each artefact records its source set and prompt ("view prompt" [N5]), and shows a **"sources changed since generated"** badge, fixing the staleness gap [N6]. |
| **Context set** | What Tam currently sees | Checkboxes [N3]; context chip [F-ctx] | Always visible as a chip, toggleable, and defaulted from location. |

## 2. Layout

```
┌ Thread tabs / rolodex:  [Home] [Desk ●] [Deck] [Mail] … ─────────────────────────┐
│ LEFT: Buckets & Sources          │ CENTRE: Prompts board ⇄ Chat      │ RIGHT: Findings & Artefacts │
│ - buckets (smart/manual)         │ - research-prompt cards (Tam-     │ - pinned findings (cited)    │
│ - source list w/ checkboxes      │   suggested, editable, status)    │ - artefacts (brief, outline, │
│ - source viewer (citation jump)  │ - chat scoped by context chip     │   table, mind map) + stale   │
│ - + Add / Discover / Deep res.   │ - answers w/ citation chips       │   badge, "view prompt"       │
└──────────────────────────────────┴───────────────────────────────────┴──────────────────────────────┘
```

- **Panes.** Three panes, following NotebookLM [N5][B1]. The centre pane toggles between the **Prompts board** (structure; Dante's "desk with suggested research prompts") and **Chat** (open-ended).
- **Alternate projections.** Canvas and Explore map, after Fabric [F-canvas][F-explore], available behind a view switcher for later phases. They are not needed for the MVP.
- **Persistence per desk:**
  - pane sizes;
  - open source;
  - context set;
  - prompt statuses;
  - unread markers on new artefacts [N5];
  - chat threads, named and pinnable [F-ai].
  "Park and pick up" (step 7) means reopening the desk exactly as it was left.
- **Background jobs.** Discover, deep research and artefact generation run in the background with a notification and unread dots [N5][N9]. Show a **cost preview** before heavy jobs [N2].

## 3. Tam behaviours (research desk)

1. **Spin-up.** From a Thread intent ("training programme on X"), Tam proposes 5–8 research prompts and 3–5 buckets, and pre-pins brain sources (existing org policies, previous courses). The user edits before anything runs [vision step 3; B2].
2. **Discover → review → import.** Tam searches the web and the brain, then presents candidate sources with summaries. The user ticks which to import; unticked ones are discarded [N6][B2].
3. **Grounded answering.** By default Tam answers only from the context set and cites at quote level. It says so when the answer is not in the sources, and *offers* web or brain expansion; it does not silently expand [N3][N4][F-web].
4. **Scope from location.** Opening Tam on a bucket scopes to that bucket, and selecting sources scopes to the selection. The chip always shows the scope [F-ctx].
5. **Act with approval.** Moving or tagging sources, creating notes and editing a note all show a plan or diff for one-click apply [F-ai].
6. **Answer → note → finding.** One click saves the answer with its citations. Tam proposes extractable findings [N7][F-asst].
7. **Auto-organise.** At 5 or more sources, Tam proposes bucket assignments and tags. The user can override [N6][F-smart].
8. **Transparency.** Every artefact has a "view prompt" and a source list [N5]. Usage and cost are visible [N2].

## 4. Hand-off to Presentation and back (scenario steps 3–5)

**Forward ("let's make a ppt and send it to my boss"):**
1. Tam recognises the intent and **suggests** switching mode. It does not switch silently [vision step 4].
2. It generates an **outline artefact** from the pinned findings, which the user reviews in the desk. This is NotebookLM's outline gate [N10], with one change: **the outline stays editable after Proceed**.
3. The Deck opens as a new tab in the same Thread. Each slide carries `finding_ids[]` and `source_ids[]` (provenance). A speaker-note citation panel shows the finding text and source.
4. Unlike NotebookLM [N10], revising a slide **can re-query sources**, and revising one slide does not regenerate the whole deck.

**Back ("I missed a piece of research"):**
1. From any slide, "↩ Research this" opens the Desk tab with a **new research prompt pre-filled** from the slide context and the context chip scoped to that slide's findings.
2. The user researches, then pins a new finding or updates an old one.
3. Returning to the Deck tab shows **"2 slides affected by updated findings"** with per-slide accept or diff, using Fabric's diff-apply pattern [F-ai] and the staleness signal NotebookLM lacks [N6].
4. **Tabs and rolodex:** both modes stay mounted, with state preserved, under the Thread's tab strip, so the round trip costs no re-load.

**Data contract (proposal):** `Thread{ desks[], decks[], … }`. `Finding{ id, text, citations[{source_id, locator, quote}], status }`. `Slide{ id, finding_ids[], source_ids[], stale:boolean }`. Both modes read and write findings through the brain API, so they need no copy-paste.

## 5. Explicit don'ts

- Don't isolate desks from the brain [N5].
- Don't allow "hide" without a real ACL (the problem with Chat View [N5]).
- Don't ship exports that drop provenance and tags [N5][F-export].
- Don't bill or show opaque per-ingestion "AI usage" [F-usage].
- Don't regenerate a whole artefact for small edits [N10].
- Don't fall into breadth sprawl: keep the desk about research and hand off to other modes [inference].

## 6. Questions for the authenticated session (plan)

Capture screenshots into `img/` for each item. Record network traffic (HAR) for the technical items.

**NotebookLM / Gemini Notebook**
1. The first-run empty state and what happens after the first source is added: the auto-summary, the suggested-question chips and the auto-starter artefacts [N5].
2. The exact citation UX: chip numbering, the hover card, and the scroll-and-highlight behaviour in the source viewer. How multi-source citations render.
3. How auto-labels look in the Sources panel (collapsible groups?), and whether labels affect selection, e.g. ticking a whole label at once [N6].
4. The Deep Research import picker: its layout, how cited and uncited sources are distinguished, and whether the report itself becomes a source [N6].
5. Studio: the card layout, the customise dialog, the cost bar, generate-later queue visibility and unread dots [N2][N5].
6. The slide-deck outline-review UI and the per-slide revision UI. Can a deck be edited directly at all? What does the PDF export contain [N10]?
7. Configure Chat: the full option set and where custom instructions live [N3][N15].
8. What the Sources/Chat/Studio panes do on narrow widths. Can panes collapse? Which state persists per notebook?
9. Sharing dialog: Viewer, Editor and Chat View in practice, and what a viewer sees of the owner's chat (it is meant to be private [N3]).
10. Technical: is chat streamed (batchexecute versus SSE or a streaming RPC)? How are artefact jobs polled? Is there a Wiz/boq framework fingerprint [inference in notebooklm.md §8]?
11. Interactive Sites and interactive Reports: what the embedding of artefacts looks like [N12][N13].

**Fabric**
12. The actual Spaces, Pinning, Tagging and Workspaces UI, since the public docs are placeholders [F-pin][F-spaces][F-tag][F-ws].
13. The app shell layout: sidebar, home, the floating bar and where the Assistant panel docks [F-ai].
14. The context chip in practice: the default context on open, and how accumulation and removal feel [F-ctx].
15. What an answer looks like: the citation format, the jump-to-source behaviour and the media timestamp links [F-asst][F-search].
16. The approval and diff UI for actions and document edits; granularity of per-change apply [F-ai].
17. Agent creation: the scope picker, tool permissions, approval gates, schedule, and the agent email inbox flow [F-agents].
18. Smart collections and AI tag suggestions: how suggestions are surfaced and accepted [F-smart].
19. The Explore mode and canvas interaction model; reference versus embed on the canvas [F-explore][F-canvas].
20. The published-space visitor experience, including its embedded assistant [F-pub].
21. Technical: the app framework (React? Next?), the chat streaming transport, the live-cursor transport (WebSocket or CRDT?), and how the search index is surfaced.
22. Web clipper flows (save, region screenshot, highlight) and where clips land by default [F-clip].

**Cross-product (for Tamam's hand-off design)**
23. Time and clicks from "I have 5 sources" to "deck I could send my boss" in each product.
24. How each product handles going back to research after an artefact exists: is there any staleness signalling at all?
