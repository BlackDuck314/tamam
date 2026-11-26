/** Fictitious seed threads for the stub API (storyboard cast, example.test). */
import type { Thread } from "../model/threads.js";

export function seedThreads(): Thread[] {
  const at = "2026-11-30T08:00:00.000Z";
  return [
    {
      id: "thr_q4refresher",
      title: "Q4 compliance refresher",
      state: "parked",
      origin: { kind: "manual" },
      views: [
        { id: "view_q4plan", mode: "plan", title: "Plan", state: {} },
        { id: "view_q4deck", mode: "deck", title: "Deck", state: {} },
      ],
      mru: ["view_q4deck", "view_q4plan"],
      resumeCondition: "Legal's comments arrive, or Thu 3 Dec",
      nextStep: "Legal replied yesterday. Pick this up?",
      updatedAt: at,
    },
    {
      id: "thr_mgronboard",
      title: "Manager onboarding v2",
      state: "done",
      origin: { kind: "manual" },
      views: [{ id: "view_mgrbuild", mode: "build", title: "Build", state: {} }],
      mru: ["view_mgrbuild"],
      evidence: { label: "Verified live 24 Nov", auditEventId: "aud_verify_mgr_v2" },
      updatedAt: at,
    },
    {
      id: "thr_safetyind",
      title: "Safety induction reminders",
      state: "live",
      origin: { kind: "manual" },
      views: [{ id: "view_safeauto", mode: "automation", title: "Automation", state: {} }],
      mru: ["view_safeauto"],
      nextStep: "3 reminders sent this week",
      updatedAt: at,
    },
  ];
}
