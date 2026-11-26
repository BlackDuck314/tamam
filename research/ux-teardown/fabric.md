# UX teardown: Fabric (fabric.so)

- **Method:** public sources only, fetched 27 Nov 2026. robots.txt disallows `/home`, `/pricing$`, `/s/` and `/i/`, and none of those were fetched. The public user guide is served as Markdown at `fabric.so/guide/*.md` and indexed at `/llms.txt`.
- **Citation format:** tags such as [F3] map to the reference list. **[inference]** marks Daedalus's interpretation.
- **Docs caveat:** the guide pages for Pinning, Spaces, Tagging and Workspaces currently contain **Mintlify template placeholder text**, not Fabric content [F-pin][F-spaces][F-tag][F-ws]. Those topics are covered here from the marketing pages and must be verified while logged in.

---

## 1. Core objects, hierarchy, limits and sources

**Hierarchy:** `Workspace (personal or team) → Spaces → Folders → Items (notes, files, bookmarks, highlights, tasks, canvases, meeting notes)`. **Tags** and **smart collections** cut across this tree, and **Assistant chats** and **Agents (AIs)** sit alongside it.

- **Spaces and folders.** Spaces are "containers for projects, topics, or teams" with "customizable permissions and visual layouts". Folders provide "familiar hierarchical structure" [F-org].
- **Tags** apply to anything and work across folders and spaces [F-org].
- **Smart collections** are "dynamic folders that automatically populate based on content" [F-smart]. Smart fields (AI-filled custom properties) are marked "coming soon" [F-smart].
- **Items.** "Anything" can be stored. The types with enhanced support are:
  - editable in Fabric: notes and URL bookmarks;
  - read by the AI assistant and AI search: images, video, audio, text highlights, PDF, md, txt, html, ppt/pptx, ePub, docx, json and csv [F-files].
- **Canvas** is itself a file, so it can be foldered, tagged and searched. It **references** library items, so one file can appear on many canvases, or it **embeds** them [F-canvas].
- **Limits (individual plans)** [F-price]:

  | Plan | Price | Storage | AI usage | Extras |
  |---|---|---|---|---|
  | Plus | $8/mo | 50 GB | — | 100 spaces, 4 recordings a day |
  | Pro | $18/mo | 250 GB | 15× | web search, API, 10 scheduled AI jobs, 10 AIs |
  | Max | $54/mo | 1 TB | 45× | 50 jobs |

  Upload limits appear as 50 MB, 1 GB or 5 GB in different places on the page [F-price]. **Teams** costs $16/user/mo with pooled usage [F-teams]. AI usage resets monthly and can be topped up, including auto top-up below a threshold [F-usage].
- **AI usage accounting:** every item ingested consumes AI. A 10k-file Drive connection is called out as a drain [F-usage].

## 2. Layout and persistence

- **File-explorer shell.** A file explorer with spaces and folders, with view modes Grid, Masonry, Detailed, List and Kanban [F-search][F-org]. Right-click context menus work on items, spaces, multi-selections and empty space. A **floating bottom bar** offers bulk actions (share, tag, move, delete) and the Assistant entry point [F-basics][F-ai].
- **Assistant** is a panel that opens from any space, folder or item, from the floating bar's face icon [F-ai].
- **Alternate surfaces over the same library:**
  - **Canvas:** an infinite whiteboard with multiplayer cursors [F-canvas];
  - **Explore mode:** a pan-and-zoom spatial map with "Gather by…" grouping, "I'm feeling lucky" and related-item hopping [F-explore];
  - **Kanban** on any folder [F-org].
- **What persists:**
  - chat history: auto-named, renameable, pinnable and searchable by name [F-ai];
  - a paid-plan **Memory** of user facts, which can be told to forget [F-mem];
  - the library itself, which also mounts as a desktop drive with streaming and offline access [F-home].

## 3. AI interaction pattern

- **Location sets scope.** "Where you open the Assistant will set its context": in a folder, the context is that folder [F-ai]. Context can also be built up by hand:
  - "Add to Assistant context" to accumulate items;
  - "Ask about item" for single-item focus;
  - a multi-selection;
  - highlighted text from the editor.
  A grey **context chip** lists what is attached, with toggles and remove buttons [F-ctx]. *This is the most transferable pattern for Tamam.*
