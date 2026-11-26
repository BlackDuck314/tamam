/**
 * Role routing configuration (§11, ADR-108). Config holds vault REFERENCES only (§14): base URLs and API keys
 * are `vault://kv/...` paths resolved at call time by a `SecretResolver`. A literal value is rejected at load.
 */
import { ROLES, type Role } from "./client.js";

export type ProviderFlavour = "deepseek" | "moonshot" | "generic";

export interface ProviderConfig {
  id: string;
  /** All supported providers speak the OpenAI-compatible chat completions API. */
  kind: "openai-compatible";
  flavour: ProviderFlavour;
  baseUrlRef: string;
  apiKeyRef: string;
  model: string;
  region?: string;
  /** USD per million tokens, for the cost estimate (§17 [ILLUSTRATIVE]). */
  price: { inPerMTok: number; outPerMTok: number };
}

export interface RoleRoute { primary: string; fallback?: string }
export interface RoutingConfig { providers: Record<string, ProviderConfig>; roles: Record<Role, RoleRoute> }

/** Resolves a vault reference to its value. Implemented by the deployment (OpenBao AppRole, ADR-116). */
export interface SecretResolver { resolve(ref: string): Promise<string> }

export const VAULT_REF = /^vault:\/\/kv\/[a-z0-9][a-z0-9_/-]*$/;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/** Strictly parse a routing config object (e.g. loaded from YAML/JSON). Throws ConfigError on any problem. */
export function parseRoutingConfig(raw: unknown): RoutingConfig {
  const fail = (m: string): never => { throw new ConfigError(m); };
  if (!raw || typeof raw !== "object") fail("config must be an object");
  const r = raw as { providers?: unknown; roles?: unknown };
  if (!r.providers || typeof r.providers !== "object") fail("providers missing");
  if (!r.roles || typeof r.roles !== "object") fail("roles missing");
  const providers: Record<string, ProviderConfig> = {};
  for (const [id, pv] of Object.entries(r.providers as Record<string, unknown>)) {
    const p = pv as Partial<ProviderConfig>;
    if (p.kind !== "openai-compatible") fail(`provider ${id}: kind must be openai-compatible`);
    if (!["deepseek", "moonshot", "generic"].includes(String(p.flavour))) fail(`provider ${id}: unknown flavour`);
    for (const k of ["baseUrlRef", "apiKeyRef"] as const) {
      if (typeof p[k] !== "string" || !VAULT_REF.test(p[k])) fail(`provider ${id}: ${k} must be a vault:// reference, never a value`);
    }
    if (typeof p.model !== "string" || !p.model) fail(`provider ${id}: model missing`);
    if (!p.price || !(p.price.inPerMTok >= 0) || !(p.price.outPerMTok >= 0)) fail(`provider ${id}: price missing`);
    const extra = Object.keys(p).filter((k) => !["id", "kind", "flavour", "baseUrlRef", "apiKeyRef", "model", "region", "price"].includes(k));
    if (extra.length) fail(`provider ${id}: unknown keys ${extra.join(",")} (values belong in the vault)`);
    providers[id] = { ...(p as ProviderConfig), id };
  }
  const roles = {} as Record<Role, RoleRoute>;
  const rr = r.roles as Record<string, RoleRoute>;
  for (const k of Object.keys(rr)) if (!(ROLES as readonly string[]).includes(k)) fail(`unknown role ${k}`);
  for (const role of ROLES) {
    const route = rr[role];
    if (!route) fail(`role ${role} has no route`);
    if (!providers[route!.primary]) fail(`role ${role}: unknown provider ${route!.primary}`);
    if (route!.fallback !== undefined && !providers[route!.fallback]) fail(`role ${role}: unknown fallback ${route!.fallback}`);
    roles[role] = route!.fallback ? { primary: route!.primary, fallback: route!.fallback } : { primary: route!.primary };
  }
  return { providers, roles };
}
