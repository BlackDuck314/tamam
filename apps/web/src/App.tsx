/**
 * Workspace shell (S1-09): status bar · nav rail · work area (Home or thread) · Tam dock.
 * Routing is hash-based (#/home, #/t/{thr}) so the build is a static export for Cloudflare Pages.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BrakesState, ThreadApi } from "./api/threadApi.js";
import { inferResumeCondition } from "./api/threadApi.js";
import type { InboxRead, ReaderOutput, ReaderPort } from "./inbox/inboxPort.js";
import { activeView, type Mode, type Thread } from "./model/threads.js";
import { current, keyIntent, startSession, step, type RolodexSession } from "./model/rolodex.js";
import { GenRender, NavContext, type NavAction } from "./registry/generative/index.js";
import { FxKillSwitchBanner } from "./registry/controls/index.js";
import { Inbox, ParkedList, suggestionFromReader } from "./shell/Home.js";
import { ThreadView } from "./shell/ThreadView.js";
import { TamDock, type AvatarState } from "./shell/TamDock.js";

type Route = { name: "home" } | { name: "thread"; id: string };

function parseHash(h: string): Route {
  const m = /^#\/t\/([A-Za-z0-9_]+)/.exec(h);
  return m?.[1] ? { name: "thread", id: m[1] } : { name: "home" };
}

const USER = { name: "Noor Haddad", first: "Noor", role: "training-lead" as const };
const NAV: { id: string; label: string; icon: string; href: string; roles: readonly string[] }[] = [
  { id: "home", label: "Home", icon: "⌂", href: "#/home", roles: ["training-lead", "it-admin", "auditor"] },
  { id: "threads", label: "Threads", icon: "≡", href: "#/home", roles: ["training-lead", "it-admin"] },
  { id: "cockpit", label: "Cockpit", icon: "◎", href: "#/cockpit", roles: ["it-admin"] },
  { id: "audit", label: "Audit", icon: "✓", href: "#/audit", roles: ["it-admin", "auditor"] },
];

export function App({ api, inbox, reader }: { api: ThreadApi; inbox: InboxRead; reader: ReaderPort }) {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  const [threads, setThreads] = useState<Thread[]>([]);
  const [brakes, setBrakes] = useState<BrakesState>({ held: false });
  const [session, setSession] = useState<RolodexSession | null>(null);
  const [readerOut, setReaderOut] = useState<ReaderOutput | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const composerRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  const refresh = useCallback(async () => {
    setThreads(await api.list());
    setBrakes(await api.brakes());
  }, [api]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const onHash = () => { setRoute(parseHash(location.hash)); setSession(null); sessionRef.current = null; };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const thread = route.name === "thread" ? threads.find((t) => t.id === route.id) : undefined;
  const replace = useCallback((t: Thread) => setThreads((ts) => ts.map((x) => (x.id === t.id ? t : x))), []);

  const commitView = useCallback(async (viewId: string) => {
    if (!thread) return;
    // Optimistic: show immediately, persist in the background.
    replace({ ...thread, mru: [viewId, ...thread.mru.filter((v) => v !== viewId)] });
    replace(await api.touchView(thread.id, viewId));
  }, [api, thread, replace]);

  // Rolodex keys (FR-WS-3). Capture phase so Ctrl+Tab is seen before focusable children. The session
  // lives in a ref as well as state so a fast tap (keydown + keyup before React re-renders) commits.
  const sessionRef = useRef<{ s: RolodexSession; mod: "Control" | "Alt" } | null>(null);
  useEffect(() => {
    const set = (v: { s: RolodexSession; mod: "Control" | "Alt" } | null) => { sessionRef.current = v; setSession(v?.s ?? null); };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey && (e.key === "j" || e.key === "J")) { e.preventDefault(); composerRef.current?.focus(); return; }
      if (!thread) return;
      const intent = keyIntent(e);
      if (!intent) return;
      e.preventDefault();
      if (intent.kind === "jump") {
        const v = thread.views[intent.index];
        if (v) void commitView(v.id);
        return;
      }
      const prev = sessionRef.current?.s ?? startSession(thread.mru);
      set({ s: step(prev, intent.dir), mod: intent.modifier });
    };
    const up = (e: KeyboardEvent) => {
      const cur = sessionRef.current;
      if (cur && e.key === cur.mod) {
        const target = current(cur.s);
        set(null);
        if (target) void commitView(target);
      }
    };
    const blur = () => set(null);
    addEventListener("keydown", down, true);
    addEventListener("keyup", up, true);
    addEventListener("blur", blur);
    return () => { removeEventListener("keydown", down, true); removeEventListener("keyup", up, true); removeEventListener("blur", blur); };
  }, [thread, commitView]);

  const shownViewId = thread ? (session ? current(session) : undefined) ?? activeView(thread)?.id ?? "" : "";

  const startThreadFromMail = useCallback(async (mailId: string) => {
    const r = await reader.forMail(mailId);
    const t = await api.create({
      title: r?.topic ?? "New thread",
      origin: { kind: "mail", ref: mailId },
      firstMode: "plan",
      nextStep: r ? `Open the ${r.suggestedFirstMode === "research" ? "research desk" : "plan"}` : "Make a plan",
    });
    await refresh();
    location.hash = `#/t/${t.id}`;
    mainRef.current?.focus();
  }, [api, reader, refresh]);

  // Host dispatcher for generated nav actions: the only thing generated buttons can trigger.
  const onNav = useCallback((a: NavAction) => {
    const [verb, arg] = a.target.split(":");
    if (a.type === "dismiss" && arg) { setDismissed((d) => new Set(d).add(arg)); return; }
    if (a.type === "navigate" && verb === "start-thread" && arg) { void startThreadFromMail(arg); return; }
    if (a.type === "navigate" && verb === "open-mode" && thread && arg) { void api.openView(thread.id, arg as Mode).then(replace); }
  }, [startThreadFromMail, api, thread, replace]);

  const onPark = useCallback(async () => {
    if (!thread) return;
    await api.park(thread.id, inferResumeCondition(thread));
    await refresh();
    location.hash = "#/home";
  }, [api, thread, refresh]);

  const onResume = useCallback(async (id: string) => {
    await api.resume(id);
    await refresh();
    location.hash = `#/t/${id}`;
  }, [api, refresh]);

  const onSaveState = useCallback(async (viewId: string, s: Record<string, string>) => {
    if (!thread) return;
    replace(await api.saveViewState(thread.id, viewId, s));
  }, [api, thread, replace]);

  const onApprove = useCallback(() => setToast("The approval service is not connected yet (S1-07). Nothing was sent."), []);

  const suggestion = route.name === "home" && readerOut && !dismissed.has(readerOut.mailId) ? suggestionFromReader(readerOut) : null;
  const avatar: AvatarState = thread?.state === "done" && thread.evidence ? "done" : session ? "thinking" : suggestion ? "waiting" : thread?.state === "live" ? "working" : "idle";
  const scope = thread ? `Thread · ${thread.title} · ${thread.views.length} views · brain (read)` : "Inbox · this message · brain (read)";
  const nav = useMemo(() => NAV.filter((n) => n.roles.includes(USER.role)), []);

  return (
    <NavContext.Provider value={onNav}>
      <a className="skip" href="#main">Skip to view</a>
      <a className="skip" href="#tam-composer">Skip to Tam</a>
      <div className="app">
        <header className="topbar" role="banner">
          <span className="brand"><span aria-hidden="true">✸</span> Tamam</span>
          <span className="chip">example.test</span>
          {brakes.held ? <span className="chip chip-danger">⏸ Actions held</span> : <span className="chip chip-ok">● Actions running</span>}
          <span className="spacer" />
          <button type="button" className="chip" aria-label="Notifications tray: nothing needs you">🔔 Tray</button>
          <span className="chip">{USER.name} · {USER.role}</span>
        </header>
        <FxKillSwitchBanner brakes={brakes} />
        <nav className="rail" aria-label="Global">
          {nav.map((n) => (
            <a key={n.id} href={n.href} className={`rail-item${(route.name === "home" && n.id === "home") || (route.name === "thread" && n.id === "threads") ? " active" : ""}`}
              aria-current={route.name === "home" && n.id === "home" ? "page" : undefined}>
              <span aria-hidden="true">{n.icon}</span>
              <span className="rail-label">{n.label}</span>
            </a>
          ))}
        </nav>
        <main id="main" ref={mainRef} tabIndex={-1} className="work">
          {route.name === "home" ? (
            <div className="home">
              <div className="home-head"><span className="muted">Good morning, {USER.first}</span></div>
              <ParkedList threads={threads} onOpen={(id) => { location.hash = `#/t/${id}`; }} onResume={onResume} />
              <Inbox inbox={inbox} reader={reader} onReaderOutput={setReaderOut} />
            </div>
          ) : thread ? (
            <ThreadView thread={thread} shownViewId={shownViewId} rolodex={session} brakes={brakes}
              onSelect={(id) => void commitView(id)} onOpenMode={(m) => void api.openView(thread.id, m).then(replace)}
              onPark={() => void onPark()} onSaveState={onSaveState} onApprove={onApprove} />
          ) : (
            <p className="muted empty">Thread not found. <a className="internal-link" href="#/home">Back to Home</a></p>
          )}
        </main>
        <TamDock ref={composerRef} state={avatar} scope={scope} owner={USER.first}>
          {suggestion ? <div data-testid="request-suggestion"><GenRender spec={suggestion} /></div> : null}
          {thread?.state === "done" && thread.evidence ? (
            <p className="done-toast" role="status">Tamam — {thread.evidence.label}. <a className="internal-link" href={`#/audit/${thread.evidence.auditEventId}`}>Evidence</a></p>
          ) : null}
          {toast ? <p className="muted small" role="status">{toast}</p> : null}
        </TamDock>
      </div>
    </NavContext.Provider>
  );
}
