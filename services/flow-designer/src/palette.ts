/**
 * The designer palette (S1-14; FR-AU-3, FR-PO-3). Premade blocks, each declaring the business domain and the action
 * type it needs. A person sees only the blocks their versioned permission sets allow (domains ∩ action types); blocks
 * of other domains are not greyed out, they are absent. This is enforcement point #1 (UX); the policy engine re-checks
 * at save, activate and run (authoritative).
 */
export interface PaletteItem {
  id: string;
  label: string;
  kind: "trigger" | "wait" | "condition" | "action" | "approval";
  /** Business domain the block belongs to (`any` = domain-neutral control flow). */
  domain: string;
  /** Action type the permission set must grant (null = no external effect). */
  needs: string | null;
  /** In the v0 flow catalogue (can be drawn); otherwise shown to its domain but not yet buildable. */
  inCatalogue: boolean;
  hint: string;
}

export const PALETTE: readonly PaletteItem[] = Object.freeze([
  { id: "trigger.person_joined", label: "Person joins", kind: "trigger", domain: "training", needs: null, inCatalogue: true, hint: "Directory start date reached" },
  { id: "trigger.course_completed", label: "Course completed", kind: "trigger", domain: "training", needs: null, inCatalogue: true, hint: "Signed event from the course site" },
  { id: "wait.days", label: "Wait", kind: "wait", domain: "any", needs: null, inCatalogue: true, hint: "Whole days (sped up in the sandbox)" },
  { id: "condition.not_completed", label: "If not completed", kind: "condition", domain: "training", needs: null, inCatalogue: true, hint: "No confirmed completion yet" },
  { id: "action.mail_template", label: "Send templated email", kind: "action", domain: "training", needs: "mail.send_template", inCatalogue: true, hint: "To the joiner only (trigger.person)" },
  { id: "action.notify_owner", label: "Notify me", kind: "action", domain: "training", needs: null, inCatalogue: true, hint: "Tells the flow owner" },
  { id: "approval.standing", label: "Standing approval", kind: "approval", domain: "any", needs: "flow.activate", inCatalogue: true, hint: "Owner + manager, bound to the version hash" },
  { id: "action.report_monthly", label: "Compile monthly report", kind: "action", domain: "training", needs: "mail.send_template", inCatalogue: false, hint: "Not in the v0 catalogue yet" },
  { id: "action.payroll_record", label: "Create payroll record", kind: "action", domain: "payroll", needs: "payroll.write", inCatalogue: false, hint: "Payroll team only" },
  { id: "action.bank_form", label: "Email bank details form", kind: "action", domain: "payroll", needs: "mail.send", inCatalogue: false, hint: "Payroll team only" },
  { id: "action.finance_invoice", label: "Raise invoice", kind: "action", domain: "finance", needs: "finance.write", inCatalogue: false, hint: "Finance only" },
]);

/** The palette for a person, from the union of their permission sets. */
export function paletteFor(perms: { domains: readonly string[]; actionTypes: readonly string[] }): PaletteItem[] {
  return PALETTE.filter((i) => (i.domain === "any" || perms.domains.includes(i.domain)) && (i.needs === null || perms.actionTypes.includes(i.needs)));
}
