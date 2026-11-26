# Fabric (fabric.so): authenticated teardown

Session: 26 Nov 2026 (UTC), on Dante's Fabric account (Free plan), through the CDP browser and allow-list proxy. Author: RE subagent for Daedalus.
Test object: space **`TAMAM-RE-TEST Secure agents`**, which held 3 public URLs (OWASP LLM Top 10, NIST AI RMF, OWASP Agentic AI Threats and Mitigations), 1 pasted-text note and 2 assistant chats.
Privacy: none of Dante's own content is reproduced here. Request and response shapes are given as keys and types only. Header names are listed without values. Raw logs stay in `/root/tamam-re/out/private/net/` and are not in the repo.

Labels: **[O]** observed directly, with screenshot or log evidence. **[I]** inferred from evidence. **[U]** unknown or not tested.

---

## 1. Object model and lifecycle

| Object | Evidence |
|---|---|
| **Workspace** (`type: personal`, `slug`, plan fields). Every API call is scoped by the `x-fabric-workspace` header. | [O] `GET /v2/workspace` |
| **Resource roots**: `SYSTEM/inbox`, `SPACE/example`, `SPACE/(user)`, and a `BIN` (trash) subtype in the bundle. Each root wraps a `folder {id,name,isReadonly,permissions.role,childrenCount,memberCount,icon,pins[]}`. | [O] `GET /v2/resource-roots?limit=500&includeMembers=8`; [O] bundle string `root?.subtype===BIN` |
| **Space** = a top-level folder. Created with `POST /v2/spaces {name:string, private:bool}`. The UI's "Create new folder" creates a *space* at the top level. | [O] |
| **Resource** kinds: `default, image, document, bookmark, highlight, notepad, canvas, video, audio, email, person, voicenote, wiki` (+ `folder`). Each has `{id, kind, name, mimeType, url, parent{id,name}, user{…}, cover, label, commentPinned, …}`. | [O] `POST /v2/resources/filter` body `kind[]`; the response lists `resources[]` |
| **Notepad** content is a **Yjs document** stored as binary (`application/octet-stream`) at `GET/PATCH /v2/notepads/:id/state`. Every block carries `data-uuid` and `data-created-at` attributes. | [O] the response bytes contain `default`, `paragraph`, `meta`, `version 1.1.0`, `data-uuid`, `data-created-at`; PATCH returns 202 |
| **Chat** `POST /v2/chatbot/chats {}` → `{id,userId,name,isPinned,createdAt,modifiedAt,agent{id}}`. Messages are stored with `parts[]` (text and tool parts, including the full tool `args` and `result`) and `context.resourceIds[]`. | [O] |
| **Agent**: chats bind to an `agent.id` (the default assistant is named "Yuki"). `GET /v2/agents` exists. | [O] |
| **Prompts / "Actions"** `GET /v2/chatbot/prompts` → `{name, content, context, model, parentPromptId, isDefault}`. These are slash-commands: Summarize, List points, ELI5, Tidy up formatting, Tweet, To-do list, Email, … plus "Create new Action". | [O] `fabric-08-actions-prompts.png` |
| **Tags**: AI-suggested tags appear inline in the capture dialog, e.g. `# AI Security`, `# Agentic AI`, alongside the destination folder chip. | [O] `fabric-02-link-capture-ai-tags.png` |
| **Delete** moves the item to the trash: `POST /v2/resource/delete {resourceIds:[uuid], archive:true}`, with the copy "Trash contents are permanently deleted after 30 days". | [O] |

**Lifecycle observed [O].** On capture, a bookmark appears immediately. Within seconds it is *enriched*: title, cover image, an AI `caption` and `keywords`, and a ✦ sparkle badge on the card (`fabric-03-space-items.png`). The pasted note was **auto-titled** ("Untitled note" became an AI title) a few seconds after the assistant first touched the space. The enrichment fields (`caption`, `keywords`, `pageSite`, `pageDescription`) are what the assistant's search tool returns (see §3).

## 2. Layout and state

- **Shell [O]:** a narrow left icon rail (Get started, Library, Connections, Chats, Tasks, Access & AIs, Brain explorer; Marketplace, Notifications, Help and Profile at the bottom). The main canvas holds a breadcrumb (`Spaces / <space>` plus an item count), a filter control, a Grid/List switch, a share button and a kebab menu. A floating black **dock** at the bottom centre has three buttons: **+ (create)**, **search** and **assistant**.
- **Assistant panel [O]:** docks on the right as a resizable column (it has a drag handle). It has a collapse chevron, an agent picker ("Yuki"), a model selector ("Auto"), a history button, "New chat" and an expand-to-full button. **The panel stays open across page loads** (it was open on every later visit) [O]. Its context chip reads **"Current space"**, and the composer placeholder changes to "Ask AI about this folder". In the Library it falls back to "Ask me anything…" [O]. When you navigate, a system line appears: *Context changed to "TAMAM-RE-TEST Secure agents"* [O].
- **Item open [O]:** a note opens as an overlay over the space, using a query param (`?expandedFdocId=<id>`). The URL changes, so back/forward works and the space stays underneath. Deep-linking a guessed `/folders/<id>` path gave a 404, so the canonical route is `/<slug>/spaces/<id>` [O].
- **Search [O]:** a full-screen overlay with a **Location** scope chip (the current space, removable), colour, screenshot and filter facets, and a right column offering to "connect an app to search external sources". Keyword search returned **0 results** for "prompt injection" even though the enriched captions contain it. "AI search" is an upsell on the Free plan (`fabric-07-scoped-keyword-search.png`).
- **Per-item menu [O]:** Add items, Create folder, Move, Manage sharing, Download space content, Pin to Home, Add password protection, Delete.

