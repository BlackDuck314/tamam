# UX teardown: Google NotebookLM (now branded "Gemini Notebook")

- **Method:** public sources only, fetched 27 Nov 2026 with curl. No login was used. robots.txt was respected: notebooklm.google allows all paths, and the app host only redirects to login.
- **Naming:** by late 2026 the help centre calls the product **"Gemini Notebook"**, served at notebook.google.com. notebooklm.google.com now 301-redirects to notebook.google.com [R-hdr]. "NotebookLM" is the 2024–25 name used in the blog posts.
- **Citation format:** tags such as [N3] map to URLs in the reference list at the end. **[inference]** marks Daedalus's interpretation; it is not a claim from the source.

---

## 1. Core objects, hierarchy, limits and sources

**Hierarchy:** `Notebook → Sources (including Notes-as-sources, auto-labelled into groups) → Chat (one private thread per user) → Studio artefacts`.

- **Notebook.** "A collection of sources for a specific project." Notebooks are strictly isolated: the product "can't access information across multiple notebooks at the same time" [N5]. Each notebook gets an auto-assigned emoji, which the user can change [N5].
- **Source.** "A copy or auto-synced version of the source document" [N6].
  - Supported types [N6]:
    - audio (MP3, WAV and others);
    - pasted text;
    - Google Docs;
    - Google Slides (≤100 slides);
    - Google Sheets (≤100k tokens);
    - images (avif … webp);
    - docx, txt, md, pdf, csv, pptx and ePub files;
    - Play Books ebooks and textbooks (text only);
    - web URLs;
    - public YouTube URLs;
    - Gemini chats.
  - Size limits: ≤500,000 words or ≤200 MB per source, and **50 sources per notebook on the Free plan** [N6].
  - Drive sources **auto-sync every few minutes**, and there is also a manual "Click to sync with Google Drive" [N6].
  - **Updating or deleting a source does not change artefacts already generated from it** [N6]. Artefacts are snapshots.
- **Source labels.** At 5 or more sources the product auto-labels and categorises them by topic. Users can add, rename, delete and move labels [N5][N6]. *This is the closest thing NotebookLM has to "folders/buckets" inside a notebook.*
- **Note.** A user-written or saved-from-chat note. Notes now **appear in the Sources panel and act as sources**: they can be cited, included in Q&A and fed into artefact generation, and a checkbox includes or excludes each one [N7]. Older notes in Studio can be converted into sources [N7]. A saved chat response keeps its tables and clickable citations, and becomes editable once its citations are removed [N3][N7].
- **Studio artefacts.** Audio Overview, Video Overview, Mind Map, Reports (FAQ, study guide, briefing doc, AI-suggested, interactive "Learning Overview"), Data Tables, Flashcards, Quizzes, Slide Decks, Infographics and **Sites** (interactive dashboards and tools) [N5][N8][N12][N13].
- **Usage limits** are compute-based: the quota refreshes every 5 hours, up to a weekly cap. Plans give 2× (AI Plus), 4× (AI Pro), and 5× or 20× AI Pro (Ultra) [N2]. Studio shows an **"expected AI usage cost" bar before generation**, plus a **"Generate later"** queue for when the quota is exhausted [N2].

## 2. Layout and persistence

- **Three panes:** **Sources** (left), **Chat** (centre) and **Studio** (right) [N5][N6]. The Dec 2024 redesign introduced this layout explicitly to make it "easier to manage sources, chat with AI, and create new content" [B1].
- On first open, the Chat panel shows **a generated summary of all sources** [N5]. Each source has a **Source Guide**, an auto-generated summary that opens from the left-hand source viewer [N6].
- **What persists:**
  - chat history, retained and private per user, with a "Delete Chat History" option [N3];
  - Studio artefacts, which stay listed and can be re-loaded [N9];
  - interactive Sites, which reopen with the user's own inputs [N13];
  - a blue "unread" dot on new artefacts that **persists across web sessions** [N5].
- **Background generation:** "generated in the background, so you can generate other artefacts concurrently or even navigate to other screens". Completion triggers a desktop notification and an animated tab title [N5][N9].
- You can listen to an Audio Overview while continuing to query sources and check citations [N9].

## 3. AI interaction pattern