- **Citations:** "Every answer shows exactly where it came from. One click to verify" [F-asst]. Media answers link to **timestamps** in audio, video and YouTube [F-search].
- **Acting, not only answering.** The Assistant moves, tags, renames, creates and edits notes and tasks. For any modifying or deleting action **it shows a plan and asks for approval**. Document edits arrive as **green and red diffs that can be applied per change or all at once** [F-ai][F-asst].
- **Responses become resources:** a one-click "turn answer into a new note" [F-asst].
- **Custom actions** are reusable prompts invoked with "/" [F-actions].
- **Model choice:** a multi-model picker (Gemini, OpenAI, Claude, DeepSeek, xAI, Qwen and others) [F-asst].
- **Web search** happens automatically when the answer is "likely not inside your Fabric", or on request (Pro and above) [F-web].
- **Agents (AIs):**
  - named personas, each with its own **email inbox**;
  - scheduled jobs ("Monday morning brief", "check Reddit");
  - per-agent **scoped access** to folders;
  - **tool permissions** and **approval gates** for sensitive actions [F-agents][F-home].
- **Unlike NotebookLM, there are no first-class generated media artefacts** (audio overviews, decks, quizzes). Outputs are notes, edits, tasks and published pages [inference from the feature list at F-sitemap].

## 4. Capture, organisation and retrieval

- **Capture** [F-basics][F-clip][F-mobile]:
  - drag, paste, upload;
  - connections (200+ integrations claimed) [F-home];
  - email-to-Fabric;
  - MCP;
  - a **web clipper** for Chrome, Firefox and Safari (save page, region or full-page screenshot, "Add highlight to Fabric" from the context menu);
  - mobile share sheet, voice notes and photo capture;
  - a meeting notetaker;
  - handwriting scanner and RSS features [F-sitemap].
- **Organisation:**
  - automatic metadata (type, concepts, colours);
  - AI tag and location suggestions;
  - automatic renaming;
  - smart collections;
  - the stated philosophy "organize as much or as little as you want" [F-smart][F-org][F-usage].
- **Pinning:** pinned chats are documented [F-ai]. Item and space pinning exists as a guide page, but the content is a placeholder [F-pin].
- **Retrieval (search):**
  - semantic natural-language search, with quotes for exact match;
  - filters by tag, folder and kind with no text needed;
  - "Explore similar files";
  - **search by colour**;
  - reverse image search;
  - transcript search with timestamps.
  "Search-only" connections are keyword-searched through the provider's API, while "connected sources" are fully indexed [F-search].
- **Mobile:** iOS and Android give near-full parity, minus Kanban, list view and Follow [F-mobile].

## 5. Collaboration and sharing

- **Scope and inheritance:** any item, folder or space can be shared, and permissions inherit downward [F-share].
- **Roles:** View, Comment, Edit (can manage members) and Owner [F-share]. Marketing also mentions an "admin" role [F-collab].
- **Invites:** by link, or by single-use email invite [F-share].
- **Live collaboration:**
  - live cursors and presence;
  - **Follow mode**: see what a teammate sees;
  - threaded comments and **anchored annotations** on PDF, md, notes, JSON, HTML and txt, with @mentions;
  - an activity history [F-collab][F-annot].
- **Canvas visibility:** referenced items respect each viewer's file permissions, while embedded items are visible to everyone with canvas access [F-canvas].
- **Publishing:** an item or a whole space becomes a public page or portal. Visitors get **built-in search and an AI assistant**, plus optional download, cloning and SEO indexing. Password protection, link analytics and custom domains are available [F-pub][F-home].

## 6. Why it feels like a workspace rather than a chat, and lessons for Tamam

**Why it reads as a workspace:**
1. The library is primary. AI is a contextual layer summoned *where you are* [F-ai].
2. One corpus, many projections: explorer, canvas, kanban, explore map and published portal [F-canvas][F-explore][F-org][F-pub].
3. The AI acts on the workspace, behind approval gates and diffs [F-ai].
4. Background agents keep working when the user is away [F-agents].

**Adopt:**
- the context chip (location-derived plus accumulated, each part toggleable);
- plan, approve, apply diffs;
- answer-to-note;
- referenced versus embedded items on a canvas;
- smart collections;
- similarity and explore hopping;
- scoped agents with approval gates;
- publishing a space as a portal with an embedded assistant (relevant to scenario step 10).

**Avoid:**
- Breadth sprawl: drive, notes, tasks, meetings, kanban, canvas and agents all in one product. The research flow is diluted [inference].
- Opaque "AI usage" units that bill ingestion [F-usage].
- No generated study or presentation artefacts, so a hand-off to presentation would need another tool [inference].
- Exports that drop tags, comments and chats, with no re-import [F-export].

## 7. API, export, import and integrations

