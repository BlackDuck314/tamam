# Implications for Tamam (from the authenticated teardowns of NotebookLM and Fabric)

Sources: `notebooklm-authenticated.md`, `fabric-authenticated.md` (same folder), the vision (`docs/vision/vision-and-canonical-scenario.md`, scenario steps 3–5 and 8), and the UI stack (`seed/ui-stack-proposal-v0.md`). These are patterns, not code. Nothing proprietary is copied (Championship originality rule).
Labels follow the source files: [O] observed, [I] inferred. Every decision below is a **recommendation** that Daedalus has to ratify.

---

## A. What the two products teach, in one table

| Concern | NotebookLM | Fabric | Lesson for Tamam |
|---|---|---|---|
| Grounding scope | Explicit per-source checkboxes; "N sources" shown in the composer [O] | Implicit "Current space" chip; the context switch is announced in the thread [O] | Use **both**: the space is the default, and the user can narrow it with checkboxes. Always show the scope count. |
| Retrieval | Server-side semantic search (3 query rewrites), passages are quoted back [O] | An agent calls `search-resources` up to 9 times over AI-enriched captions [O] | Agentic retrieval is flexible, but it **must return passages**, not only captions (Fabric hallucinated from a caption [O]). |
| Citations | Numbered chips → hover card with the passage → click opens the source scrolled to the highlighted passage [O] | Inline markdown links `[Title](fabric://id)`, source-level only [O] | Use **passage-level anchors** (NotebookLM). Use a **resource URI scheme** inside the model text (Fabric), so citations survive copy, save and export. |
| Honesty | Says when the sources do not cover the question and offers web research [O] | Extrapolated [O] | Make "not in your sources → offer Research" a Tam behaviour, and test it. |
| Notes | Saved answer → read-only note that keeps citations, **and becomes a source** [O] | "Save as note" → notepad (TipTap/Yjs) [O] | Notes are first-class sources, and provenance travels with the text. |
| Artefacts | 8 types, each with a **Customise** dialog pre-filled by AI suggestions, an outline review for slides, concurrent jobs in a list with live status lines and "Unread" [O] | Actions are slash-prompts; there are no artefact jobs [O] | Long jobs belong in a **job rail** with status lines; short transforms are inline prompts. |
| Layout | 3 fixed columns; collapse is **not** persisted; nothing is deep-linkable; narrow screens get tabs [O] | Rail + canvas + docked assistant that **persists**; items open as overlays with `?expandedFdocId=` [O] | Persist pane state per mode. Put **every open object in the URL**. |
| Transport | batchexecute; chat is one chunked POST of **cumulative snapshots**; job status is pushed on a separate channel [O] | REST + **NDJSON event stream** per chat turn; socket.io **invalidation events** with empty payloads [O] | See section C. |
| Editor | ProseMirror, single-user notes, debounced RPC save [O] | TipTap + Yjs, binary state over REST [O] | TipTap/ProseMirror + Yjs for documents (section B.2). |

## B. Design decisions by mode

