/**
 * Minimal JSON Schema (draft 2020-12 subset) validator for structured model output (§11).
 * Deliberately dependency-free and strict: unknown keywords are rejected at schema-compile time
 * so a schema can never silently validate less than it claims.
 */
export type JsonSchema = {
  type?: SchemaType | SchemaType[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  enum?: unknown[];
  const?: unknown;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  description?: string;
  title?: string;
};
type SchemaType = "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";

const KNOWN = new Set(["type", "properties", "required", "additionalProperties", "items", "enum", "const", "minItems", "maxItems",
  "minLength", "maxLength", "minimum", "maximum", "pattern", "description", "title"]);

/** Throws if the schema uses a keyword this validator does not enforce. */
export function assertSupportedSchema(s: JsonSchema, path = "#"): void {
  for (const k of Object.keys(s)) if (!KNOWN.has(k)) throw new Error(`unsupported schema keyword ${k} at ${path}`);
  for (const [k, sub] of Object.entries(s.properties ?? {})) assertSupportedSchema(sub, `${path}/properties/${k}`);
  if (s.items) assertSupportedSchema(s.items, `${path}/items`);
  if (typeof s.additionalProperties === "object") assertSupportedSchema(s.additionalProperties, `${path}/additionalProperties`);
}

const typeOf = (v: unknown): SchemaType => {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v as SchemaType;
};

/** Validate `value`; returns a list of `path: problem` strings (empty = valid). */
export function validate(schema: JsonSchema, value: unknown, path = "$"): string[] {
  const errs: string[] = [];
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const t = typeOf(value);
    if (!types.includes(t) && !(t === "integer" && types.includes("number"))) return [`${path}: expected ${types.join("|")}, got ${t}`];
  }
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) errs.push(`${path}: not in enum`);
  if ("const" in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) errs.push(`${path}: not const`);
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) errs.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errs.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) errs.push(`${path}: does not match pattern`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) errs.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errs.push(`${path}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errs.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errs.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => errs.push(...validate(schema.items!, v, `${path}[${i}]`)));
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const r of schema.required ?? []) if (!(r in obj)) errs.push(`${path}.${r}: required`);
    for (const [k, v] of Object.entries(obj)) {
      const sub = schema.properties?.[k];
      if (sub) errs.push(...validate(sub, v, `${path}.${k}`));
      else if (schema.additionalProperties === false) errs.push(`${path}.${k}: additional property not allowed`);
      else if (typeof schema.additionalProperties === "object") errs.push(...validate(schema.additionalProperties, v, `${path}.${k}`));
    }
  }
  return errs;
}

/** Parse model text as JSON (tolerating a single ```json fence) and validate it. */
export function parseAndValidate(schema: JsonSchema, text: string): { ok: true; value: unknown } | { ok: false; errors: string[] } {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/u.exec(text);
  let value: unknown;
  try {
    value = JSON.parse(fenced ? fenced[1]! : text);
  } catch {
    return { ok: false, errors: ["$: not valid JSON"] };
  }
  const errors = validate(schema, value);
  return errors.length ? { ok: false, errors } : { ok: true, value };
}
