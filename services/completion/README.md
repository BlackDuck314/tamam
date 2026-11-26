# @tamam/completion

Signed completion tokens and the public completion endpoint (S1-15, FR-BP-6, solution-architecture §8.4).
`issueToken` records a per-joiner jti and returns `base64url(JCS(claims)).base64url(HMAC-SHA256)`; `inviteLink` puts it in
the course-site link. `redeem` / `completionHandler` (`POST /c/complete`) rejects unsigned, tampered, expired, unknown and
replayed tokens (400 + `completion.rejected`) and emits `course.completed` once. Tests: `tests/safety-core/test/s1-15-completion.test.ts`.
