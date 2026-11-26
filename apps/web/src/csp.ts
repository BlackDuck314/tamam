/**
 * Strict Content-Security-Policy for the workspace SPA (INV-9, FR-WS-7).
 * Same-origin only: no remote scripts, styles, images, fonts, frames or fetches.
 * `connect-src 'self'` is what blocks a generated component (or anything else) from
 * calling out to a remote origin. Kept in one place: vite dev/preview headers, the
 * Cloudflare Pages `_headers` file and the <meta> fallback are checked against it in tests.
 */
export const CSP_DIRECTIVES: Readonly<Record<string, string>> = {
  "default-src": "'none'",
  "script-src": "'self'",
  "style-src": "'self'",
  "img-src": "'self' data:",
  "font-src": "'self'",
  "connect-src": "'self'",
  "manifest-src": "'self'",
  "frame-src": "'none'",
  "object-src": "'none'",
  "base-uri": "'none'",
  "form-action": "'none'",
};

/** Header-only directives (ignored when delivered via <meta>). */
export const CSP_HEADER_ONLY: Readonly<Record<string, string>> = { "frame-ancestors": "'none'" };

const join = (d: Readonly<Record<string, string>>) => Object.entries(d).map(([k, v]) => `${k} ${v}`).join("; ");

export const CSP_META = join(CSP_DIRECTIVES);
export const CSP = `${CSP_META}; ${join(CSP_HEADER_ONLY)}`;