## 3. AI interaction

- **Scope [O]:** the request carries `scope:"folder", folderId`. The model then calls a server tool `search-resources {query, resourceIds:[folderId]}` (on the second question it made **9 parallel calls**). Each result has `{id,name,type,path,text,caption,keywords,url:"fabric://<id>",relevance,excerpts[]}`. **Grounding is agentic retrieval over AI-enriched metadata**, not a fixed top-k RAG [I].
- **Streaming UX [O]:** a "Searching" pill with a magnifier shimmers, then turns into "Searched" and can be expanded to show the queries. Text then streams in. The finished message gets **Copy** and **Save as note** actions, with a carousel of cited source cards under it (`fabric-05b-streaming.png`, `fabric-06-inline-citations.png`).
- **Citation format [O]:** the model writes plain markdown links `[Title](fabric://<resourceId>)` after each claim, rendered as underlined inline links. There are no numbered chips. It even emitted `- [ ]` checklist syntax. Claims are cited at the source level, with no passage highlight [O]. Jumping to a passage is [U].
- **Quality [O]:** it confidently attributed "least privilege" to the 9-character stub note ("Least pr"). The tool result's `caption` said it was "likely least privilege". **Enrichment hallucination leaks into grounding** [I].
- **Approval gates [I from bundle]:** the socket event `TOOL_CONFIRMATION:REQUIRED` and the part type `tool-call-pending` exist. Not exercised [U].
- **Cross-surface notification [O]:** when an answer finishes, the workspace socket emits `ASSISTANT_MESSAGE:FINISHED {chatId, preview}`, so other tabs and devices learn about it.

## 4. Network and API

**Hosts [O]:** `fabric.so` (Next.js pages and `_next/static`), `api.fabric.so` (REST `/v2/*` plus socket.io). Third parties: Sentry, tunnelled first-party as `fabric.so/performance-status`; Amplitude, tunnelled as `fabric.so/amp`; Knock (`api.knock.app`, notifications feed and WebSocket, *blocked by the allow-list*, so recorded only); Rive animation wasm from unpkg and jsDelivr (blocked).

**Auth [O]:** the API calls carry no `authorization` header; they rely on cookies (`credentials: include`). Custom header names: `x-fabric-workspace`, `device`, `app-version`, `web-version`. Responses are `application/hal+json`.

**REST shapes [O] (keys and types only):**
- `POST /v2/resources/filter` `{order{property,direction}, limit:int, kind[]:string, rootTypes[]:string, parentId?:uuid, isRoot?:bool, includeRoots?:bool, includeRemainingCount?:bool, manualOrderingSortKey?:string, workspaceId:uuid}` → `{total, hasMore, nextCursor, resources[]}`
- `POST /v2/search` `{mode:"keyword", text:string, filters{ancestorIds[]:uuid}, pagination{page,pageSize}}`. It fires **on every keystroke with no debounce** [O].
- `POST /v2/chatbot` `{history[{role,content,parts}], protocol:"json", continue:bool, chatId:uuid, saveToHistory:bool, metadata{localId:uuid}, scope:"folder", folderId:uuid}`
- Also seen: `/v2/resources/:id{,/share-token,/permissions,/publish-links,/comments,/assets}`, `/v2/folders/:id/{counts,color-labels}`, `/v2/resource-tag-private/lookup`, `/v2/resources/user-pins/filter {board:"user:home"}`, `/v2/chatbot/warmup` (prefetched when the panel opens), `/v2/chatbot/chats/:id/{messages,seen}`, `DELETE /v2/chatbot/chats/:id` (bundle), and `PATCH /v2/chatbot/chats/:id {name,isPinned}` (bundle).

**Chat streaming [O]:** this is *not* SSE. One `fetch` POST returns a `text/plain` body of **newline-delimited JSON** events:
`{"type":"start",chatId,agentId,userMessageId,assistantMessageId}` → `{"type":"tool-call",toolCall{name,title,args,callId}}` ×N → `{"type":"tool-result",toolResult{callId,status,result}}` ×N → `{"type":"text",content}` ×~330 (token-sized deltas) → `{"type":"end",userMessageId,assistantMessageId,messageId}`. Bundle `case` labels also include `error` and `pending`.

