// SEEDED VIOLATION (S0-07 AC): an LLM client imported into the Actor. Must fail the arch rule.
import OpenAI from "openai";
export const client = new OpenAI();
