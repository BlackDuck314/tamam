# @tamam/api

api, S1-08 slice (FR-WS-8, NFR-SEC-3, ADR-115; solution-architecture §6.2, §6.3, §13).

- **AuthN** (`src/auth.ts`): one `Authenticator` interface; `cloudflareAccess` (RS256 `Cf-Access-Jwt-Assertion`/`CF_Authorization`,
  team issuer + AUD), `oidc` (RS256/ES256 ID token, client id, nonce, `email_verified`; static or remote JWKS with rotation),
  `devLocal` (header; **throws in pilot mode**, and `createApiServer` refuses it in pilot). JWT verification is node:crypto
  only (`src/jwt.ts`); `none`/HMAC algs and key-type mismatches are refused.
- **Session**: HMAC-signed cookie, HttpOnly, Secure, SameSite=Strict, 12 h; key bytes come from the vault.
- **Roles** (`src/users.ts`): identity email → person via a confirmed brain email fact → held roles → versioned permission
  sets → app roles (`loop_owner`, `approver`, `it_admin`, `auditor`, `judge`); `authorise` is default-deny per endpoint.
- **Approval links** (`src/links.ts`): EdDSA JWT `{sub, apv, tid, jti, exp ≤ 48 h}`; redeem needs a session whose person is `sub`,
  consumes the jti once, then calls `core-approval.signoff` with channel `signed_link`. Refusals audited as `approval.link_rejected`.
- **Reader proposals** (`src/proposals.ts`): `ops.proposed_decisions`, never a sign-off or seal (T-SC-14).

PENDING-REAL: Cloudflare Access team/AUD and Totul OIDC metadata (issuer, JWKS, code exchange) come with S0-01/S0-08.
