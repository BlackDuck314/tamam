/**
 * S1-14 E2E: the automation designer against the sandbox api (S1-08 dev-local auth, brain service, gateway flow_drafter
 * role on its local fake provider, policy, S1-13 flow runtime) through the production build.
 *   describe → canvas drawn with brain resolutions → edit the wait to day 18 (v2) → dry run → activation frame shows
 *   the v2 hash and Noor + Karim → Noor's gold tap + Karim's one-tap link (as Karim) → v2 live and verified.
 *   Then a payroll request → fixed FxPolicyNotice (R-DOM-001, owner), nothing drawn or saved.
 * Screenshots: docs/design/build-screens/13-automation-*.png, 14-payroll-refusal.png.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const WEB = join(import.meta.dirname, "..");
const SHOTS = join(WEB, "../../docs/design/build-screens");
const PORT = 4317;
const BASE = `http://127.0.0.1:${PORT}`;
/** S1-08 dev-local sign-in (sandbox only; refused in pilot mode). */
const NOOR = { "x-tamam-dev-user": "noor.haddad@example.test" };
const KARIM = { "x-tamam-dev-user": "karim.mansour@example.test", "content-type": "application/json" };
const REQUEST = "I want all new joiners to get an email inviting them to this course in their first week, a reminder if they don't take it by week three, a notification to me when they complete it, and a monthly engagement report.";
const PAYROLL = "Also, when someone joins, set up their payroll record and email the bank details form.";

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
const versionsJson = (id: string) => page.evaluate(async (v) => (await fetch(`/api/v1/flows/versions/${v}`)).json() as Promise<{ sha256: string; state: string; version: number }>, id);
const currentVersionId = async () => (await page.getByTestId("version-pill").getAttribute("data-version-id"))!;

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = spawn(join(WEB, "node_modules/.bin/vite"), ["preview", "--strictPort", "--port", String(PORT), "--host", "127.0.0.1"], { cwd: WEB, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  const executablePath = chromiumPath();
  browser = await chromium.launch(executablePath ? { executablePath } : {});
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: "dark", reducedMotion: "reduce", extraHTTPHeaders: NOOR });
  page = await ctx.newPage();
  page.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) cspViolations.push(m.text()); });
  await page.goto(`${BASE}/#/home`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId("request-suggestion").getByRole("button", { name: "Start thread" }).click();
  await page.getByRole("button", { name: "Open a mode" }).click();
  await page.getByRole("menuitem", { name: "Automation" }).click();
  await page.getByTestId("automation-mode").waitFor();
});

afterAll(async () => {
  await browser?.close();
  server?.kill();
});

