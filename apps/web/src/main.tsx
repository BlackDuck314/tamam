import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { JsonThreadApi } from "./api/threadApi.js";
import { seedThreads } from "./api/seed.js";
import { HttpComposerApi } from "./email/composerApi.js";
import { FakeInbox, StubReader } from "./inbox/fakeInbox.js";

// S1 wiring: stub API persisted in localStorage, FAKE inbox, stubbed Reader, composer over same-origin /api/composer. S1-08/S1-05 swap these
// for the api BFF client without touching the shell.
const api = new JsonThreadApi(globalThis.localStorage, seedThreads);
const root = document.getElementById("root");
if (root) createRoot(root).render(<App api={api} inbox={new FakeInbox()} reader={new StubReader()} composer={new HttpComposerApi()} />);