- **Grounding.** Chat "only use[s] data from your sources". It refuses creative tasks that go beyond them: "can't answer this question" [N3]. The Web connected app can be switched off per notebook, so chat stops doing web research and uses only URLs the user has added [N4].
- **Citations.** Inline citation chips use direct quotes, text and images. Hovering shows the full quote, and clicking jumps to the passage in context [N3]. Data Table exports put the citations on a second sheet [N5].
- **Scoping.** The **source checkboxes** decide what the chat and artefacts see [N3][N6][N7]. Naming a source in the prompt narrows retrieval further [N6]. Selecting a mind-map node asks chat about that topic [N8].
- **Configure Chat.**
  - Styles: Default, Learning Guide, or Custom (a persona or role).
  - Response length.
  - Per-notebook connected-app toggles [N3][N4].
  - Custom instructions are a single set per notebook, synced across Gemini Notebook, Gemini and AI Mode [N15][N16].
- **Suggested actions.** Chat offers "suggested options" [N5] and feature chips for Mind Map and Audio Overview [N3][N8]. The "I'm Feeling Curious" button demonstrates the source-discovery agent [B2].
- **Source discovery.** "Discover sources" works from a typed research question: an agent finds and summarises web sources, which you add with one click [B2]. **Deep Research mode** produces a report plus the cited and uncited sources. You choose which to import, and the rest are discarded. You can keep working while it runs [N6].
- **Artefact customisation.** Every artefact takes a format, a language, a length and a free-text prompt. For Audio Overviews the formats are Deep Dive, Brief, Critique and Debate [N9]. "View custom prompt" shows the prompt behind any artefact, which makes generation inspectable [N5].
- **Interactive audio.** Users can join an Audio Overview by voice and ask the hosts questions [N9][B1].
- **Slide-deck co-creation** has an explicit **outline-review gate**:
  1. Generate an outline.
  2. Review it, batching all feedback.
  3. Click Proceed, after which the outline is locked.
  4. The deck is generated.
  5. Per-slide revisions run as a "Generate revised deck" pass, which **creates an entirely new deck**. "Sources are not taken into account during revisions" [N10].
  Decks can be presented in-app or exported as PDF [N10].
- **Auto-starter artefacts.** A report, flashcards, an audio overview or a deck may be generated automatically when sources are first added. These "do not contribute to limits" [N5].

## 4. Capture, organisation and retrieval

- **Capture:**
  - upload, Drive picker, URL paste (several URLs at once) or pasted text [N6];
  - Discover sources and Deep Research [N6][B2];
  - **Android share sheet** for websites, PDFs and YouTube [N11];
  - Gemini chats syncing in as read-only sources [N15].
  - No first-party browser extension is documented on the help centre [N1-index] [inference: capture relies on Gemini, AI Mode and mobile share instead].
- **Organisation:** auto-labels on sources [N6], notes as sources [N7], emoji per notebook [N5]. No tags or folders across notebooks were found in public docs [inference].
- **Retrieval:** the source checkbox selection, citations that jump into the source viewer, and Source Guides [N3][N6]. No cross-notebook search is documented, which is consistent with notebook isolation [N5].
- **Mobile:** an Android app (Android 10+) offers Q&A, offline audio, flashcards, infographics, decks and share-to [N11]. Mobile **cannot edit notes or show Mind Maps** [N7][N8].
- **Cross-surface:** notebooks appear automatically in Gemini Apps and in AI Mode in Google Search. Renames, sources and instructions sync across the three, but **chats do not** [N15][N16]. Grounding differs by surface: NotebookLM uses notebook sources only, while Gemini and AI Mode mix in more [N16].

## 5. Collaboration and sharing

- **Private sharing:** Viewer (read-only sources and notes) or Editor (add or remove sources and notes, reshare). Personal accounts can share with ≤50 users and cannot share with Google Groups [N5].
- **Chat View link:** hides sources and artefacts for a focused Q&A experience, but **does not revoke the underlying access** [N5][N14].
- **Link and public sharing:**
  - "Anyone with a link" notebooks appear on others' shared pages.
  - "Public" notebooks can appear in search results.
  - Public sharing is disabled for Workspace Enterprise and Education accounts [N9][N14].
  - Owners with paid plans get **usage analytics** on externally shared notebooks [N14].
  - **Featured notebooks** form a curated public gallery [N14].
- **Generation needs edit access:** generating or deleting artefacts requires edit access [N9][N10]. Each user's chat stays private [N3].
- **Per-user state on shared Sites:** "all users … see only their own site inputs" [N13].
- **Notifications:** none are sent when a notebook is shared with a group [N5].

## 6. Why it feels like a workspace rather than a chat, and lessons for Tamam

