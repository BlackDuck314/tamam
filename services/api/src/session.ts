/**
 * App session cookie (§13): HMAC-SHA256-signed, HttpOnly, Secure, SameSite=Strict, 12 h. The key is resolved from a
 * vault reference by the deployment and passed in as bytes; it is never in config or code.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Identity } from "./auth.js";

export const SESSION_COOKIE = "tamam_session";
export const SESSION_TTL_MS = 12 * 3600_000;

export interface Session { sid: string; tenantId: string; personId: string; email: string; method: Identity["method"]; exp: number }

export interface SessionCodec {
  issue(s: Omit<Session, "sid" | "exp">): { session: Session; cookie: string };
  read(cookieHeader: string | undefined): Session | null;
}

export function sessionCodec(key: Buffer, now: () => number = Date.now): SessionCodec {
  if (key.length < 32) throw new Error("session key must be at least 32 bytes");
  const mac = (s: string) => createHmac("sha256", key).update(s).digest();
  return {
    issue(s) {
      const session: Session = { ...s, sid: `ses_${randomBytes(12).toString("hex")}`, exp: now() + SESSION_TTL_MS };
      const body = Buffer.from(JSON.stringify(session)).toString("base64url");
      const value = `${body}.${mac(body).toString("base64url")}`;
      return { session, cookie: `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}` };
    },
    read(header) {
      const raw = (header ?? "").split(";").map((p) => p.trim()).find((p) => p.startsWith(`${SESSION_COOKIE}=`));
      if (!raw) return null;
      const [body, sig] = raw.slice(SESSION_COOKIE.length + 1).split(".");
      if (!body || !sig) return null;
      const want = mac(body);
      const got = Buffer.from(sig, "base64url");
      if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
      try {
        const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Session;
        return s.exp > now() ? s : null;
      } catch {
        return null;
      }
    },
  };
}
