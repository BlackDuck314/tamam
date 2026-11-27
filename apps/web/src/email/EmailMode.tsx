/**
 * Email mode (S1-12; ux-spec §4.5, wireframe 05-email). A stable habit surface: fixed layout, no generative parts.
 *
 *  left   normal composer: To via the people picker only, Cc, Subject, body (Tam drafts it, Noor edits), attachment chip
 *         (E8-S2: the deck export handed over by "Attach to email"; the server seals its sha256 into the content hash)
 *  right  "Find a time": free/busy strip for Noor + recipients, 3 conflict-free slot chips, rules card
 *  bottom FIXED approval frames (FxApprovalFrame) for Send and Send invite, bound to server approval records
 *
 * "Review" buttons only ask the server to build a pending approval over the exact content; the only buttons that
 * cause an external effect are the gold ones inside the fixed frames. Any edit after review discards the pending
 * record (a new review seals the new content).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BrakesState } from "../api/threadApi.js";
import { FxApprovalFrame, FxPolicyNotice, type ApprovalPhase, type ApprovalRecord } from "../registry/controls/index.js";
import { isRefusal, type ComposerApi, type FreeBusy, type Person, type Refusal } from "./composerApi.js";
import { FreeBusyStrip } from "./FreeBusyStrip.js";
import { RecipientPicker } from "./RecipientPicker.js";
import { pendingAttachments, usePendingAttachment } from "../deck/attachments.js";

interface Bound { record: ApprovalRecord; phase: ApprovalPhase; evidenceSeq?: number }

export function EmailMode({ api, brakes, topic, threadId }: { api: ComposerApi; brakes: BrakesState; topic: string; threadId?: string }) {
  const [to, setTo] = useState<Person[]>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [drafted, setDrafted] = useState<{ subject: string; body: string } | null>(null);
  const [fb, setFb] = useState<FreeBusy | null>(null);
  const [slot, setSlot] = useState(0);
  const [mail, setMail] = useState<Bound | null>(null);
  const [invite, setInvite] = useState<Bound | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const held = brakes.held;
  const attachment = usePendingAttachment(threadId);
  // A new or removed attachment changes the content: a pending (unpressed) approval no longer covers it.
  useEffect(() => { setMail((m) => (m && m.phase === "pending" ? null : m)); }, [attachment?.exportId]);
  const ids = useMemo(() => to.map((p) => p.id), [to]);

  useEffect(() => {
    let live = true;
    if (!ids.length) { setFb(null); return; }
    api.slots(ids).then((r) => { if (live) { setFb(r); setSlot(0); } }, (e: unknown) => live && setError(String((e as Error).message)));
    return () => { live = false; };
  }, [api, ids]);

  // Any edit invalidates a pending (not yet pressed) approval: the seal must cover the final content.
  const dropPendingMail = () => setMail((m) => (m && m.phase === "pending" ? null : m));
  const dropPendingInvite = () => setInvite((m) => (m && m.phase === "pending" ? null : m));

  const onDraft = async () => {
    setError(null);
    try {
      const d = await api.draft(ids, topic);
      setSubject(d.subject); setBody(d.body); setDrafted(d); dropPendingMail();
    } catch (e) { setError((e as Error).message); }
  };
  const onReviewSend = async () => {
    setError(null); setRefusal(null);
    try {
      const r = await api.prepareMail({ to: ids, subject, body, ...(attachment ? { attachment: { exportId: attachment.exportId } } : {}) });
      if (isRefusal(r)) setRefusal(r); else setMail({ record: r, phase: "pending" });
    } catch (e) { setError((e as Error).message); }
  };
  const chosen = fb?.slots[slot] ?? null;
  const onReviewInvite = async () => {
    if (!chosen) return;
    setError(null); setRefusal(null);
    try {
      const r = await api.prepareEvent({ attendees: ids, title: subject || topic, start: chosen.start, end: chosen.end, roomId: null });
      if (isRefusal(r)) setRefusal(r); else setInvite({ record: r, phase: "pending" });
    } catch (e) { setError((e as Error).message); }
  };
  const press = useCallback(async (which: "mail" | "invite", id: string) => {
    const set = which === "mail" ? setMail : setInvite;
    set((b) => (b ? { ...b, phase: "working" } : b));
    try {
      const r = await api.approve(id, threadId);
      set((b) => (b ? { ...b, phase: r.status === "done" && r.verify === "ok" ? "verified" : "failed", ...(r.evidenceSeq ? { evidenceSeq: r.evidenceSeq } : {}),
        record: { ...b.record, approvers: b.record.approvers.map((a) => ({ ...a, status: "approved" as const })) } } : b));
      if (which === "invite" && fb) void api.slots(ids).then(setFb);
    } catch (e) {
      set((b) => (b ? { ...b, phase: "failed" } : b));
      setError((e as Error).message);
    }
  }, [api, fb, ids]);

  const edited = drafted && (drafted.subject !== subject || drafted.body !== body);
  const firstName = to[0]?.name.split(" ")[0];
  const doneParts = [mail?.phase === "verified" ? `sent to ${firstName ?? "recipient"}` : null, invite?.phase === "verified" ? `review booked ${invite.record.facts?.[0]?.value.split("–")[0] ?? ""}` : null].filter(Boolean);
  const evidence = invite?.evidenceSeq ?? mail?.evidenceSeq;

  return (
    <div className="email-mode" data-testid="email-mode">
      <div className="email-cols">
        <section className="card composer" aria-label="Composer">
          <RecipientPicker api={api} label="To" value={to} onChange={(p) => { setTo(p); dropPendingMail(); dropPendingInvite(); }} />
          <div className="picker"><span className="picker-label muted">Cc</span><span className="muted">—</span></div>
          <label className="field"><span className="picker-label muted">Subject</span>
            <input aria-label="Subject" value={subject} onChange={(e) => { setSubject(e.target.value); dropPendingMail(); }} />
          </label>
          <textarea aria-label="Body" className="body" rows={10} value={body} onChange={(e) => { setBody(e.target.value); dropPendingMail(); }} />
          <div className="composer-foot">
            {attachment ? (
              <span className="chip" title={`sha256:${attachment.sha256}`} data-testid="attachment-chip" data-sha256={attachment.sha256}>
                <span aria-hidden="true">📎</span> {attachment.name} · <span className="mono" dir="ltr">sha256:{attachment.sha256.slice(0, 8)}…{attachment.sha256.slice(-4)}</span>
                <button type="button" className="btn btn-small" aria-label={`Remove attachment ${attachment.name}`} onClick={() => threadId && pendingAttachments.clear(threadId)}>✕</button>
              </span>
            ) : <span className="muted small" data-testid="no-attachment">No attachment (attach a deck from the Presentation editor)</span>}
            {drafted ? <span className="chip" data-testid="draft-chip">Tam draft{edited ? " · edited by you" : ""}</span> : null}
            <span className="spacer" />
            <button type="button" className="btn" disabled={!ids.length} onClick={() => void onDraft()}>Ask Tam to draft</button>
            <button type="button" className="btn btn-primary" disabled={held || !ids.length || !subject.trim() || !body.trim()} onClick={() => void onReviewSend()}>Review send</button>
          </div>
        </section>
        <aside className="email-side">
          <section className="card" aria-label="Find a time">
            <h2>Find a time <span className="muted small">today / tomorrow · 30 min · working hours</span></h2>
            {fb ? (
              <>
                <FreeBusyStrip fb={fb} day={chosen && new Date(chosen.start).getTime() - new Date(fb.window.start).getTime() >= 86_400_000 ? 1 : 0} chosen={chosen} />
                <p className="muted small">grey = busy · blue = chosen slot</p>
                <div role="radiogroup" aria-label="Suggested slots" className="slots">
                  {fb.slots.map((s, i) => (
                    <button key={s.start} type="button" role="radio" aria-checked={i === slot} className={`chip slot${i === slot ? " chosen" : ""}`}
                      onClick={() => { setSlot(i); dropPendingInvite(); }}>{s.label.replace(/^(\w{3}) \d+ \w{3} /, "$1 ")}</button>
                  ))}
                </div>
                <div className="fx-actions"><button type="button" className="btn btn-primary" disabled={held || !chosen} onClick={() => void onReviewInvite()}>Review invite</button></div>
              </>
            ) : <p className="muted small">Pick a recipient to see free/busy.</p>}
          </section>
          <section className="card rules" aria-label="Rules">
            <h3>Rules</h3>
            <p className="muted small">Internal recipients only in this build. Recipients come from the directory; typed addresses are not accepted. Nothing goes out until you press Send or Send invite.</p>
          </section>
        </aside>
      </div>
      {error ? <p className="error" role="alert">Could not complete: {error}. Nothing was sent.</p> : null}
      {refusal ? <FxPolicyNotice domain={`${refusal.ruleId}: ${refusal.reason}`} owner={refusal.domainOwner ?? "IT admin"} auditId={refusal.decisionId ?? ""} /> : null}
      <div className="fx-row">
        {mail ? <FxApprovalFrame testId="fx-send" record={mail.record} phase={mail.phase} brakes={brakes} onApprove={(id) => void press("mail", id)} /> : null}
        {invite ? <FxApprovalFrame testId="fx-invite" record={invite.record} phase={invite.phase} brakes={brakes} onApprove={(id) => void press("invite", id)} /> : null}
      </div>
      {doneParts.length ? (
        <p className="done-line-gold" role="status" aria-live="polite" data-testid="email-done">
          <span aria-hidden="true">✸</span> Tamam — {doneParts.join("; ")}
          {evidence ? <a className="internal-link" href={`#/audit/${evidence}`}>Evidence</a> : null}
          <span className="muted small">verified by read-back</span>
        </p>
      ) : null}
    </div>
  );
}