**Realtime [O]:** socket.io (EIO=4). The handshake offers `upgrades:["websocket"]`, but in this session it **stayed on HTTP long-polling**. [I] The proxy or tunnel probably blocks the WS upgrade. Namespaces: `/timeline`, `/workspace/<workspaceId>`, `/resources/<resourceId>` (joined when a space opens). The connect payload is `{"X-Fabric-Workspace":<slug>}`. Events seen: `TIMELINE:ACTIVITY:UPDATED`, `RESOURCES:RELOAD`, `CLIENT:COUNT:CHANGED {count}` (presence), `SUBSCRIPTION:UPDATED {tier,status,entitlements{…}}`, `ASSISTANT_MESSAGE:FINISHED`. The bundle lists about 50 more (`RESOURCE:CREATED/MOVED/DELETED`, `NOTEPAD:EDITED`, `WIKI:GENERATION:STATUS:CHANGED`, `TASK:*`, `TOOL_CONFIRMATION:REQUIRED`, …). **The pattern is invalidation: events carry `{}` and the client refetches over REST** [O for RELOAD, I for the general rule].

**Notes sync [O]:** this is not a live CRDT socket. The Yjs state is pulled and pushed as **binary over REST** (`GET`, then `PATCH` on edit, returning 202). `NOTEPAD:EDITED` on the socket presumably prompts other clients to re-pull [I]. Whether a separate y-websocket or Hocuspocus channel is used for co-editing is [U]: none was seen and the bundle has no Hocuspocus string.

## 5. Front-end tech (bundles: 87 JS files, about 13 MB, downloaded from `fabric.so/_next/static`)

- **Next.js** (`__NEXT_DATA__`, `_next/static`, Sentry `sentry.javascript.nextjs` 10.44) with **React**. The compiled code shows **React Compiler** memo caches (`(0,r.c)(10)` slot arrays) [O], which implies React 19 [I].
- **Data:** TanStack React Query (`queryFn/queryKey/mutationFn` objects) [O]. **zustand** for client stores [O, string match].
- **Styling:** **styled-components** (`sc-` class names) plus **Radix** primitives (17 files) [O].
- **Editor:** **TipTap on ProseMirror** (`.tiptap.ProseMirror` on the note's contenteditable) with **Yjs** (`window["__ $YJS$ __"]`, a `ychange` mark) [O].
- **Canvas:** **tldraw** (163 references; tool ids `tool-arrow`, `tool-frame`, `tool-laser`, …) [O].
- **Chat client:** a custom NDJSON reader (`assistant-useChatbot-MessagesProvider`). [I] It is modelled on the Vercel AI SDK message/parts shape but is not that SDK.
- **REA CLI** (on the 13 core chunks: 1,290 modules, 30 endpoint nodes, 2 `new Worker` sites, `localStorage` and IndexedDB storage, plus `/engine.io`, `/v2/notepads`, `/v2/canvases`, `/v2/highlights`, `/v2/voicenotes`, `/exports/{exportId}`). It recovered only 3 page routes, so the route inventory is [U]. A run over all 87 files was cancelled at 12/87 on resource limits.

## 6. Answers to the teardown questions (ux-teardown §6, Fabric items 12–22)

12 Spaces, pinning and tags: see §1 and §2 [O]. Workspaces beyond the personal one: [U].  13 Shell layout and assistant dock: [O] §2.  14 Context chip: [O] it defaults to "Current space" and is announced in the thread when it changes. Accumulating extra context with + was not tested [U].  15 Answer format: [O] §3. Media timestamps: [U].  16 Approval and diff UI: [I] the event exists; not exercised [U].  17 Agent creation: [U] (not opened, to avoid settings changes).  18 Smart collections and AI tags: [O] AI tags suggested at capture.  19 Explore and canvas: [O] tldraw is present; not exercised.  20 Published-space visitor view: [U] (sharing is out of scope).  21 Technical: [O] §4–5.  22 Web clipper: [U] (it is an extension).

## 7. Blockers and incidents

- `api.knock.app`, unpkg and jsDelivr were blocked by the allow-list (by design). Notification bell data is therefore [U].
- **Deletion hung:** `POST /v2/resource/delete` never returned in 5 attempts (UI ×3, in-page fetch ×2, 60 s timeout each), for the space and for each child item. `GET`, `PATCH` and other `POST` calls worked. [I] There is a server-side or proxy issue specific to that endpoint. **The test space and its 2 assistant chats could not be deleted, and need manual deletion** (see the report to Daedalus).

## Evidence (img/)
`fabric-01-space-empty.png`, `fabric-02-link-capture-ai-tags.png`, `fabric-03-space-items.png`, `fabric-04-assistant-panel-scoped.png`, `fabric-05b-streaming.png`, `fabric-05-grounded-answer.png`, `fabric-06-inline-citations.png`, `fabric-07-scoped-keyword-search.png`, `fabric-08-actions-prompts.png`.
