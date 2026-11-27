/**
 * E8 E2E: the Presentation editor against the sandbox api (S1-08 dev-local auth, gateway research role on its local fake
 * provider, Research worker on the FICTITIOUS fake web, deck service, composer, Actor, TotulSim, Verifier) through the
 * production build. Storyboard scenes 4–6:
 *   desk note → Tam outline (edited) → slides with citations → edit a slide → change a desk source → exactly the
 *   affected slides are flagged stale (the desk shows "N slides affected") → regenerate → Export PDF → Attach to email →
 *   Review send: the FIXED approval frame shows the attachment hash, sealed inside the content hash → Send → verified gold.
 * Screenshots: docs/design/build-screens/16-deck-*.png.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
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
const NOOR = { "x-tamam-dev-user": "noor.haddad@example.test" };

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

interface Slide { id: string; kind: string; title: string; stale: { reason: string } | null; citations: { sourceId: string; sourceTitle: string }[] }
interface DeckJson { deck: { version: number }; slides: Slide[]; staleCount: number; exports: { id: string; name: string; sha256: string; size: number; current: boolean }[] }

let server: ChildProcess;
let browser: Browser;
let page: Page;
let threadId = "";
const cspViolations: string[] = [];
const requests: string[] = [];
const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });
const desk = () => page.getByTestId("research-mode");
const deck = () => page.getByTestId("deck-mode");
const tab = (name: string) => page.getByRole("tab", { name: new RegExp(name) });
const api = async (path: string): Promise<DeckJson> => (await (await page.request.get(`${BASE}/api/v1/deck${path}`)).json()) as DeckJson;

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
  page.on("request", (r) => requests.push(r.url()));
  await page.goto(`${BASE}/#/home`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId("request-suggestion").getByRole("button", { name: "Start thread" }).click();
  await page.getByRole("button", { name: "Open a mode" }).click();
  await page.getByRole("menuitem", { name: "Research desk" }).click();
  await page.locator('[data-testid="research-mode"][data-state="ready"]').waitFor({ timeout: 20_000 });
  threadId = /#\/t\/([^/?]+)/.exec(page.url())![1]!;
});

afterAll(async () => {
  await browser?.close();
  server?.kill();
});

describe("Presentation editor (E8) against the sandbox api", () => {
  it("desk note: run a prompt, pin two clean sources, Tam drafts a cited note", async () => {
    await desk().getByTestId("prompt-card").first().getByTestId("run-prompt").click();
    await expect.poll(() => desk().getByTestId("result-card").count(), { timeout: 60_000 }).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 2; i++) {
      const before = await desk().getByTestId("bucket-source").count();
      await desk().locator('[data-testid="result-card"][data-flagged="false"]').first().getByTestId("pin").click();
      await expect.poll(() => desk().getByTestId("bucket-source").count()).toBe(before + 1);
    }
    await desk().getByTestId("draft-note").click();
    await desk().getByTestId("note").waitFor({ timeout: 30_000 });
    await expect(desk().getByTestId("findings").locator("li").count()).resolves.toBe(2);
  });

  it("E8-S1: Tam proposes an outline from the findings; Noor edits it; slides in the house template (6–10), each content slide cites the desk", async () => {
    await page.getByRole("button", { name: "Open a mode" }).click();
    await page.getByRole("menuitem", { name: "Deck" }).click();
    await page.locator('[data-testid="deck-mode"][data-state="ready"]').waitFor({ timeout: 20_000 });
    await expect(deck().getByTestId("deck-material").textContent()).resolves.toMatch(/2 findings, 2 cited passages/);
    await deck().getByTestId("propose-outline").click();
    const items = deck().getByTestId("outline-item");
    await expect.poll(() => items.count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(4);
    const first = deck().getByRole("textbox", { name: "Outline item 1" });
    await first.fill("Least privilege for agent tools");
    await first.press("Enter");
    await expect.poll(async () => Number(await deck().getAttribute("data-version"))).toBe(2);
    await shot("16-deck-outline");
    await deck().getByTestId("generate-slides").click();
    const thumbs = deck().getByTestId("slide-thumb");
    await expect.poll(() => thumbs.count(), { timeout: 30_000 }).toBe((await items.count()) + 2);
    const n = await thumbs.count();
    expect(n).toBeGreaterThanOrEqual(6);
    expect(n).toBeLessThanOrEqual(10);
    await thumbs.nth(1).getByRole("button").first().click();
    const canvas = deck().getByTestId("slide-canvas");
    await expect(canvas.locator("..").getAttribute("data-registry")).resolves.toBeNull();
    await expect(canvas.getAttribute("data-registry")).resolves.toBe("generative");
    await expect(canvas.locator("h2").textContent()).resolves.toBe("Least privilege for agent tools");
    await expect(canvas.getByTestId("slide-citation").count()).resolves.toBeGreaterThanOrEqual(1);
    await expect(canvas.getByTestId("cite-chip").count()).resolves.toBeGreaterThanOrEqual(1);
    await expect(canvas.locator("a, form, button").count()).resolves.toBe(0);
    const v = await api(`/decks/${threadId}`);
    for (const s of v.slides.filter((x) => x.kind === "content")) expect(s.citations.length).toBeGreaterThanOrEqual(1);
    await shot("16-deck-slides");
  });

  it("E8-S1: inline edit (the edited bullet keeps its citation) and reorder", async () => {
    await deck().getByTestId("edit-slide").click();
    const bullets = deck().getByRole("textbox", { name: "Slide bullets" });
    const lines = (await bullets.inputValue()).split("\n");
    lines[0] = `${lines[0]} (for every new joiner)`;
    await bullets.fill(lines.join("\n"));
    await deck().getByTestId("save-slide").click();
    const canvas = deck().getByTestId("slide-canvas");
    await expect.poll(() => canvas.getByTestId("slide-bullet").first().textContent()).toMatch(/\(for every new joiner\)/);
    await expect(canvas.getByTestId("slide-bullet").first().getByTestId("cite-chip").count()).resolves.toBeGreaterThanOrEqual(1);
    await expect(deck().getByTestId("slide-thumb").nth(1).textContent()).resolves.toMatch(/edited by you/);
    const third = await deck().getByTestId("slide-thumb").nth(2).getAttribute("data-slide-id");
    await deck().getByRole("button", { name: /Move .* up$/ }).nth(1).click();
    await expect.poll(() => deck().getByTestId("slide-thumb").nth(1).getAttribute("data-slide-id")).toBe(third);
    await deck().getByRole("button", { name: /Move .* down$/ }).first().click();
    await expect.poll(() => deck().getByTestId("slide-thumb").nth(2).getAttribute("data-slide-id")).toBe(third);
    await deck().getByTestId("slide-thumb").nth(1).getByRole("button").first().click();
    await shot("16-deck-edited");
  });

  it("E8-S1: changing a desk source flags EXACTLY the slides that cite it; the desk shows the real 'N slides affected'", async () => {
    const v = await api(`/decks/${threadId}`);
    const content = v.slides.filter((s) => s.kind === "content");
    const target = content.find((s) => s.citations.length === 1)!;
    const src = target.citations[0]!;
    const affected = content.filter((s) => s.citations.some((c) => c.sourceId === src.sourceId)).map((s) => s.id).sort();
    expect(affected.length).toBeLessThan(content.length);
    await tab("Research desk").click();
    await desk().getByRole("button", { name: `Unpin ${src.sourceTitle}` }).click();
    await expect.poll(() => desk().getByTestId("slides-affected").textContent()).toBe(`◐ ${affected.length} slide${affected.length === 1 ? "" : "s"} affected`);
    await expect(desk().getByTestId("stale-notice").textContent()).resolves.toMatch(new RegExp(`Deck: ${affected.length} slides? affected\\.`));
    await shot("16-deck-desk-affected");
    await tab("Deck").click();
    await expect.poll(() => deck().getAttribute("data-stale")).toBe(String(affected.length));
    await expect(deck().getByTestId("deck-stale-banner").textContent()).resolves.toMatch(new RegExp(`${affected.length} slides? affected by updated findings`));
    const staleIds = await deck().locator('[data-testid="slide-thumb"][data-stale="true"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-slide-id")).sort());
    expect(staleIds).toEqual(affected);
    await expect(deck().getByTestId("export-pdf").isDisabled()).resolves.toBe(true);
    await deck().locator('[data-testid="slide-thumb"][data-stale="true"]').first().getByRole("button").first().click();
    await expect(deck().getByTestId("slide-stale-notice").textContent()).resolves.toMatch(/source changed on the desk/);
    await shot("16-deck-stale");
  });

  it("E8-S1: regenerate re-checks the sources and clears the flags", async () => {
    for (let i = 0; i < 6 && Number(await deck().getAttribute("data-stale")) > 0; i++) {
      await deck().locator('[data-testid="slide-thumb"][data-stale="true"]').first().getByRole("button").first().click();
      const before = Number(await deck().getAttribute("data-stale"));
      await deck().getByTestId("regenerate-slide").click();
      await expect.poll(async () => Number(await deck().getAttribute("data-stale")), { timeout: 20_000 }).toBe(before - 1);
    }
    await expect(deck().getByTestId("deck-stale-banner").count()).resolves.toBe(0);
    const v = await api(`/decks/${threadId}`);
    expect(v.staleCount).toBe(0);
    for (const s of v.slides.filter((x) => x.kind === "content")) expect(s.citations.length).toBeGreaterThanOrEqual(1);
  });

  it("E8-S2: Export PDF records the sha256 of the exact bytes", async () => {
    await deck().getByTestId("export-pdf").click();
    const latest = deck().getByTestId("latest-export");
    await latest.waitFor({ timeout: 20_000 });
    await expect(latest.getAttribute("data-current")).resolves.toBe("true");
    const sha = (await latest.getAttribute("data-sha256"))!;
    const v = await api(`/decks/${threadId}`);
    const file = await page.request.get(`${BASE}/api/v1/deck/exports/${v.exports[0]!.id}/file`);
    expect(file.headers()["content-type"]).toBe("application/pdf");
    const bytes = await file.body();
    expect(bytes.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha);
    await shot("16-deck-exported");
  });

  it("E8-S2: Attach to email → the FIXED Send frame shows the attachment hash, sealed in the content hash → Send → verified gold", async () => {
    const v = await api(`/decks/${threadId}`);
    const ex = v.exports[0]!;
    await deck().getByTestId("attach-to-email").click();
    await page.getByTestId("email-mode").waitFor({ timeout: 10_000 });
    const chip = page.getByTestId("attachment-chip");
    await expect(chip.getAttribute("data-sha256")).resolves.toBe(ex.sha256);
    await expect(chip.textContent()).resolves.toContain(ex.name);
    const to = page.getByRole("combobox", { name: "To: search people" });
    await to.fill("Kar");
    await page.getByRole("option", { name: /Karim Mansour/ }).waitFor();
    await to.press("Enter");
    const subject = "New-joiner AI course: deck for your review";
    const body = "Hi Karim,\n\nThe deck from my research is attached; every slide cites its sources.\n\nNoor";
    await page.getByRole("textbox", { name: "Subject" }).fill(subject);
    await page.getByRole("textbox", { name: "Body" }).fill(body);
    await page.getByRole("button", { name: "Review send" }).click();
    const frame = page.getByTestId("fx-send");
    await frame.waitFor();
    await expect(frame.getAttribute("data-registry")).resolves.toBe("controls");
    await expect(frame.textContent()).resolves.toContain(`sha256:${ex.sha256}`);
    await expect(frame.textContent()).resolves.toMatch(/Send 1 email to 1 internal recipient with 1 attachment/);
    const expected = mailContentHash({ from: "noor.haddad@example.test", to: ["karim.mansour@example.test"], cc: [], subject, body, attachments: [{ name: ex.name, mime: "application/pdf", sha256: ex.sha256 }] });
    await expect(frame.getByTestId("sealed-hash").getAttribute("data-hash")).resolves.toBe(expected);
    await frame.scrollIntoViewIfNeeded();
    await shot("16-deck-approval-frame");
    await frame.getByRole("button", { name: /^Send: / }).click();
    await page.locator('[data-testid="fx-send"][data-phase="verified"]').waitFor({ timeout: 20_000 });
    await expect(page.getByTestId("email-done").textContent()).resolves.toMatch(/Tamam — sent to Karim/);
    await page.locator('svg[data-avatar-state="done"]').waitFor({ timeout: 10_000 });
    await expect(page.getByTestId("avatar-state").textContent()).resolves.toMatch(/Tamam! Done/);
    await page.getByTestId("email-done").scrollIntoViewIfNeeded();
    await shot("16-deck-verified");
    expect(requests.every((u) => u.startsWith(BASE))).toBe(true);
    expect(cspViolations).toEqual([]);
  });
});
