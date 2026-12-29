/**
 * The Tamam cop as Rakazo's Auto Review provider.
 *
 * Deterministic local DLP first (a credential is a non-overridable block — it never leaves for
 * the judge), then the Jev judge over the tool call's description, then the broker's verdict.
 * `pass` lets the call run; anything else asks the person (an approval card).
 */
import type {
  AdapterContext,
  AdapterDescriptor,
  AutoReviewCapabilities,
  AutoReviewProvider,
  AutoReviewRequest,
  AutoReviewResult,
} from "@rakazo/adapter-kit";
import { broker } from "./tamam-cop/broker.js";
import { createTypeSafeClient } from "./tamam-cop/typesafe.js";

export const TAMAM_COP_PROVIDER_ID = "tamam-cop";
const MODEL = "tamam-cop";

export class TamamCopAutoReviewProvider implements AutoReviewProvider {
  describe(): AdapterDescriptor<AutoReviewCapabilities> {
    return {
      id: TAMAM_COP_PROVIDER_ID,
      contractVersion: "1",
      adapterVersion: "0.1.0",
      capabilities: { offline: false, keyless: false },
    };
  }

  async review(request: AutoReviewRequest, _context: AdapterContext): Promise<AutoReviewResult> {
    const content = JSON.stringify({
      tool: request.toolName,
      connector: request.connectorKind,
      args: request.args,
      userTask: request.userTask,
      bot: request.botDescription,
      ownerMessages: request.ownerMessages,
      outsideOnlyTargets: request.outsideOnlyTargets,
      ownComputerAction: request.ownComputerAction ?? false,
    });
    const decision = await broker(createTypeSafeClient(), {
      content,
      actionClass: request.ownComputerAction ? "credential_use" : "external_send",
    });
    const escalation = decision.escalation;
    const reason =
      escalation.kind === "allow"
        ? undefined
        : "reason" in escalation
          ? escalation.reason
          : escalation.kind === "benign-note"
            ? escalation.note
            : escalation.kind;
    // The cop's block/ask/quarantine/safe-alternative all surface as an approval card (ask);
    // allow and benign-note pass quietly.
    const pass = escalation.kind === "allow" || escalation.kind === "benign-note";
    return {
      decision: pass ? "pass" : "ask",
      model: MODEL,
      ...(reason ? { reason } : {}),
    };
  }
}
