# Gemini Notebook (NotebookLM): authenticated teardown

Session: 26 Nov 2026 (UTC), on Dante's Google account (PRO badge), through the CDP browser and allow-list proxy. Author: RE subagent for Daedalus.
The product now lives at **notebook.google.com** (titled "Gemini Notebook"); notebooklm.google.com redirects there [O].
Test object: notebook **`TAMAM-RE-TEST Secure agents`** (id `485664e7-…`), holding the same 3 public URLs as the Fabric test, 1 saved-response note, 1 manual note, and all 8 Studio artefact types. **It was deleted at the end of the session** [O].
Privacy: Dante's notebook list was seen only as a layout. No titles or content are reproduced here. Screenshots are clipped below the header (avatar and e-mail removed). Shapes are given without values. Raw logs stay in `/root/tamam-re/out/private/net/`.

Labels: **[O]** observed, **[I]** inferred, **[U]** unknown or untested.

---

## 1. Object model and lifecycle

- **Notebook** (`notebooks/<uuid>`). Created by "New notebook" (rpc `CCqFvf` [I]). It is created immediately as "Untitled notebook" and opens with the **Add sources dialog already open** [O]. Renaming is inline in the header (rpc `s0tc2d`, payload `[id, [[…,[null,title]]], ctx]`) [O].
- **Home [O]:** All and **Collections** tabs; grid and list views; sort; search. Each notebook card's menu has **Edit title, Add to collection, Pin to top, Delete**. The delete confirmation says the notebook "will be permanently deleted across all locations, **including Gemini**". The notebook object is shared with the Gemini app [I].
- **Sources [O]:** Upload files, **Websites** (multi-URL textarea, one per line; YouTube supported; "only the visible text … imported"), **Drive**, **Play Books**, **Textbooks**, **Copied text**, plus a **web discovery** bar ("Search the web for new sources", with Web and Fast research / Deep research modes). Sources list as rows with favicons and **per-source checkboxes plus "Select all"**. The checked set is the grounding scope, shown in the composer as "N sources" [O].
- **Notes are sources [O]** ("Meet the new notes! Notes now live with your sources. You can chat, cite and generate from them"). A **Notes** group appears at the top of the Sources list, with its own checkbox, and the composer count rose from 3 to 4 to 5 as notes were added (`nlm-07`, `nlm-11`).
  - *Save to note* on a chat answer creates an **AI-titled, read-only note that keeps its citation chips**, with an "Edit your note" button to convert it (`nlm-07-saved-note-becomes-source.png`).
  - *Create note* opens a **ProseMirror rich-text note** with undo/redo, a "Normal" style menu, B/I, link, code and embed buttons, and a "✓ Saved" autosave indicator (`nlm-10`). It is created with rpc `CYK0Xb`, then debounced saves go through `cYAfTb` (seen at +31 s and +41 s while typing).
- **Auto behaviours on first sources [O]:** a notebook summary (bolded key entities) and a set of **three goal cards** on the empty notebook: "Learn about a new topic / Create something new / Make progress on a project". Once a chat exists, **three suggested follow-up cards** appear under each answer, are regenerated per answer, and are grounded in the sources (for example "What is excessive agency in AI?").
- **Studio artefacts [O], all eight generated:** Audio Overview, Slide deck, Video Overview, Mind Map, Reports, Flashcards, Quiz, Infographic. **Every tile opens a Customise dialog** (`nlm-08-*`):
  - Audio: format (Deep dive / Brief / Critique / Debate), language, length (Short / Default / Long), source subset, and a free-text focus that comes **pre-filled with an AI suggestion**.
  - Slide deck: Detailed deck vs Presenter slides, language, length, sources, a description, and **"Review slide outline: preview and edit the outline before creating your slide deck"** (an opt-in outline step).
  - Video: Cinematic / Short (9:16) / Explainer, sources, and **AI-suggested focus chips** (three topics plus "Customised topic").
  - Mind Map: language, sources, topic.
  - Reports: **Interactive** ("with embedded studio content") vs Document, plus a template ("Learning overview").
  - Flashcards and Quiz: count, difficulty, images, question types (MCQ, multi-select, fill-in, short answer), language, sources, a topic **pre-filled with an AI suggestion**, and **three "+ idea" chips**.
  - Infographic: orientation, 11 visual styles, level of detail.
  
  The suggestions come from rpc `otmP3b` (arg 9 = flashcards, 8 = quiz) [O].
