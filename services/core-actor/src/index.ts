/**
 * @tamam/core-actor — the only service allowed to import @tamam/totul-port/write (INV-8).
 * Scaffold only: sealed execution, allow-list and idempotency land in S1-03.
 */
import type { TotulWrite } from "@tamam/totul-port/write";

export const COMPONENT = "core-actor" as const;

/** The write capabilities the Actor will be constructed with (write identity only). */
export type ActorTotulPort = TotulWrite;