**Why it reads as a workspace:**
1. The corpus is a visible, persistent, checkable object (the left pane). The chat is subordinate to it [N5][N6].
2. Outputs are durable, typed artefacts in their own pane, not scrollback [N5].
3. Long jobs run in the background with notifications and unread dots [N5][N9].
4. Every claim links back to a passage [N3].
5. Notes close the loop: output becomes input [N7].

**Adopt:**
- notes-as-sources;
- checkbox scoping;
- quote-level citations;
- inspectable "view prompt";
- cost preview before generation;
- generate-later;
- outline-review gate before expensive artefacts;
- a Deep Research import picker (review, then import);
- auto-labelling of sources.

**Avoid:**
- **Hard notebook isolation.** Tamam's thesis is an organisational brain, so a desk must be able to draw on the brain [inference from vision doc §3].
- **Stale artefacts that don't track source changes** [N6]. Tamam should flag "sources changed since generated".
- **Revisions that regenerate the whole deck and ignore sources** [N10].
- **Chat View that only hides content** [N5]. Tamam's governance needs real ACLs.

## 7. API, export, import and integrations

- **Enterprise API (Pre-GA):** "Gemini Notebook for business", under the Discovery Engine `projects.locations.notebooks`. It supports create, get, list recent, delete and share notebooks; add and manage sources; create an audio overview; and a standalone podcast API. It requires the `roles/discoveryengine.notebookLmUser` role and a licence. CMEK, Model Armor and audit logging are covered in the same docs [N-API]. No consumer API is documented [inference].
- **Export:** reports go to Google Docs, and tables to Sheets (one tab per table; citations on a second tab). Exports **do not sync back** and do not inherit sharing [N5]. Decks export as PDF [N10]. Audio and mind maps can be downloaded [N8][N9].
- **Connected apps:** the chat can call other apps' "supported actions". They are connected per account and toggled per notebook [N4].
- **Import:** Drive, Play Books, YouTube, URLs and Gemini chats [N6][N15].

## 8. Technical hints (all [inference] unless stated)

- **Response headers:** `server: ESF` and a CSP report-uri of `/_/LabsTailwindUi/cspreport` with trusted-types enforced. The marketing site loads `gstatic.com/_/mss/boq-labs-tailwind/...` bundles [R-hdr]. This points to Google's internal **"boq" web-app framework** (server-rendered Closure/Wiz stack) under a Labs app called "LabsTailwind", rather than React or Next [inference].
- **Rendering:** fonts are Google Sans Flex and Material Symbols [R-hdr].
- **Generation pattern:** artefact generation is asynchronous and queued, with notifications and generate-later [N2][N5]. That suggests server-side job queues decoupled from the chat stream [inference]. Chat streaming was not observable without login. *Verify in the authenticated session (network tab: batchexecute / streaming RPC).*

## References

- [N1-index] https://support.google.com/notebooklm/ (help index)
- [N2] https://support.google.com/notebooklm/answer/17670842 (usage limits)
- [N3] https://support.google.com/notebooklm/answer/16179559 (chat)
- [N4] https://support.google.com/notebooklm/answer/18784282 (connected apps)
- [N5] https://support.google.com/notebooklm/answer/16206563 (create a notebook, Studio, sharing)
- [N6] https://support.google.com/notebooklm/answer/16215270 (sources, limits, Deep Research, labels)
- [N7] https://support.google.com/notebooklm/answer/16262519 (notes)
- [N8] https://support.google.com/notebooklm/answer/16212283 (mind maps)
- [N9] https://support.google.com/notebooklm/answer/16212820 (audio overview)
- [N10] https://support.google.com/notebooklm/answer/16757456 (slide decks)
- [N11] https://support.google.com/notebooklm/answer/16296687 (mobile app)
- [N12] https://support.google.com/notebooklm/answer/18323649 (reports)
- [N13] https://support.google.com/notebooklm/answer/18945748 (sites)
- [N14] https://support.google.com/notebooklm/answer/16322204 (public and featured notebooks)
- [N15] https://support.google.com/notebooklm/answer/17003757 (notebooks in Gemini Apps)
- [N16] https://support.google.com/notebooklm/answer/17513891 (notebooks in AI Mode)
- [N-API] https://cloud.google.com/gemini/enterprise/notebooklm-enterprise/docs/api-notebooks
- [B1] https://blog.google/technology/google-labs/notebooklm-new-features-december-2024/
- [B2] https://blog.google/technology/google-labs/notebooklm-discover-sources/
- [R-hdr] `curl -I https://notebooklm.google.com/` and the HTML of https://notebooklm.google/ (fetched 2026-11-27)