- **Generation [O]:** the tile click returns immediately. A **row is inserted into the Studio list** ("Generating quiz… based on 4 sources") with a spinner and a *changing status line*: "Looking through sources…", "Synthesising the background…", "Visualising the layout…", "Come back in a few minutes" (`nlm-09`). Several jobs run concurrently. Finished items show an icon, a title, "N sources · Xm ago" and an **"Unread"** marker. Audio shows its duration and format, plus an interactive-mode (✋) button and play.
  Completion times: mind map, quiz and flashcards in about 1–2 min; infographic and slides in about 3–5 min; audio in about 6 min (23:51 Deep dive); the Cinematic video was still running when the notebook was deleted.
- **Artefact viewers [O]:** they open *in place of* the Studio column ("Studio > App" breadcrumb), or as a large modal for reports and infographics. Each has share, open-in-new-tab, expand, a menu and 👍/👎. Slides have a **pencil (edit)** and **play (present)** button. The **interactive report** has a left table of contents and long-form sections (`nlm-15`). Mind map and interactive content render in a **sandboxed iframe on `*.scf.usercontent.goog`**, and slide and infographic images come from **`lh3.google.com`**. Both were *blocked by the allow-list*, so those viewers rendered empty (`nlm-13`, `nlm-14`, `nlm-16`). That is a finding about the architecture, not a product bug. The slide pencil did not open a visible dialog in this session; the per-slide revision UI is [U].

## 2. Layout and state

- **Three columns [O]:** **Sources | Chat | Studio**, each a rounded card with a collapse toggle. When a note or artefact opens, the Studio column **widens** and the Sources column narrows (its buttons shrink to "+ Sources / + Note").
- **Collapse is not persisted [O]:** after collapsing both side panels and reloading, both were open again. The open note or artefact is not in the URL either (the URL stays `/notebook/<id>`), so back goes to the previous page or to `about:blank`. **No deep links to sources, notes or artefacts** [O].
- **Narrow width (800 px) [O]:** it switches to a segmented **Sources / Chat / Studio** tab bar (`nlm-12`).
- **Header [O]:** title, Create notebook, Share, notebook menu, settings, PRO badge.

## 3. AI interaction

- **Streaming UX [O]:** a "Searched your sources…" step with an animated icon (Lottie JSON from gstatic: `thinking_ux_*`), then a collapsible **"Thoughts"** section, then the answer. The composer turns into "Responding…" with a **stop** button (`nlm-03`).
- **Citations [O]:** small numbered **chips after each sentence** (`button.citation-marker`), with overflow "…" chips for many sources. **Hovering** shows a card with the source title and the cited passage plus "View source". **Clicking** turns the Sources column into a **source viewer** with "Source guide" (an AI summary) and the full text, **scrolled to the cited passage with it highlighted** (`nlm-04`, `nlm-05`; rpcs `hizoJc` and `tr032e`).
- **Grounding honesty [O]:** given landing-page sources, it said "Your sources do not contain the specific list…", summarised only what was present, and offered to do web research. Fabric's assistant extrapolated in the same situation.
- **Scope [O]:** strictly the checked sources (their ids are sent with every query; see §4). Web research is a separate, explicit action.

## 4. Network and API

- **Transport [O]:** Google **batchexecute** RPC: `POST /_/LabsTailwindUi/data/batchexecute?rpcids=<id>&source-path&bl&f.sid&hl&_reqid&rt`. The body is `f.req=[[[rpcid, "<JSON-encoded positional array>", null, "generic"]]]&at=<xsrf>`. Payloads are **positional JSPB arrays** (no keys). A shared client-context tuple such as `[2,null,[1],[1,…,[1,3]]]` leads most calls. Request header names: `x-same-domain`, `x-goog-ext-353267353-jspb`, the `sec-ch-ua-*` family, `content-type`. Cookies are not reproduced.
- **Chat streaming [O]:** `POST /_/LabsTailwindUi/data/google.internal.labs.tailwind.orchestration.v1.LabsTailwindOrchestrationService/GenerateFreeFormStreamed`. A gRPC method name is exposed through the batchexecute envelope. The request is `[ [sourceIds…], question, [history pairs [text,null,role]], ctx, conversationId, …, notebookId, 1 ]`. The response is **one chunked HTTP body** (`)]}'` guard, then length-prefixed `[["wrb.fr",…]]` frames). There were **11 frames** for one answer (sizes 489 → 46,154 bytes). **Each frame is a cumulative snapshot, not a delta**: frame 2 repeats frame 1's "thoughts" and adds a `semantic_search` tool block with three `user_queries`, and later frames carry the retrieved `<passage index="N">` blocks plus the growing answer [O]. Not SSE and not WebSocket.
- **RPC map (ids observed; meanings [I] from timing and payload):**

