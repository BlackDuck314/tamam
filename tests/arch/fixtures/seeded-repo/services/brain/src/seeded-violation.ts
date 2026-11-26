// SEEDED VIOLATION (INV-8): the brain importing a model client and the gateway.
import OpenAI from "openai";
import type { C } from "../../model-gateway/src/client";
export const X: [typeof OpenAI, C | null] = [OpenAI, null];
