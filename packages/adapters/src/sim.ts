/**
 * Simulated adapter (S5) — the canary's edge contracts, stubbed.
 *
 * The canary (an employee-onboarding loop) crosses systems the brain POINTS TO but does not own:
 * HRMS, helpdesk, LMS, compliance tracker, BI. For the demo these are stubbed behind their real
 * interface contracts, so the canary runs end-to-end today and a real adapter drops in later
 * (same shape, same tests). Each is a small, deterministic, typed surface — no network, no LLM.
 */

export interface AdapterResult {
  ok: boolean;
  /** the reference the adapter created/did (e.g. ticket id, link) */
  ref?: string;
  error?: string;
}

// ── HRMS (the trigger) ─────────────────────────────────────────────────
export interface HireEvent {
  employee: string;
  role: string;
  department: string;
  regulated: boolean; // drives the security-training requirement
  startDate: string;  // ISO date
}

export interface HrmsAdapter {
  /** Simulate an incoming hire email. The canary's step 1. */
  emitHire(ev: HireEvent): AdapterResult;
}

// ── Helpdesk ─────────────────────────────────────────────────────────
export interface HelpdeskAdapter {
  /** File a provisioning ticket. Returns ok + ticket ref (or an error). */
  fileTicket(summary: string, detail: string): AdapterResult;
}

// ── LMS / training portal ─────────────────────────────────────────────
export interface LmsAdapter {
  /** Publish a course, returning the learner link. */
  publish(courseId: string): AdapterResult;
  /** Capture attendance + evaluation for a learner. */
  recordEvaluation(learnerId: string, pass: boolean): AdapterResult;
}

// ── Compliance tracker ────────────────────────────────────────────────
export interface ComplianceAdapter {
  /** Update the training tracker for compliance. */
  updateTracker(employeeId: string, status: "pending" | "completed" | "overdue"): AdapterResult;
}

// ── BI / dashboard ────────────────────────────────────────────────────
export interface BiAdapter {
  /** Publish a dashboard, returning the share link. */
  publishDashboard(name: string): AdapterResult;
}

/**
 * The canary uses a bundle of these; all default to the in-memory simulated implementations,
 * swappable with real ones behind the same interfaces (the PRD's "adapters are parameterized").
 */
export interface Adapters {
  hrms: HrmsAdapter;
  helpdesk: HelpdeskAdapter;
  lms: LmsAdapter;
  compliance: ComplianceAdapter;
  bi: BiAdapter;
}

// ── in-memory simulated implementations ───────────────────────────────
class SimHrms implements HrmsAdapter {
  hires: HireEvent[] = [];
  emitHire(ev: HireEvent): AdapterResult {
    this.hires.push(ev);
    return { ok: true, ref: `hrms://hire/${ev.employee.replace(/[^a-z0-9]/gi, "").toLowerCase()}` };
  }
}

class SimHelpdesk implements HelpdeskAdapter {
  tickets = 0;
  fileTicket(summary: string, detail: string): AdapterResult {
    this.tickets += 1;
    return { ok: true, ref: `ticket-${1000 + this.tickets}` };
  }
}

class SimLms implements LmsAdapter {
  published: string[] = [];
  evaluations: Record<string, boolean> = {};
  publish(courseId: string): AdapterResult {
    this.published.push(courseId);
    return { ok: true, ref: `https://lms.sim/t/${courseId}` };
  }
  recordEvaluation(learnerId: string, pass: boolean): AdapterResult {
    this.evaluations[learnerId] = pass;
    return { ok: true, ref: `eval/${learnerId}` };
  }
}

class SimCompliance implements ComplianceAdapter {
  tracker: Record<string, string> = {};
  updateTracker(employeeId: string, status: "pending" | "completed" | "overdue"): AdapterResult {
    this.tracker[employeeId] = status;
    return { ok: true, ref: `tracker/${employeeId}/${status}` };
  }
}

class SimBi implements BiAdapter {
  publishDashboard(name: string): AdapterResult {
    return { ok: true, ref: `https://bi.sim/d/${name}` };
  }
}

export function simAdapters(): Adapters {
  return { hrms: new SimHrms(), helpdesk: new SimHelpdesk(), lms: new SimLms(), compliance: new SimCompliance(), bi: new SimBi() };
}