- **REST API (Pro and Team):** API key authentication. It covers notes, bookmarks, files, folders, tags, tasks and search, plus a "memories" endpoint (`{source, content}` returns memory IDs) [F-api][F-apiguide]. Docs are at developers.fabric.so [F-api].
- **MCP server:** `https://mcp.api.fabric.so/mcp`, remote HTTP with OAuth, listed in the Claude directory. Setup is documented for Claude Code, Claude Desktop and Cursor [F-mcp]. A **CLI** also exists [F-sitemap].
- **Import:** Evernote, Notion, MyMind, Raindrop, Pocket, and browser bookmarks from Chrome, Safari, Firefox and Edge [F-import]. Readwise is also listed as a connection [F-guide-index].
- **Export:**
  - a space or folder, or the whole account, delivered as an emailed link;
  - notes become HTML, and bookmarks and highlights become single HTML files;
  - tags, metadata, comments and chats are **not** exported;
  - no re-import [F-export].

## 8. Technical hints (all [inference] unless stated)

- **Marketing site:** **Framer**, hosted on **Vercel** (`server: Vercel`, region eu-west-3; thousands of `framer` markers in the HTML) [F-hdr].
- **Docs:** **Mintlify** (stated in the footer). The docs config exposes the docs repo as GitHub `futurebrowser/docs`, which suggests the company's earlier name or GitHub org was "FutureBrowser" [F-guide-index].
- **App:** the app at `/home` was not inspected (robots disallow). The desktop "drive mount" with streaming [F-home] implies a native sync client (FUSE/File Provider style) [inference].
- **Indexing model:** a split between search-only (provider API) and connected-source (fully indexed) connections suggests a vector index fed by an ingestion pipeline that bills per item [F-search][F-usage] [inference].
- **Streaming:** the chat streaming method is unknown. *Verify while logged in (SSE versus WebSocket; the live-cursor transport).*

## References

- [F-home] https://fabric.so/
- [F-sitemap] https://fabric.so/sitemap_en.xml
- [F-guide-index] https://fabric.so/guide/introduction (and https://fabric.so/llms.txt)
- [F-basics] https://fabric.so/guide/the-basics.md
- [F-ai] https://fabric.so/guide/AI-and-assistant/basics.md
- [F-ctx] https://fabric.so/guide/AI-and-assistant/setting-context.md
- [F-mem] https://fabric.so/guide/AI-and-assistant/memory.md
- [F-actions] https://fabric.so/guide/AI-and-assistant/actions.md
- [F-usage] https://fabric.so/guide/AI-and-assistant/AI-usage.md
- [F-web] https://fabric.so/guide/AI-and-assistant/web-search.md
- [F-search] https://fabric.so/guide/features/smart-search.md
- [F-canvas] https://fabric.so/guide/features/canvas.md
- [F-explore] https://fabric.so/guide/features/explore-mode.md
- [F-share] https://fabric.so/guide/features/sharing.md
- [F-pub] https://fabric.so/guide/features/publishing.md
- [F-annot] https://fabric.so/guide/features/annotations.md
- [F-export] https://fabric.so/guide/import-and-export/exporting.md
- [F-import] https://fabric.so/guide/import-and-export/importing.md
- [F-files] https://fabric.so/guide/supported-files.md
- [F-apiguide] https://fabric.so/guide/ai-tools/API-setup.md
- [F-mcp] https://fabric.so/guide/ai-tools/MCP-setup.md
- [F-clip] https://fabric.so/guide/apps-and-extensions/browser-extension.md
- [F-mobile] https://fabric.so/guide/apps-and-extensions/mobile.md
- [F-pin] https://fabric.so/guide/customization/pinning.md (placeholder content)
- [F-spaces] https://fabric.so/guide/customization/spaces.md (placeholder content)
- [F-tag] https://fabric.so/guide/essentials/tagging.md (placeholder content)
- [F-ws] https://fabric.so/guide/essentials/workspaces.md (placeholder content)
- [F-asst] https://fabric.so/features/ai-assistant
- [F-agents] https://fabric.so/features/agents
- [F-org] https://fabric.so/features/organization
- [F-smart] https://fabric.so/features/smart-organization
- [F-collab] https://fabric.so/features/collaboration
- [F-api] https://fabric.so/features/api
- [F-price] https://fabric.so/pricing-and-plans-for-individuals
- [F-teams] https://fabric.so/pricing-and-plans-for-teams
- [F-cl] https://fabric.so/info/changelog (latest entries Sep–Oct 2026: new uploader, video player)
- [F-hdr] `curl -I https://fabric.so/` and the homepage HTML (fetched 2026-11-27)
