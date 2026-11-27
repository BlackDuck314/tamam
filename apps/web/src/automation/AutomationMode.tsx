/**
 * Automation designer mode (S1-14; ux-spec §4.9/§4.10, wireframes 09/10). Design, conversational:
 *
 *  left    chat "Describe the flow" (the dock is merged here; the shell collapses the dock to the avatar, ux D5)
 *  centre  xyflow canvas: each block shows its brain resolution; click → inspector, drag → reorder where the schema allows
 *  right   palette filtered by the signed-in person's permission sets (other domains are absent) / block inspector
 *  bottom  dry run (flow runtime, no external sends) and the FIXED activation frame (FxApprovalFrame) bound to the
 *          standing approval over this exact version hash; Karim's one-tap link (sandbox: shown as Karim's inbox)
 *
 * Every edit saves a NEW draft version server-side. Nothing here can activate: only the gold button inside the fixed
 * frame signs the owner's part of the standing approval. A refused request shows the fixed FxPolicyNotice.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Background, Handle, MarkerType, Position, ReactFlow, applyNodeChanges, type Edge, type Node, type NodeChange, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { BrakesState } from "../api/threadApi.js";
import { FxApprovalFrame, FxPolicyNotice, type ApprovalPhase, type ApprovalRecord } from "../registry/controls/index.js";
import { isFlowRefusal, isNeedsHuman, type Activation, type DryRun, type Edit, type FlowApi, type FlowBlock, type FlowRefusal, type PaletteItem, type VersionView } from "./flowApi.js";
import { NODE_W, ghostNode, layout, reorderFromDrop, type BlockData } from "./layout.js";

type ChatItem = { who: "you" | "tam"; text: string } | { who: "refusal"; refusal: FlowRefusal };
type BlockNode = Node<BlockData, "block">;

function BlockNodeView({ data, selected }: NodeProps<BlockNode>) {
  return (
    <div className={`flow-block tone-${data.tone}${selected ? " selected" : ""}`} data-testid={`block-${data.blockId}`} data-tone={data.tone} style={{ width: NODE_W }}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="flow-block-title">{data.tone === "approval" ? <span aria-hidden="true">🔒 </span> : null}{data.title}</div>
      <div className="flow-block-sub">{data.sub}</div>
      {data.resolution ? <div className="flow-block-res" data-testid={`resolution-${data.blockId}`} title={data.resolution}>{data.resolution}</div> : null}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
const NODE_TYPES = { block: BlockNodeView };

const PALETTE_GROUPS: [string, (p: PaletteItem) => boolean][] = [
  ["Triggers", (p) => p.kind === "trigger"],
  ["Flow", (p) => p.kind === "wait" || p.kind === "condition" || p.kind === "approval"],
  ["Actions", (p) => p.kind === "action"],
];
const ADDABLE = new Set(["wait.days", "condition.not_completed", "action.notify_owner"]);

export function Palette({ items, role, onAdd, canAdd }: { items: PaletteItem[]; role: string; onAdd: (id: string) => void; canAdd: boolean }) {
  return (
    <section className="card auto-palette" aria-label="Palette" data-testid="palette">
      <h2>Palette</h2>
      <p className="muted small">Allowed for {role}</p>
      {PALETTE_GROUPS.map(([g, f]) => {
        const xs = items.filter(f);
        return xs.length ? (
          <div key={g}>
            <h3 className="section-h">{g}</h3>
            <ul className="palette-list">
              {xs.map((p) => (
                <li key={p.id}>
                  <button type="button" className={`chip palette-item tone-${p.kind}`} data-palette-id={p.id} title={p.inCatalogue ? p.hint : `${p.hint} (describe it to Tam)`}
                    disabled={!canAdd || !ADDABLE.has(p.id)} onClick={() => onAdd(p.id)}>{p.label}</button>
                </li>
              ))}
            </ul>
          </div>
        ) : null;
      })}
      <p className="muted small" data-testid="palette-footer">Showing blocks allowed for {role}. Other domains (payroll, finance, IT) are not shown.</p>
    </section>
  );
}

export function Inspector({ block, version, onEdit, onClose, busy }: { block: FlowBlock; version: VersionView; onEdit: (e: Edit) => void; onClose: () => void; busy: boolean }) {
  const d = version.definition;
  const tpl = block.kind === "action" && block.op === "mail.send_template" ? d.templates[block.template] : undefined;
  const [days, setDays] = useState(block.kind === "wait" ? String(block.days) : "");
  const [subject, setSubject] = useState(tpl?.subject ?? "");
  const [body, setBody] = useState(tpl?.body ?? "");
  const moveable = "after" in block;
  return (
    <section className="card auto-inspector" aria-label={`Inspector: ${block.id}`} data-testid="inspector">
      <div className="inspector-head"><h2>Inspector · {block.kind}</h2><button type="button" className="btn btn-small" onClick={onClose}>Palette</button></div>
      <p className="muted small" data-testid="inspector-resolution">{version.resolutions[block.id] ?? ""}</p>
      {block.kind === "wait" ? (
        <form className="inspector-form" onSubmit={(e) => { e.preventDefault(); const n = Number(days); if (Number.isInteger(n) && n >= 1 && n <= 365) onEdit({ op: "set_wait", block: block.id, days: n }); }}>
          <label className="field"><span className="muted small">Days</span><input aria-label="Wait days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></label>
          <p className="muted small">was {block.days}</p>
          <button type="submit" className="btn btn-primary" disabled={busy || Number(days) === block.days}>Save as new version</button>
        </form>
      ) : null}
      {tpl && block.kind === "action" && block.op === "mail.send_template" ? (
        <form className="inspector-form" onSubmit={(e) => { e.preventDefault(); onEdit({ op: "set_template", name: block.template, subject, body }); }}>
          <p className="muted small">To: the joiner only (trigger.person). Recipients cannot be edited.</p>
          <label className="field"><span className="muted small">Subject</span><input aria-label="Template subject" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
          <textarea aria-label="Template body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          <button type="submit" className="btn btn-primary" disabled={busy || (subject === tpl.subject && body === tpl.body)}>Save as new version</button>
        </form>
      ) : null}
      {block.kind === "approval" ? <p className="small">Approvers: owner + manager(owner). Activation seals this exact version; any edit needs a new approval.</p> : null}
      {moveable ? (
        <div className="inspector-actions">
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => onEdit({ op: "move", block: block.id, dir: "up" })}>Move earlier</button>
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => onEdit({ op: "move", block: block.id, dir: "down" })}>Move later</button>
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => onEdit({ op: "remove", block: block.id })}>Remove</button>
        </div>
      ) : null}
    </section>
  );
}

export function DryRunPanel({ dry }: { dry: DryRun | null }) {
  return (
    <section className="card auto-dry" aria-label="Dry run" data-testid="dry-run">
      <h2>Dry run <span className="chip chip-ok">no external sends</span></h2>
      {dry ? (
        <>
          <p className="muted small">Simulated for the {dry.joiners.length} upcoming joiners from the directory: {dry.joiners.map((j) => j.name).join(", ")}.</p>
          <ol className="dry-list">
            {dry.messages.map((m, i) => (
              <li key={i} data-testid="dry-message"><span className="mono small">{m.step}</span> → {m.to}: <strong>{m.subject}</strong></li>
            ))}
          </ol>
        </>
      ) : <p className="muted small">Press Test to see every message the flow would send, and to whom. Nothing is sent.</p>}
    </section>
  );
}

/** Map the server's activation record to the FIXED approval frame's record (shell code, not generated). */
export function activationRecord(a: Activation): ApprovalRecord {
  return {
    id: a.approvalId as `apv_${string}`, verb: "Activate",
    effect: `Activate "${a.flowName}" v${a.version}: standing approval for this version only`,
    recipients: ["New joiners (trigger.person, internal)", "You (completion notice)"],
    contentExcerpt: `Triggers: ${a.triggers.join(", ")} · Templates: ${a.templates.join(" | ")}`,
    contentSha256: a.contentSha256,
    policy: { ruleId: a.ruleId, preconditions: ["validated against the action catalogue", "internal recipients only"] },
    approvers: a.approvers.map((x) => ({ name: x.id === a.approvers[0]?.id ? `${x.name} (you)` : `${x.name} (one-tap link)`, status: x.status })),
    facts: [{ label: "Version", value: `v${a.version} · ${a.versionId}` }, { label: "Standing", value: "bound to this hash; any edit creates a new version that needs approval again" }],
  };
}

