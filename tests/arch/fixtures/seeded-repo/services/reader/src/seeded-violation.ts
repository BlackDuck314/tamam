// SEEDED VIOLATION (§11/INV-3): the Reader importing gateway internals instead of its client entry.
import { P } from "../../model-gateway/src/providers";
import type { C } from "../../model-gateway/src/client";
export const X: [typeof P, C | null] = [P, null];
