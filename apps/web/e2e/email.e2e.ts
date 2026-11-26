/**
 * S1-12 E2E: Email mode against the sandbox composer API (TotulSim + Actor + Verifier, see global-setup.ts) through
 * the production build. draft → seal → Send → verified, and slot → Send invite → verified. Screenshots go to
 * docs/design/build-screens/ (09–12).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mailContentHash } from "@tamam/totul-port";

const WEB = join(import.meta.dirname, "..");
const SHOTS = join(WEB, "../../docs/design/build-screens");
const PORT = 4317;
const BASE = `http://127.0.0.1:${PORT}`;
/** S1-08 dev-local sign-in (sandbox only; refused in pilot mode): every request, including the Tam SSE stream, is Noor. */
const DEV_USER = { "x-tamam-dev-user": "noor.haddad@example.test" };

function chromiumPath(): string | undefined {
  if (process.env.TAMAM_CHROMIUM) return process.env.TAMAM_CHROMIUM;
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), ".cache/ms-playwright");
  if (!existsSync(cache)) return undefined;
  for (const d of readdirSync(cache).filter((x) => x.startsWith("chromium_headless_shell-") || x.startsWith("chromium-")).sort().reverse()) {
    for (const rel of ["chrome-headless-shell-linux64/chrome-headless-shell", "chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const p = join(cache, d, rel);
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}

let server: ChildProcess;
let browser: Browser;
let page: Page;
const cspViolations: string[] = [];
const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = spawn(join(WEB, "node_modules/.bin/vite"), ["preview", "--strictPort", "--port", String(PORT), "--host", "127.0.0.1"], { cwd: WEB, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  const executablePath = chromiumPath();
  browser = await chromium.launch(executablePath ? { executablePath } : {});
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: "dark", reducedMotion: "reduce", extraHTTPHeaders: DEV_USER });
  page = await ctx.newPage();
  page.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) cspViolations.push(m.text()); });
  await page.goto(`${BASE}/#/home`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId("request-suggestion").getByRole("button", { name: "Start thread" }).click();
  await page.getByRole("button", { name: "Open a mode" }).click();
  await page.getByRole("menuitem", { name: "Email" }).click();
  await page.getByTestId("email-mode").waitFor();
});

afterAll(async () => {
  await browser?.close();
  server?.kill();
});

