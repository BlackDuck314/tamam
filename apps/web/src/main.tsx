import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { JsonThreadApi } from "./api/threadApi.js";
import { seedThreads } from "./api/seed.js";
import { HttpComposerApi } from "./email/composerApi.js";
import { HttpFlowApi } from "./automation/flowApi.js";
import { HttpDeckApi } from "./deck/deckApi.js";
import { HttpResearchApi } from "./research/researchApi.js";
import { FakeInbox, StubReader } from "./inbox/fakeInbox.js";
import { HttpTamPort } from "./tam/tamStream.js";

// S1 wiring: stub thread API persisted in localStorage, FAKE inbox + stubbed Reader (S1-11 owns their swap), composer and
// the resident Tam stream over the same-origin api (/api/composer, /api/v1/tam, S1-25/S1-10). S1-08/S1-05 swap these
// for the api BFF client without touching the shell.
const api = new JsonThreadApi(globalThis.localStorage, seedThreads);
const root = document.getElementById("root");
if (root) createRoot(root).render(<App api={api} inbox={new FakeInbox()} reader={new StubReader()} composer={new HttpComposerApi()} flows={new HttpFlowApi()} research={new HttpResearchApi()} deck={new HttpDeckApi()} tam={new HttpTamPort()} />);
