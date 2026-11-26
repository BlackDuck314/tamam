/**
 * Composer API port for the Email mode (S1-12). The browser only ever sends brain person ids (picked from the
 * directory), never addresses; the server re-resolves addresses and seals the exact content.
 * `HttpComposerApi` talks to `/api/composer` on the same origin (CSP `connect-src 'self'`).
 */
import type { ApprovalRecord } from "../registry/controls/index.js";

export interface Person { id: string; name: string; title: string; email: string; internal: boolean }
export interface Draft { subject: string; body: string; by: string }
export interface Interval { start: string; end: string }
export interface FreeBusy {
  window: { start: string; end: string; utcOffsetMin: number; workingHours: [number, number] };
  people: { id: string; name: string; busy: Interval[] }[];
  slots: (Interval & { label: string })[];
}
export interface Refusal { refused: true; ruleId: string; reason: string; decisionId: string | null; domainOwner: string | null }
export type Prepared = ApprovalRecord | Refusal;
export interface ApproveResult { status: string; opId?: string; externalRef?: string; verify?: "ok" | "failed"; evidenceSeq?: number; detail?: string }

export interface ComposerApi {
  people(q: string): Promise<Person[]>;
  draft(to: string[], topic: string): Promise<Draft>;
  slots(withIds: string[]): Promise<FreeBusy>;
  prepareMail(input: { to: string[]; subject: string; body: string; attachment?: { name: string; sha256: string } }): Promise<Prepared>;
  prepareEvent(input: { attendees: string[]; title: string; start: string; end: string; roomId: string | null }): Promise<Prepared>;
  /** `threadId` lets the api publish the Verifier event for this thread on the Tam stream (done/gold, S1-10). */
  approve(approvalId: string, threadId?: string): Promise<ApproveResult>;
}

export const isRefusal = (p: Prepared): p is Refusal => "refused" in p;

export class HttpComposerApi implements ComposerApi {
  constructor(private readonly base = "/api/composer") {}
  private async call<T>(path: string, init?: { method: string; body: unknown }): Promise<T> {
    const r = await fetch(`${this.base}${path}`, init ? { method: init.method, headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) } : undefined);
    const json = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok && r.status !== 422) throw new Error(json.error ?? `composer API ${r.status}`);
    return json;
  }
  people(q: string) { return this.call<Person[]>(`/people?q=${encodeURIComponent(q)}`); }
  draft(to: string[], topic: string) { return this.call<Draft>("/draft", { method: "POST", body: { to, topic } }); }
  slots(withIds: string[]) { return this.call<FreeBusy>(`/slots?with=${withIds.map(encodeURIComponent).join(",")}`); }
  prepareMail(input: Parameters<ComposerApi["prepareMail"]>[0]) { return this.call<Prepared>("/mail", { method: "POST", body: input }); }
  prepareEvent(input: Parameters<ComposerApi["prepareEvent"]>[0]) { return this.call<Prepared>("/event", { method: "POST", body: input }); }
  approve(id: string, threadId?: string) { return this.call<ApproveResult>(`/approvals/${encodeURIComponent(id)}/approve`, { method: "POST", body: threadId ? { threadId } : {} }); }
}
