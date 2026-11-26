/**
 * E2E for S1-09 / S1-11 against the production build (`vite build` + `vite preview`, same CSP as Pages).
 * Uses playwright-core with a locally cached Chromium (no download, no network). Screenshots go to
 * docs/design/build-screens/ for review.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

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
  const dirs = readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-") || d.startsWith("chromium-")).sort().reverse();
  for (const d of dirs) {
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

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(BASE)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("preview server did not start");
}

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = spawn(join(WEB, "node_modules/.bin/vite"), ["preview", "--strictPort", "--port", String(PORT), "--host", "127.0.0.1"], { cwd: WEB, stdio: "ignore" });
  await waitForServer();
  const executablePath = chromiumPath();
  browser = await chromium.launch(executablePath ? { executablePath } : {});
});

afterAll(async () => {
  await browser?.close();
  server?.kill();
});

beforeEach(async () => {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: "dark", reducedMotion: "reduce", extraHTTPHeaders: DEV_USER });
  page = await ctx.newPage();
  page.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) cspViolations.push(m.text()); });
  await page.goto(`${BASE}/#/home`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("heading", { name: "Inbox" }).waitFor();
});

const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

describe("Home / inbox (S1-11) and parked threads (FR-WS-5)", () => {
  it("lists parked threads with resume condition, inbox list/read/search, and the nav-only suggestion", async () => {
    const parked = page.locator('[data-group="parked"] .thread-card');
    await expect(parked.count()).resolves.toBe(1);
    await expect(parked.getByTestId("resume-condition").textContent()).resolves.toMatch(/Legal's comments arrive/);
    await expect(page.locator('[data-group="done"] .gold-pip').count()).resolves.toBe(1);

    // Read: first (Karim) message is open, untrusted body shown as data.
    await expect(page.getByTestId("mail-body").textContent()).resolves.toMatch(/training programme for new joiners/);
    // Suggestion card: exactly two buttons, Start thread / Not now, both navigation-only.
    const card = page.getByTestId("request-suggestion");
    await expect(card.locator("button").allTextContents()).resolves.toEqual(["Start thread", "Not now"]);
    await expect(card.locator("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("data-nav-action")))).resolves.toEqual(["navigate", "dismiss"]);
    await expect(page.getByTestId("avatar-state").textContent()).resolves.toBe("Waiting for you");
    await shot("01-home");

    // A mail with an image and markup: rendered as text, nothing fetched, no <img>/<a>/<script> in the reader.
    await page.locator('[data-mail-id="msg_ana_audit"]').click();
    await expect(page.getByTestId("mail-body").textContent()).resolves.toMatch(/\[image removed\]/);
    await page.locator('[data-mail-id="msg_hrops_starters"]').click();
    await expect(page.getByTestId("mail-body").textContent()).resolves.not.toMatch(/<script>/);
    await expect(page.locator(".reader img, .reader a, .reader script").count()).resolves.toBe(0);
    await expect(page.getByTestId("request-suggestion").count()).resolves.toBe(0); // not a work request
    await shot("02-home-untrusted-mail");

    // Search.
    await page.getByRole("searchbox", { name: "Search mail" }).fill("audit");
    await expect(page.locator(".mail-row").count()).resolves.toBe(1);
    await page.getByRole("searchbox", { name: "Search mail" }).fill("");

    // Not now dismisses (navigation only, no thread created).
    await page.locator('[data-mail-id="msg_karim_newjoiner"]').click();
    await page.getByTestId("request-suggestion").getByRole("button", { name: "Not now" }).click();
    await expect(page.getByTestId("request-suggestion").count()).resolves.toBe(0);
    await expect(page.locator(".thread-card").count()).resolves.toBe(3);
  });

  it("Start thread opens a thread linked to the mail; Park returns it to Home with a resume condition; it persists across reload", async () => {
    await page.getByTestId("request-suggestion").getByRole("button", { name: "Start thread" }).click();
    await page.getByRole("tablist", { name: "Views in this thread" }).waitFor();
    expect(page.url()).toMatch(/#\/t\/thr_/);
    await expect(page.locator("h1").textContent()).resolves.toMatch(/New-joiner course/);
    await expect(page.locator(".gen-plan li").count()).resolves.toBe(6);
    await shot("03-thread-plan");

    await page.getByRole("button", { name: "Park" }).click();
    await page.getByRole("heading", { name: "Inbox" }).waitFor();
    await expect(page.locator('[data-group="parked"] .thread-card').count()).resolves.toBe(2);
    await page.reload();
    await page.getByRole("heading", { name: "Inbox" }).waitFor();
    const card = page.locator('[data-group="parked"] .thread-card', { hasText: "New-joiner course" });
    await expect(card.getByTestId("resume-condition").textContent()).resolves.toMatch(/Reply from the requester/);
    await shot("04-home-parked");
  });
});

describe("tabs + rolodex (FR-WS-2/3)", () => {
  async function openThreadWithModes(): Promise<void> {
    await page.getByTestId("request-suggestion").getByRole("button", { name: "Start thread" }).click();
    await page.getByRole("tablist").waitFor();
    for (const mode of ["Research desk", "Deck", "Email", "Automation"]) {
      await page.getByRole("button", { name: "Open a mode" }).click();
      await page.getByRole("menuitem", { name: mode }).click();
      await page.locator(`.view-panel[data-shown="true"] [data-testid]`).first().waitFor();
    }
  }
  const shownMode = async () => {
    // Exactly one view is visible (the others stay mounted but hidden), and it is the one marked shown.
    const visible = await page.locator(".view-panel").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute("data-mode")));
    const marked = await page.locator('.view-panel[data-shown="true"]').getAttribute("data-mode");
    expect(visible).toEqual([marked]);
    return marked;
  };

  it("flips in last-used order with Ctrl+Tab and Alt+arrows, preserving view state", async () => {
    await openThreadWithModes();
    expect(await shownMode()).toBe("automation");
    await page.getByTestId("notes-automation").fill("trigger: person.joined");

    // MRU is automation, email, deck, research, plan. Tap Ctrl+Tab → previous (email).
    await page.keyboard.down("Control"); await page.keyboard.press("Tab"); await page.keyboard.up("Control");
    expect(await shownMode()).toBe("email");
    // Tap again → back to automation (MRU toggle on single tap).
    await page.keyboard.down("Control"); await page.keyboard.press("Tab"); await page.keyboard.up("Control");
    expect(await shownMode()).toBe("automation");
    // Hold Alt, press → three times: walks the snapshot (email, deck, research); overlay visible while held.
    await page.keyboard.down("Alt");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("rolodex").isVisible()).resolves.toBe(true);
    await shot("05-rolodex");
    await page.keyboard.up("Alt");
    expect(await shownMode()).toBe("research");
    await expect(page.getByTestId("rolodex").count()).resolves.toBe(0);
    // State preserved: the automation notes are still there after flipping back.
    await page.keyboard.down("Alt"); await page.keyboard.press("ArrowRight"); await page.keyboard.up("Alt");
    expect(await shownMode()).toBe("automation");
    await expect(page.getByTestId("notes-automation").inputValue()).resolves.toBe("trigger: person.joined");
    // Alt+1 jumps to the first tab.
    await page.keyboard.press("Alt+1");
    expect(await shownMode()).toBe("plan");
    await page.keyboard.press("Alt+4");
    expect(await shownMode()).toBe("email");
    await shot("06-thread-email-approval-frame");
  });

  it("p90 switch latency < 300 ms over 40 rolodex flips (FR-WS-3)", async () => {
    await openThreadWithModes();
    const samples = await page.evaluate(async () => {
      const out: number[] = [];
      const shown = () => document.querySelector('.view-panel[data-shown="true"]')?.getAttribute("data-view-id");
      const frame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      for (let i = 0; i < 40; i++) {
        const before = shown();
        const t0 = performance.now();
        dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", ctrlKey: true, bubbles: true }));
        dispatchEvent(new KeyboardEvent("keyup", { key: "Control", bubbles: true }));
        // Done when a different view is shown and painted.
        for (let k = 0; k < 200 && shown() === before; k++) await new Promise((r) => setTimeout(r, 0));
        await frame();
        out.push(performance.now() - t0);
        if (shown() === before) throw new Error("view did not change");
      }
      return out;
    });
    const sorted = [...samples].sort((a, b) => a - b);
    const p90 = sorted[Math.ceil(0.9 * sorted.length) - 1]!;
    console.log(`rolodex switch: n=${samples.length} p50=${sorted[Math.floor(sorted.length / 2)]!.toFixed(1)}ms p90=${p90.toFixed(1)}ms max=${sorted.at(-1)!.toFixed(1)}ms`);
    expect(p90).toBeLessThan(300);
  });
});

describe("dock, done state, kill switch, CSP", () => {
  it("done thread: Tamam! star turns gold with evidence; live thread shows working", async () => {
    await page.locator(".thread-card", { hasText: "Manager onboarding v2" }).getByRole("button").first().click();
    await page.getByRole("tablist").waitFor();
    await expect(page.getByTestId("avatar-state").textContent()).resolves.toMatch(/Tamam! Done/);
    await expect(page.locator('svg[data-avatar-state="done"] .tam-fill-done').count()).resolves.toBe(2);
    const fill = await page.locator(".tam-fill-done").first().evaluate((el) => getComputedStyle(el).fill);
    expect(fill).toBe("rgb(242, 184, 75)"); // --done gold
    await shot("07-dock-done-gold");
    await page.goto(`${BASE}/#/t/thr_safetyind`);
    await expect(page.getByTestId("avatar-state").textContent()).resolves.toBe("Tam is working");
  });

  it("kill switch held: red banner in every mode and approval disabled", async () => {
    await page.evaluate(() => {
      const doc = JSON.parse(localStorage.getItem("tamam.threads.v1")!);
      doc.brakes = { held: true, by: "Lina Ortiz", at: "14:02" };
      localStorage.setItem("tamam.threads.v1", JSON.stringify(doc));
    });
    await page.reload();
    await expect(page.getByRole("alert").textContent()).resolves.toMatch(/Actions held by Lina Ortiz at 14:02/);
    await page.getByTestId("request-suggestion").getByRole("button", { name: "Start thread" }).click();
    await page.getByRole("button", { name: "Open a mode" }).click();
    await page.getByRole("menuitem", { name: "Email" }).click();
    await expect(page.getByRole("alert").count()).resolves.toBe(1);
    // S1-12: under the brakes the composer cannot even prepare an approval, and fixed frames are disabled (email.e2e).
    await page.getByTestId("email-mode").waitFor();
    await expect(page.getByRole("button", { name: "Review send" }).isDisabled()).resolves.toBe(true);
    await shot("08-killswitch-held");
  });

  it("CSP blocks remote fetches, remote images and inline script", async () => {
    const res = await page.evaluate(async () => {
      const out: Record<string, string> = {};
      try { await fetch("https://remote.example.test/x"); out.fetch = "allowed"; } catch (e) { out.fetch = `blocked: ${(e as Error).name}`; }
      const violations: string[] = [];
      document.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
      const img = document.createElement("img");
      img.src = "https://remote.example.test/p.gif";
      document.body.append(img);
      const s = document.createElement("script");
      s.textContent = "window.__inline = 1";
      document.body.append(s);
      await new Promise((r) => setTimeout(r, 300));
      out.inline = String((window as unknown as { __inline?: number }).__inline ?? "blocked");
      out.violations = violations.join(" | ");
      return out;
    });
    expect(res.fetch).toMatch(/^blocked/);
    expect(res.inline).toBe("blocked");
    expect(res.violations).toMatch(/img-src https:\/\/remote\.example\.test/);
    expect(res.violations).toMatch(/script-src/);
    const header = (await page.request.get(`${BASE}/`)).headers()["content-security-policy"];
    expect(header).toMatch(/connect-src 'self'/);
  });

  it("is keyboard-first: skip links, Ctrl+J focuses the Tam composer, inbox arrows move selection", async () => {
    await page.keyboard.press("Tab");
    await expect(page.evaluate(() => document.activeElement?.textContent)).resolves.toBe("Skip to view");
    await page.keyboard.press("Control+j");
    await expect(page.evaluate(() => document.activeElement?.id)).resolves.toBe("tam-composer");
    await page.locator('[data-mail-id="msg_karim_newjoiner"]').focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.evaluate(() => document.activeElement?.getAttribute("data-mail-id"))).resolves.toBe("msg_lina_vps");
    await expect(page.locator('[aria-selected="true"][data-mail-id="msg_lina_vps"]').count()).resolves.toBe(1);
    expect(cspViolations.filter((v) => !/remote\.example\.test|inline/.test(v))).toEqual([]);
  });
});
