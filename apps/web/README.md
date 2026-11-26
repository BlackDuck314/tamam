# apps/web: Tamam workspace SPA (S1-09, S1-11)

Vite + React 19 SPA, static export (`dist/`) for Cloudflare Pages. Hash routes (`#/home`, `#/t/{thr}`).

| Path | What |
|---|---|
| `src/App.tsx` | shell: status bar, nav rail (role-gated), work area, Tam dock; rolodex key handling |
| `src/model/threads.ts`, `src/model/rolodex.ts` | thread model (FR-WS-1/2/5) and last-used rolodex logic (FR-WS-3) |
| `src/api/threadApi.ts` | `ThreadApi` port + `JsonThreadApi` stub (localStorage / in-memory). Swapped for the api BFF in S1-08 |
| `src/inbox/` | `InboxRead` = read slice of `@tamam/totul-port/read`; `FakeInbox` + stubbed Reader output (fictitious, example.test) |
| `src/registry/generative/` | read-only components, sanitiser, the only renderer for model output (INV-9) |
| `src/registry/controls/` | fixed components: approval frame, kill-switch banner, policy notice |
| `src/csp.ts`, `public/_headers`, `index.html` | one strict CSP, delivered three ways (tests keep them identical) |
| `src/styles/tokens.css` | design tokens (ux-spec §6.1, dark) |

```
pnpm --filter @tamam/web dev        # local
pnpm --filter @tamam/web test       # unit: T-UI-01, T-UI-02, T-WS-01, CSP, WCAG contrast, inbox
pnpm --filter @tamam/web test:e2e   # build + preview + Playwright (cached Chromium); writes docs/design/build-screens/
```

E2E needs a Chromium: it uses `TAMAM_CHROMIUM` if set, else the newest one in `~/.cache/ms-playwright` (or `PLAYWRIGHT_BROWSERS_PATH`).
