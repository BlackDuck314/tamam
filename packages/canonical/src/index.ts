import { createHash } from "node:crypto";

/** JSON value accepted by the canonicaliser. */
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/**
 * RFC 8785 (JCS) canonical JSON.
 * - object keys sorted by UTF-16 code units (JS default string compare);
 * - numbers serialised with ECMAScript Number.prototype.toString (as JCS requires);
 * - strings serialised with JSON.stringify (JCS escaping rules match ES2019+).
 * Non-finite numbers, unsafe integers, undefined, functions, symbols and bigint are rejected
 * so a value can never canonicalise differently after a JSON/Postgres round-trip.
 */
export function canonicalize(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "string":
      return JSON.stringify(value);
    case "number":
      if (!Number.isFinite(value)) throw new TypeError("JCS: non-finite number");
      if (Number.isInteger(value) && !Number.isSafeInteger(value)) throw new TypeError("JCS: unsafe integer");
      return Object.is(value, -0) ? "0" : String(value);
    case "object": {
      if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
      if (value instanceof Date) throw new TypeError("JCS: convert Date to ISO string first");
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(",")}}`;
    }
    default:
      throw new TypeError(`JCS: unsupported type ${typeof value}`);
  }
}

export function sha256(data: string | Uint8Array): Buffer {
  return createHash("sha256").update(data).digest();
}

export function sha256Hex(data: string | Uint8Array): string {
  return sha256(data).toString("hex");
}

/** SHA-256 over the JCS form of a value. */
export function hashCanonical(value: unknown): Buffer {
  return sha256(canonicalize(value));
}