| rpc | when | inferred role |
|---|---|---|
| `CCqFvf` | New notebook | create notebook |
| `rLM1Ne` | open notebook | get notebook (sources, metadata) |
| `izAoDd` | Insert URLs | add sources |
| `s0tc2d` | rename | update notebook title |
| `gArtLc` | open, after generate | list artefacts (filter string `NOT artifact.status = "ARTIFACT_STA…"`) |
| `R7cb6c` | each Generate | **create artefact** (`[ctx, notebookId, [null,null,<type enum>, [[sourceIds]…], …options]]`; type 4 for several study formats, 7 infographic, 11 a video variant) |
| `otmP3b` | Customise dialog | suggested focus/topics for an artefact type |
| `ciyUvf` | Reports dialog | report templates for the sources |
| `CYK0Xb` / `cYAfTb` | Create note / typing | create / update note |
| `hizoJc`, `tr032e` | citation click | get source content / source guide |
| `ozz5Z`, `ZwVcOc`, `sqTeoe`, `hPTbtc`, `JFMDGd`, `I3xc3c`, `e3bVqc`, `VfAZjd`, `vB2zic`, `khqZz`, `cFji9`, `EEr8Nb` | page load | settings, quotas, chat history, collections, etc. [U] |

- **Job status [O]:** **there was no polling loop.** `gArtLc` ran only on load and after creation. The client repeatedly tried to open a push channel via **`signaler-pa.clients6.google.com/punctual/v1/chooseServer`**, with exponential back-off at 1, 2, 4, 7, 14, 28 and 58 s. That host is **blocked by the allow-list**, so finished artefacts only appeared after a reload [O]. [I] Artefact status is pushed over Google's signaler/"punctual" channel.
- **Other hosts [O]:** `play.google.com/log` (telemetry), `ogads-pa`, `feedback-pa`, `ogs.google.com`, `www.google.com` and `googletagmanager` (the last four blocked).

## 5. Front-end tech (9 JS files, about 16 MB from gstatic)

- **Angular** (`_ngcontent-ng-*` 25k occurrences, `ng-version`, Angular **Material/MDC** `mat-*`, **CDK** overlays and dialogs, custom `nb-button`/`nb-icon-button` components, `luminous-ui` classes) [O]. `jslog` attributes are used for impression and click logging [O]. Some wiz/jsaction strings come from the Google shell [O]. "LabsTailwindUi" is the internal app name [O].
- **Editor:** **ProseMirror** directly (`rich-text-editor .prosemirror-editor`, with dropcursor and gapcursor), not TipTap or Lexical [O].
- **State:** not determinable from the minified Closure output. [I] It uses Angular services and signals.
- REA was not run on these bundles because they are Closure-compiled single chunks and the analyser's value on Fabric was low. The fingerprinting above was done with grep instead.

## 6. Answers to the teardown questions (ux-teardown §6, NotebookLM items 1–11)

1 First run: [O] §1.  2 Citation UX: [O] §3.  3 Auto-labels: [U]. Only a "Notes" group was seen, and the sort and filter icon was not opened.  4 Deep Research picker: [U] (not run).  5 Studio: [O] cards, customise dialogs, concurrent queue, "Unread". No cost bar was seen on PRO.  6 Slide outline: [O] an opt-in "Review slide outline" exists; the edit UI is [U].  7 Configure chat: [U] (settings were not touched).  8 Narrow widths and persistence: [O] §2.  9 Sharing: out of scope.  10 Technical: [O] §4–5.  11 Interactive embeds: [O] sandboxed `*.scf.usercontent.goog` iframes (blocked here).

## 7. Blockers
- Blocked by design: `signaler-pa` (live status), `lh3.google.com` (slide and infographic images), `*.scf.usercontent.goog` (interactive and mind-map iframes), and the Google shell hosts.
- My first attempt to rename the notebook typed the title into the chat instead, so a 1-line test chat turn exists in the (now deleted) notebook. It was harmless.

## Evidence (img/)
`nlm-01` … `nlm-16` (all from the test notebook, clipped to exclude the account header).