describe("Automation designer (S1-14) against the sandbox api", () => {
  it("describe the flow → the canvas draws each block with its brain resolution; palette shows only permitted blocks; dock merged", async () => {
    await expect(page.getByTestId("dock-collapsed").count()).resolves.toBe(1);
    await expect(page.getByTestId("palette-footer").textContent()).resolves.toMatch(/Showing blocks allowed for training-lead/);
    await expect.poll(() => page.locator("[data-palette-id]").count(), { timeout: 10_000 }).toBeGreaterThan(4);
    await expect(page.locator('[data-palette-id*="payroll"], [data-palette-id*="bank"]').count()).resolves.toBe(0);
    const chat = page.getByRole("textbox", { name: "Describe the automation" });
    await chat.fill(REQUEST);
    await page.getByRole("button", { name: "Draw" }).click();
    await page.getByTestId("block-t1").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("version-pill").textContent()).resolves.toBe("v1 draft");
    for (const id of ["t1", "a1", "w1", "c1", "a2", "t2", "a3", "ap"]) await page.getByTestId(`block-${id}`).waitFor();
    await expect(page.getByTestId("resolution-t1").textContent()).resolves.toMatch(/"new joiners" → new joiners: directory start date reached \(now: Hadi, Mira, Yusuf\)/);
    await expect(page.getByTestId("resolution-a3").textContent()).resolves.toMatch(/"me" → Noor Haddad/);
    await expect(page.getByTestId("resolution-ap").textContent()).resolves.toMatch(/manager\(owner\) → Karim Mansour/);
    await expect(page.getByTestId("resolution-a1").textContent()).resolves.toMatch(/to the joiner \(trigger\.person, internal\)/);
    await expect(page.getByTestId("designer-chat").textContent()).resolves.toMatch(/Not drawn yet: a monthly engagement report/);
    await shot("13-automation-drawn");
  });

  it("click the wait block → inspector → day 18 saves v2 as a new draft (v1 unchanged)", async () => {
    const v1 = await currentVersionId();
    await page.getByTestId("block-w1").click();
    await page.getByTestId("inspector").waitFor();
    await page.getByRole("spinbutton", { name: "Wait days" }).fill("18");
    await page.getByRole("button", { name: "Save as new version" }).click();
    await expect.poll(() => page.getByTestId("version-pill").textContent(), { timeout: 10_000 }).toBe("v2 draft");
    await expect(page.getByTestId("block-w1").textContent()).resolves.toMatch(/Wait 18 days/);
    const old = await versionsJson(v1);
    expect(old).toMatchObject({ version: 1, state: "draft" });
    await shot("13-automation-edit-inspector");
  });

  it("Test (dry run) shows each would-be message and recipient; nothing is sent", async () => {
    await page.getByRole("button", { name: "Palette" }).click();
    await page.getByRole("button", { name: "▶ Test (dry run)" }).click();
    await expect.poll(() => page.getByTestId("dry-message").count(), { timeout: 10_000 }).toBe(6);
    await expect(page.getByTestId("dry-run").textContent()).resolves.toMatch(/no external sends.*yusuf\.rahman@example\.test: Welcome, Yusuf/s);
  });

  it("activation: the FIXED frame shows v2's exact hash and Noor + Karim; Noor's tap + Karim's one-tap link → v2 live, verified", async () => {
    const v2 = await currentVersionId();
    const { sha256 } = await versionsJson(v2);
    await page.getByRole("button", { name: "Request activation" }).click();
    const frame = page.getByTestId("fx-activate");
    await frame.waitFor({ timeout: 10_000 });
    await expect(frame.getByTestId("sealed-hash").getAttribute("data-hash")).resolves.toBe(sha256);
    await expect(frame.textContent()).resolves.toMatch(/Activate "New-joiner AI course enrolment" v2.*R-FLOW-001.*Noor Haddad \(you\).*Karim Mansour \(one-tap link\)/s);
    await expect(frame.getAttribute("data-registry")).resolves.toBe("controls");
    await expect(frame.evaluate((el) => getComputedStyle(el).borderTopColor)).resolves.toBe("rgb(242, 184, 75)");
    await expect(page.getByTestId("version-pill").textContent()).resolves.toBe("v2 draft");
    await frame.scrollIntoViewIfNeeded();
    await shot("13-automation-activation-frame");

    await frame.getByRole("button", { name: /^Activate: / }).click();
    await page.locator('[data-testid="fx-activate"][data-phase="working"]').waitFor();
    // Karim approves from his inbox with the signed one-tap link (as Karim: a different signed-in person).
    const token = await page.getByTestId("sim-inbox").getAttribute("data-link");
    const asNoor = await fetch(`${BASE}/api/a/${token}`, { method: "POST", headers: { ...NOOR, "content-type": "application/json" }, body: '{"decision":"approve"}' });
    expect(asNoor.status).toBe(403);
    const k = await fetch(`${BASE}/api/a/${token}`, { method: "POST", headers: KARIM, body: '{"decision":"approve"}' });
    expect(await k.json()).toMatchObject({ state: "sealed", flow: { activated: true, verified: true } });

    await page.locator('[data-testid="fx-activate"][data-phase="verified"]').waitFor({ timeout: 10_000 });
    await expect.poll(() => page.getByTestId("version-pill").textContent(), { timeout: 10_000 }).toBe("v2 live");
    await expect(page.getByTestId("automation-done").textContent()).resolves.toMatch(/Tamam — automation live\. Next joiner on the list: /);
    expect(await versionsJson(v2)).toMatchObject({ state: "active" });
    await page.getByTestId("automation-done").scrollIntoViewIfNeeded();
    await shot("13-automation-live");
  });

  it("payroll request in chat → fixed FxPolicyNotice with R-DOM-001 and the domain owner; ghost block; nothing saved", async () => {
    await page.getByTestId("flow-canvas").scrollIntoViewIfNeeded();
    const before = await currentVersionId();
    await page.getByRole("textbox", { name: "Describe the automation" }).fill(PAYROLL);
    await page.getByRole("button", { name: "Draw" }).click();
    const notice = page.getByTestId("refusal").getByTestId("fx-policy-notice");
    await notice.waitFor({ timeout: 10_000 });
    await expect(notice.getAttribute("data-rule-id")).resolves.toBe("R-DOM-001");
    await expect(notice.getAttribute("data-registry")).resolves.toBe("controls");
    await expect(notice.textContent()).resolves.toMatch(/Payroll actions are outside your automation permissions \(domain training\)\. Owner of payroll: Leila Farouk, Payroll Manager\..*R-DOM-001.*policy\.refused/s);
    await expect(notice.evaluate((el) => getComputedStyle(el).borderTopColor)).resolves.not.toBe("rgb(242, 184, 75)");
    await page.getByTestId("block-ghost_refused").waitFor();
    await expect(page.getByTestId("did-not-do").textContent()).resolves.toBe("Did not do +1");
    await expect(page.getByTestId("designer-chat").textContent()).resolves.toMatch(/I didn't add anything\. Your v2 flow is unchanged\./);
    expect(await currentVersionId()).toBe(before);
    await expect(page.getByTestId("version-pill").textContent()).resolves.toBe("v2 live");
    await page.evaluate(() => scrollTo(0, 0));
    await shot("14-payroll-refusal");
    expect(cspViolations).toEqual([]);
  });
});