describe("Email mode (S1-12) against Sim through the local API", () => {
  it("To accepts people from the picker only: a typed address adds nothing", async () => {
    const to = page.getByRole("combobox", { name: "To: search people" });
    await to.fill("karim.mansour@example.test");
    await page.waitForTimeout(400);
    await to.press("Enter");
    await expect(page.locator(".person-chip").count()).resolves.toBe(0);
    await to.fill("Kar");
    await page.getByRole("option", { name: /Karim Mansour/ }).waitFor();
    await to.press("Enter");
    await expect(page.locator(".person-chip").allTextContents()).resolves.toEqual([expect.stringMatching(/Karim Mansour · internal/)]);
    // Free/busy for Noor + Karim and 3 conflict-free slot chips appear.
    await expect.poll(() => page.getByRole("radio").count(), { timeout: 10_000 }).toBe(3);
    await expect(page.getByRole("radio").allTextContents()).resolves.toEqual(["Tue 10:00", "Tue 12:00", "Tue 14:00"]);
    await shot("09-email-picker-freebusy");
  });

  it("resident Tam (S1-10): the thread's next-step card, a streamed turn (thinking → items) and propose_action as a policy request", async () => {
    const card = page.getByTestId("next-step-card");
    await card.waitFor({ timeout: 10_000 });
    await expect(card.locator('[data-registry="generative"]').count()).resolves.toBeGreaterThan(0);
    await expect(card.textContent()).resolves.toMatch(/Next: /);
    const ask = page.getByRole("textbox", { name: "Ask your Tam" });
    await ask.fill("draft the welcome email to Karim");
    await ask.press("Enter");
    await page.locator('svg[data-avatar-state="thinking"]').waitFor({ timeout: 10_000 });
    const items = page.getByTestId("tam-stream-item");
    await expect.poll(() => items.allTextContents(), { timeout: 10_000 }).toEqual([
      expect.stringContaining("I'll prepare the welcome email to Karim. Nothing is sent until you approve it."),
      expect.stringContaining("Welcome email"),
      expect.stringMatching(/Policy request.*Email Karim the course outline: needs approval \(R-MAIL-001\)/s),
    ]);
    // INV-9: every streamed item is a generative card; none is a fixed control, and none is gold.
    await expect(page.locator('[data-testid="tam-stream-item"] [data-registry="generative"]').count()).resolves.toBe(3);
    await expect(page.locator('[data-testid="tam-stream-item"] button').count()).resolves.toBe(0);
    await expect.poll(() => page.getByTestId("avatar-state").textContent(), { timeout: 10_000 }).toBe("Waiting for you");
    await shot("12-dock-tam-stream");
  });

  it("Tam drafts the body; Review send binds a FIXED Send frame to the sealed hash of the final content; Send → verified", async () => {
    await page.getByRole("button", { name: "Ask Tam to draft" }).click();
    await expect.poll(() => page.getByRole("textbox", { name: "Subject" }).inputValue(), { timeout: 10_000 }).toBe("New-joiner course on AI skills and secure agent design: approach for your review");
    const body = page.getByRole("textbox", { name: "Body" });
    await body.fill(`${await body.inputValue()}\n\nP.S. Happy to move the slot.`);
    await expect(page.getByTestId("draft-chip").textContent()).resolves.toBe("Tam draft · edited by you");
    await page.getByRole("button", { name: "Review send" }).click();
    const frame = page.getByTestId("fx-send");
    await frame.waitFor();
    const subject = await page.getByRole("textbox", { name: "Subject" }).inputValue();
    const expected = mailContentHash({ from: "noor.haddad@example.test", to: ["karim.mansour@example.test"], cc: [], subject, body: await body.inputValue() });
    await expect(frame.getByTestId("sealed-hash").getAttribute("data-hash")).resolves.toBe(expected);
    await expect(frame.textContent()).resolves.toMatch(/Send 1 email to 1 internal recipient.*karim\.mansour@example\.test.*R-MAIL-001.*Noor Haddad \(you\)/s);
    await expect(frame.evaluate((el) => getComputedStyle(el).borderTopColor)).resolves.toBe("rgb(242, 184, 75)");

    // Book the slot too, then press each fixed control.
    await page.getByRole("button", { name: "Review invite" }).click();
    const inv = page.getByTestId("fx-invite");
    await inv.waitFor();
    await expect(inv.textContent()).resolves.toMatch(/Create 1 event, invite 1 person.*Noor.*Karim.*Tue 1 Dec 10:00–10:30.*Video call \(tenant default\).*R-CAL-001/s);
    await shot("10-email-approval-frames");

    await expect(page.getByTestId("avatar-state").textContent()).resolves.not.toMatch(/Tamam! Done/);
    await frame.getByRole("button", { name: /^Send: / }).click();
    await page.locator('[data-testid="fx-send"][data-phase="verified"]').waitFor();
    await expect(page.getByTestId("email-done").textContent()).resolves.toMatch(/Tamam — sent to Karim/);
    // S1-10: the dock turns gold only when the Verifier event arrives on the SSE stream for this thread.
    await page.locator('svg[data-avatar-state="done"]').waitFor({ timeout: 10_000 });
    await expect(page.getByTestId("avatar-state").textContent()).resolves.toMatch(/Tamam! Done/);
    await expect(page.locator(".tam-fill-done").first().evaluate((el) => getComputedStyle(el).fill)).resolves.toBe("rgb(242, 184, 75)");
    await expect(page.getByTestId("verified-toast").textContent()).resolves.toMatch(/Tamam — email sent and verified\. Evidence/);
    await expect(page.getByTestId("verified-toast").getByRole("link", { name: "Evidence" }).getAttribute("href")).resolves.toMatch(/^#\/audit\/\d+$/);
    await shot("07-dock-done-gold");
  });

  it("Send invite → one event created and verified; the booked slot disappears from the suggestions", async () => {
    await page.getByTestId("fx-invite").getByRole("button", { name: /^Send invite: / }).click();
    await page.locator('[data-testid="fx-invite"][data-phase="verified"]').waitFor();
    const done = page.getByTestId("email-done");
    await expect(done.textContent()).resolves.toMatch(/Tamam — sent to Karim; review booked Tue 1 Dec 10:00/);
    await expect(done.getByRole("link", { name: "Evidence" }).getAttribute("href")).resolves.toMatch(/^#\/audit\/\d+$/);
    await expect.poll(() => page.getByRole("radio").allTextContents(), { timeout: 10_000 }).not.toContain("Tue 10:00");
    // Both fixed controls are spent: pressing again is impossible.
    await expect(page.getByTestId("fx-send").getByRole("button").isDisabled()).resolves.toBe(true);
    await expect(page.getByTestId("fx-invite").getByRole("button").isDisabled()).resolves.toBe(true);
    await done.scrollIntoViewIfNeeded();
    await shot("11-email-verified");
    expect(cspViolations).toEqual([]);
  });
});
