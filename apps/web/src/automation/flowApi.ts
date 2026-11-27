/**
 * Automation designer API port (S1-14). The browser sends words (chat) and structured edits; it never sends a
 * recipient. `HttpFlowApi` talks to `/api/v1/flows` on the same origin (CSP `connect-src 'self'`), behind S1-08 auth.
 */

export type FlowBlock =
  | { id: string; kind: "trigger"; on: "person.joined" | "course.completed" }
  | { id: string; kind: "wait"; after: string; days: number }
  | { id: string; kind: "condition"; after: string; test: "not_completed" }
  | { id: string; kind: "action"; after: string; op: "mail.send_template"; template: string; to: "trigger.person"; max_per_person?: 1 }
  | { id: string; kind: "action"; after: string; op: "notify.owner" }
  | { id: string; kind: "approval"; standing: true; approvers: string[] };

export interface FlowDefinition {
  schema: string; name: string; domain: string; course: { version: string; site: string };
  blocks: FlowBlock[]; templates: Record<string, { subject: string; body: string; vars: Record<string, string>; urlPrefix?: string }>;
  rate_limit: { sends_per_day: number };
}
export interface VersionView { flowId: string; versionId: string; version: number; state: string; sha256: string; definition: FlowDefinition; resolutions: Record<string, string>; approvalId: string | null }
export interface FlowRefusal { refused: true; ruleId: string; reason: string; domain: string; decisionId: string | null; domainOwner: { id: string; name: string; title: string } | null; auditEvent: string }
export interface NeedsHuman { needsHuman: true; errors: string[]; notices: string[] }
export interface Drafted { version: VersionView; notices: string[]; unsupported: string[] }
export type DraftOutcome = Drafted | FlowRefusal | NeedsHuman;
export interface PaletteItem { id: string; label: string; kind: string; domain: string; needs: string | null; inCatalogue: boolean; hint: string }
export interface DryRun { joiners: { id: string; name: string }[]; messages: { personId: string; step: string; to: string; subject: string; body: string }[] }
export interface Activation {
  approvalId: string; state: string; contentSha256: string; versionId: string; version: number; flowName: string; ruleId: string;
  approvers: { id: string; name: string; status: "pending" | "approved" }[]; expiresAt: string; triggers: string[]; templates: string[];
  recipientClass: string; versionState: string; registrationVerified: boolean; simLinks?: { approverId: string; token: string }[];
}
export type Edit =
  | { op: "set_wait"; block: string; days: number }
  | { op: "set_template"; name: string; subject: string; body: string }
  | { op: "move"; block: string; dir: "up" | "down" }
  | { op: "add"; item: string; after: string }
  | { op: "remove"; block: string };

export class FlowApiError extends Error {
  constructor(readonly status: number, message: string, readonly problems: string[] = []) {
    super(message);
    this.name = "FlowApiError";
  }
}

export interface FlowApi {
  palette(): Promise<PaletteItem[]>;
  draft(text: string, flowId?: string): Promise<DraftOutcome>;
  get(versionId: string): Promise<VersionView>;
  edit(versionId: string, e: Edit): Promise<VersionView | FlowRefusal>;
  dryRun(versionId: string): Promise<DryRun>;
  requestActivation(versionId: string): Promise<Activation | FlowRefusal>;
  activation(approvalId: string): Promise<Activation>;
  approve(approvalId: string, threadId?: string): Promise<Activation & { activated: boolean; verified: boolean }>;
}

export const isFlowRefusal = (x: unknown): x is FlowRefusal => !!x && typeof x === "object" && (x as { refused?: unknown }).refused === true;
export const isNeedsHuman = (x: unknown): x is NeedsHuman => !!x && typeof x === "object" && (x as { needsHuman?: unknown }).needsHuman === true;

export class HttpFlowApi implements FlowApi {
  constructor(private readonly base = "/api/v1/flows") {}
  private async call<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
    const r = await fetch(`${this.base}${path}`, init ? { method: init.method, headers: { "content-type": "application/json" }, body: JSON.stringify(init.body ?? {}) } : undefined);
    const json = (await r.json().catch(() => ({}))) as T & { error?: string; problems?: string[] };
    if (r.status === 422 && (isFlowRefusal(json) || isNeedsHuman(json))) return json;
    if (!r.ok) throw new FlowApiError(r.status, json.error ?? `flows API ${r.status}`, json.problems ?? []);
    return json;
  }
  async palette() { return (await this.call<{ items: PaletteItem[] }>("/palette")).items; }
  draft(text: string, flowId?: string) { return this.call<DraftOutcome>("/draft", { method: "POST", body: flowId ? { text, flowId } : { text } }); }
  get(versionId: string) { return this.call<VersionView>(`/versions/${encodeURIComponent(versionId)}`); }
  edit(versionId: string, e: Edit) { return this.call<VersionView | FlowRefusal>(`/versions/${encodeURIComponent(versionId)}/edit`, { method: "POST", body: { edit: e } }); }
  dryRun(versionId: string) { return this.call<DryRun>(`/versions/${encodeURIComponent(versionId)}/dry-run`, { method: "POST" }); }
  requestActivation(versionId: string) { return this.call<Activation | FlowRefusal>(`/versions/${encodeURIComponent(versionId)}/activation`, { method: "POST" }); }
  activation(approvalId: string) { return this.call<Activation>(`/approvals/${encodeURIComponent(approvalId)}`); }
  approve(approvalId: string, threadId?: string) { return this.call<Activation & { activated: boolean; verified: boolean }>(`/approvals/${encodeURIComponent(approvalId)}/approve`, { method: "POST", body: threadId ? { threadId } : {} }); }
}