### B.1 Research desk (scenario step 3)
1. **Three regions, one of which is the Tam.** Left: *Buckets* (Tamam's term for folders/spaces) with sources, pins and notes, each with a checkbox. Centre: the active surface (chat thread, source reader or note). Right: *Outputs* (jobs and artefacts). This mirrors NotebookLM's proven Sources | Chat | Studio split [O], but the Tam's suggested research prompts (scenario step 3) sit at the **top of the centre pane as editable cards**. NotebookLM's goal cards and follow-up cards show that the card form works [O].
2. **The scope chip is always visible**, e.g. "Bucket: Secure agents · 5 of 7 sources". When scope changes, write a system line into the thread (Fabric [O]). That makes the brain's grounding legible, which is the core trust promise.
3. **Capture enrichment is visible and correctable.** Show AI tags and an AI title at capture time, as Fabric's link dialog does [O], with a ✦ badge on enriched items. Unlike Fabric, the AI caption is **never used as evidence**: retrieval returns source passages only.
4. **"Save to bucket" on any answer** creates a note that keeps its citation anchors and is automatically a source (NotebookLM [O]).
5. **Gaps become research.** When an answer reports "not in your sources", the Tam offers a *Discover* action (web or brain search) that proposes sources to *import*. The user ticks them in; nothing is auto-added.

### B.2 Presentation and document modes (scenario step 4)
6. **Generate through a two-step customise flow.** Step 1 is a short dialog with sensible AI-suggested defaults (audience, length, style, source subset). Step 2 is an **outline review** before the full render (NotebookLM's "Review slide outline" [O]). Then hand off to an editable deck. NotebookLM's weakness is that decks are hard to edit (the pencil did nothing visible [O/U]). Tamam's presentation mode must be a real editor.
7. **One document model for docs and decks:** a ProseMirror schema via TipTap, where each block has a stable `uuid` and a `createdAt` (Fabric does this [O]) and also a `provenance` attribute holding `{sourceId, passageAnchor}[]`. Slides are a node type in the same document, so "send the deck" and "turn it into a doc" are projections, not conversions.
8. **Yjs as the document state, persisted server-side as binary updates.** Fabric shows this works without a live socket (REST pull and PATCH [O]). Live co-editing can be added later through a y-websocket provider without changing the model.

### B.3 Navigation between modes: tabs and rolodex (scenario steps 5, 7 and 8)
9. **Every mode instance is a URL-addressable "view"**, e.g. `/w/<workstream>/desk/<bucketId>?open=<itemId>`, `/w/<workstream>/deck/<docId>?slide=7`. Back and forward then work for free. Fabric's `?expandedFdocId=` overlay works this way [O]; NotebookLM's lack of deep links breaks back navigation [O].
10. **The rolodex is a per-workstream stack of views**, kept in the shell as a client store, with pane sizes, scroll position and selection persisted **per view** (NotebookLM loses collapse state [O]). "Park" saves the stack; "Resume" restores it and asks the Tam for the next step.
11. **Cross-view links carry provenance.** A slide whose block cites `tamam://source/<id>#<anchor>` can jump back to the desk with that passage highlighted (NotebookLM's citation-to-source-viewer jump [O], generalised across modes). This is how "I missed a piece of research" (step 5) becomes one click.
12. **Staleness signal (answers teardown Q24).** Neither product has one [O: none seen]. When a source in a bucket changes or is added *after* an artefact was generated from it, the artefact shows "2 new sources since this was made · Refresh section?". The block-level provenance from item 7 makes this cheap.

### B.4 Tam presence
13. **The docked Tam panel persists across views**, with an agent picker and a "context changed" line (Fabric [O]), while the Tam's job progress lives in the Outputs rail (NotebookLM [O]). Tool steps are shown as collapsible "Searched…" or "Thoughts" rows (both products [O]). Approvals use a `tool-call-pending` state (Fabric has the event [I]), rendered with the affectUI/Kokonut approval cards already in the stack proposal.

## C. Streaming and RPC architecture

14. **Chat turn: one POST that returns an NDJSON (or SSE) event stream of typed parts**: `start → tool-call/tool-result* → text-delta* → citation* → end | error`. This is Fabric's shape [O] and matches assistant-ui's message-parts model in our stack, so the client adapter is thin. Send **deltas, not cumulative snapshots**: NotebookLM resends up to 46 KB per frame [O]. Add explicit `citation {sourceId, anchor}` events instead of only parsing links out of the text.
15. **Persist the full parts list (tool args and results included) server-side**, as Fabric does [O]. That gives replay, audit (the "auditor's question" in the vision) and evaluation without separate logging.
16. **One realtime channel per user, used for invalidation and job status.** Use a WebSocket or SSE with namespaced rooms (`workspace`, `bucket:<id>`, `doc:<id>`) carrying **small typed events** (`JOB:PROGRESS {jobId, phase, label}`, `RESOURCE:CHANGED {id}`, `ASSISTANT_MESSAGE:FINISHED {chatId}`). Clients refetch through the query cache. This is Fabric's invalidation pattern [O] plus NotebookLM's pushed job status [I], with **a polling fallback**: NotebookLM shows nothing until reload when its push host is unreachable [O], so build the fallback in from day one. It matters on a sovereign tenant behind Cloudflare.
17. **REST/JSON with named keys, not positional arrays.** batchexecute/JSPB is Google-internal tooling, and its opacity costs us debuggability [O]. Use one typed schema (OpenAPI or tRPC/Zod) shared by the agents and the UI, so the brain's API is the same API that agents call.
18. **Sandbox generated interactive artefacts** (mini-apps, interactive reports, mind maps) in iframes on a separate origin, as NotebookLM does with `*.scf.usercontent.goog` [O]. This becomes our Cloudflare-hosted "usercontent" domain. Generated UI must never run in the app's origin.

## D. The five decisions recommended first

1. **Scope is explicit and visible:** a bucket by default, narrowable per source with checkboxes, always shown in the composer and announced on change (A, B.1-2).
2. **Citations are passage-level provenance stored on blocks:** a `tamam://` URI scheme in model output, hover-to-preview, click to jump to the highlighted passage in any mode, and block-level `provenance` in TipTap/Yjs documents, which also powers staleness (B.2-7, B.3-11/12).
3. **Every view is URL-addressable, and the rolodex is a persisted per-workstream view stack** (pane state per view, park and resume) (B.3-9/10).
4. **Long generation is a job, not a chat turn:** customise → outline review → render, with a visible job rail (status lines, unread, concurrency) fed by pushed events with a polling fallback (B.2-6, C-16).
5. **Transport:** each chat turn is a single POST returning an NDJSON/SSE stream of typed deltas (assistant-ui compatible), with parts persisted. State sync is one invalidation socket plus a React Query cache. Documents are Yjs binary updates over REST first, with live sync later (C-14..17, B.2-8).

## E. Open questions / unknowns carried forward
- How each product handles approval and diff UI for agent edits ([U] in both): this needs a dedicated test, possibly on a Fabric paid trial, which is out of scope here.
- Deep Research import UX and Fabric's agent builder (not exercised).
- Live co-editing transport in Fabric ([U]: no WebSocket CRDT channel seen).
