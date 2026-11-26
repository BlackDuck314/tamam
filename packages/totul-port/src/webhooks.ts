/**
 * @tamam/totul-port/webhooks — inbound webhook verification (FR-TA-3, NFR-SEC-4).
 * Real-Totul mapping is [A] until the spec arrives on 28 Nov (D-010).
 */
import type { Rejected, VerifiedEvent, WebhookHeaders } from "./types.js";

export * from "./types.js";

export interface TotulWebhooks {
  /** Verify signature, timestamp window and replay. Real mapping: [A] HMAC-signed webhooks; fallback poll via changesSince. */
  verify(raw: Uint8Array, headers: WebhookHeaders): VerifiedEvent | Rejected;
}