export function AutomationMode({ api, brakes, threadId, role }: { api: FlowApi; brakes: BrakesState; threadId?: string; role: string }) {
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [text, setText] = useState("");
  const [version, setVersion] = useState<VersionView | null>(null);
  const [palette, setPalette] = useState<PaletteItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [dry, setDry] = useState<DryRun | null>(null);
  const [act, setAct] = useState<Activation | null>(null);
  const [phase, setPhase] = useState<ApprovalPhase>("pending");
  const [ghost, setGhost] = useState<FlowRefusal | null>(null);
  const [didNotDo, setDidNotDo] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nodes, setNodes] = useState<BlockNode[]>([]);
  const logRef = useRef<HTMLOListElement>(null);
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [chat]);

  useEffect(() => { void api.palette().then(setPalette, () => setPalette([])); }, [api]);

  const laid = useMemo(() => (version ? layout(version.definition, version.resolutions) : { nodes: [], edges: [] }), [version]);
  useEffect(() => {
    const ns: BlockNode[] = laid.nodes.map((n) => ({ id: n.id, type: "block", position: n.position, data: n.data, selected: n.id === selected }));
    if (ghost) { const g = ghostNode("Set up payroll record", ghost.domain, laid.nodes); ns.push({ id: g.id, type: "block", position: g.position, data: g.data, draggable: false, selectable: false }); }
    setNodes(ns);
  }, [laid, ghost, selected]);
  const edges: Edge[] = useMemo(() => laid.edges.map((e) => ({ ...e, type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed } })), [laid]);

  const say = (x: ChatItem) => setChat((c) => [...c, x]);
  const adopt = (v: VersionView) => { setVersion(v); setDry(null); if (act && act.versionId !== v.versionId) { setAct(null); setPhase("pending"); } };

  const onDescribe = async () => {
    const t = text.trim();
    if (!t) return;
    setText(""); setError(null); setBusy(true); say({ who: "you", text: t });
    try {
      const r = await api.draft(t, version?.flowId);
      if (isFlowRefusal(r)) {
        say({ who: "refusal", refusal: r });
        say({ who: "tam", text: version ? `I didn't add anything. Your v${version.version} flow is unchanged.` : "I didn't add anything." });
        setGhost(r); setDidNotDo((n) => n + 1);
      } else if (isNeedsHuman(r)) {
        for (const n of r.notices) say({ who: "tam", text: n });
        say({ who: "tam", text: `I couldn't turn that into a valid flow, so I saved nothing. Please rephrase or edit the blocks. (${r.errors.slice(0, 2).join("; ")})` });
      } else {
        setGhost(null);
        adopt(r.version);
        const d = r.version.definition;
        say({ who: "tam", text: `Drawn as v${r.version.version} draft, validated against the action catalogue. "${d.name}": ${r.version.resolutions["t1"] ?? ""}. "This course" = ${d.course.version}. Activation needs you and your manager.` });
        for (const n of r.notices) say({ who: "tam", text: n });
        for (const u of r.unsupported) say({ who: "tam", text: `Not drawn yet: ${u}.` });
      }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const onEdit = useCallback(async (e: Edit) => {
    if (!version) return;
    setBusy(true); setError(null);
    try {
      const r = await api.edit(version.versionId, e);
      if (isFlowRefusal(r)) { say({ who: "refusal", refusal: r }); return; }
      if (r.versionId !== version.versionId) say({ who: "tam", text: `Saved v${r.version} as a new draft (v${version.version} is unchanged${version.state === "active" ? " and still live" : ""}). It needs approval again before it can run.` });
      adopt(r);
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }, [api, version, act]);

  const onDryRun = async () => {
    if (!version) return;
    setBusy(true);
    try { setDry(await api.dryRun(version.versionId)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const onRequestActivation = async () => {
    if (!version) return;
    setBusy(true); setError(null);
    try {
      const r = await api.requestActivation(version.versionId);
      if (isFlowRefusal(r)) { say({ who: "refusal", refusal: r }); return; }
      setAct(r); setPhase("pending");
      say({ who: "tam", text: `Activation needs your tap and ${r.approvers.slice(1).map((x) => x.name).join(", ")}'s approval, over exactly this version (sha256:${r.contentSha256.slice(0, 8)}…). I sent the one-tap link.` });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const onApprove = async (id: string) => {
    setPhase("working");
    try {
      const r = await api.approve(id, threadId);
      setAct(r);
      if (r.activated && r.verified) setPhase("verified");
    } catch (e) { setPhase("failed"); setError((e as Error).message); }
  };
  // While the other approver has not signed, follow the record (no client-side state decides activation).
  useEffect(() => {
    if (!act || phase !== "working" || (act.versionState === "active" && act.registrationVerified)) return;
    const h = setInterval(() => {
      void api.activation(act.approvalId).then((a) => {
        setAct(a);
        if (a.versionState === "active" && a.registrationVerified) {
          setPhase("verified");
          void api.get(a.versionId).then(setVersion);
        }
      }, () => undefined);
    }, 800);
    return () => clearInterval(h);
  }, [api, act, phase]);

  const onNodesChange = useCallback((cs: NodeChange<BlockNode>[]) => setNodes((ns) => applyNodeChanges(cs, ns)), []);
  const selBlock = version && selected ? version.definition.blocks.find((b) => b.id === selected) : undefined;
  const live = version?.state === "active";
  const nextJoiner = dry?.joiners[0] ?? null;

  return (
    <div className="auto-mode" data-testid="automation-mode">
      <section className="card auto-chat" aria-label="Describe the flow">
        <header className="auto-chat-head"><h2>Describe the flow</h2><span className="chip small" title="The dock is collapsed to the avatar in this mode (ux D5)">dock merged here</span></header>
        <ol ref={logRef} className="auto-chat-log" aria-live="polite" data-testid="designer-chat">
          {chat.map((m, i) => m.who === "refusal" ? (
            <li key={i} className="chat-fx" data-testid="refusal">
              <FxPolicyNotice domain={m.refusal.domain} ruleId={m.refusal.ruleId} yourDomains={role === "training-lead" ? "training" : role}
                owner={m.refusal.domainOwner ? `${m.refusal.domainOwner.name}, ${m.refusal.domainOwner.title}` : "IT admin"} auditId={`${m.refusal.auditEvent} · ${m.refusal.decisionId ?? ""}`} />
            </li>
          ) : <li key={i} className={`chat-msg chat-${m.who}`}>{m.text}</li>)}
        </ol>
        <form className="auto-chat-form" onSubmit={(e) => { e.preventDefault(); void onDescribe(); }}>
          <label htmlFor="flow-chat" className="sr-only">Describe the automation</label>
          <textarea id="flow-chat" rows={3} value={text} placeholder={version ? "Describe a change…" : "Describe the automation…"} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void onDescribe(); } }} />
          <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>Draw</button>
        </form>
      </section>

      <section className="auto-centre" aria-label="Flow">
        <header className="auto-head">
          <h2 data-testid="flow-name">{version?.definition.name ?? "New automation"}</h2>
          {version ? <span className={`pill ${live ? "pill-live" : "pill-active"}`} data-testid="version-pill" data-version-id={version.versionId}>v{version.version} {live ? "live" : version.state === "pending_activation" ? "awaiting approval" : "draft"}</span> : null}
          {version ? <span className="muted small">validated ✓ against the action catalogue · <span className="mono" dir="ltr">sha256:{version.sha256.slice(0, 8)}…</span></span> : null}
          <span className="spacer" />
          {didNotDo ? <span className="chip" data-testid="did-not-do">Did not do +{didNotDo}</span> : null}
          <button type="button" className="btn" disabled={!version || busy} onClick={() => void onDryRun()}>▶ Test (dry run)</button>
          <button type="button" className="btn btn-primary" disabled={!version || busy || live || brakes.held} onClick={() => void onRequestActivation()}>Request activation</button>
        </header>
        <div className="auto-canvas" data-testid="flow-canvas">
          {version || ghost ? (
            <ReactFlow<BlockNode, Edge> nodes={nodes} edges={edges} nodeTypes={NODE_TYPES} onNodesChange={onNodesChange} fitView fitViewOptions={{ padding: 0.15 }}
              nodesConnectable={false} elementsSelectable proOptions={{ hideAttribution: true }} minZoom={0.4}
              onNodeClick={(_e, n) => { if (n.id !== "ghost_refused") { setSelected(n.id); setAnchor(n.id); } }}
              onNodeDragStop={(_e, n) => {
                const edit = version ? reorderFromDrop(version.definition, laid.nodes, n.id, n.position.x) : null;
                if (edit) void onEdit(edit); else setNodes((ns) => ns.map((x) => { const home = laid.nodes.find((l) => l.id === x.id); return home ? { ...x, position: home.position } : x; }));
              }}>
              <Background gap={24} size={1} />
            </ReactFlow>
          ) : <p className="muted empty">Describe the automation on the left; Tam draws it here, block by block, each with what the brain resolved it to.</p>}
        </div>
        <p className="muted small">Each block shows its brain resolution. Click a block to edit it; drag it before its previous block or past its next block to reorder (the server re-validates and saves a new version).</p>
        <div className="auto-bottom">
          <DryRunPanel dry={dry} />
          <div className="auto-fx">
            {act ? (
              <>
                <FxApprovalFrame testId="fx-activate" record={activationRecord(act)} brakes={brakes} phase={phase} onApprove={(id) => void onApprove(id)} />
                {phase === "working" ? <p className="muted small" role="status">Your part is signed. Waiting for {act.approvers.filter((x) => x.status === "pending").map((x) => x.name).join(", ")} (one-tap link).</p> : null}
                {act.simLinks?.length && phase !== "verified" ? (
                  <p className="card small sim-inbox" data-testid="sim-inbox" data-approval-id={act.approvalId} data-link={act.simLinks[0]!.token}>
                    [SIM] Karim&rsquo;s inbox: one-tap approval link received for v{act.version} (sha256:{act.contentSha256.slice(0, 8)}…). Judge sandbox only.
                  </p>
                ) : null}
              </>
            ) : <p className="muted small card">Activation appears here as a fixed approval frame once you request it.</p>}
          </div>
        </div>
        {phase === "verified" && live ? (
          <p className="done-line-gold" role="status" aria-live="polite" data-testid="automation-done">
            <span aria-hidden="true">✸</span> Tamam — automation live.{nextJoiner ? ` Next joiner on the list: ${nextJoiner.name}.` : ""}
            <span className="muted small">registration verified by read-back</span>
          </p>
        ) : null}
        {error ? <p className="error" role="alert">Could not complete: {error}. Nothing was activated or sent.</p> : null}
      </section>

      <aside className="auto-side">
        {selBlock && version ? <Inspector key={`${version.versionId}:${selBlock.id}`} block={selBlock} version={version} busy={busy} onEdit={(e) => void onEdit(e)} onClose={() => setSelected(null)} />
          : <Palette items={palette} role={role} canAdd={!!version && !busy && !!anchor} onAdd={(id) => { if (version && anchor) void onEdit({ op: "add", item: id, after: anchor }); }} />}
      </aside>
    </div>
  );
}
