// The Tokens view (stage/tokens-view.ts) on test-bench: the rail's Tokens link opens every design token in the Stage,
// a real table per group with column and row headings, each value as text beside its swatch; the filters; a "Used by"
// link opens the component; it works from the keyboard, at 200% text (rows stack, and stay a table for assistive
// technology), in dark and in forced colours, and reads the tokens again when design.tokens.json is saved. The
// Inspector's Tokens tab (inspector/tokens-tab.ts) lists the open component's tokens. Waits for the view's own ready
// signal (data-pd-ready), as for the Stage's frame (#274).
import { chromium, expect, test, type Page } from "@playwright/test";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import path from "node:path";
import { PD_ROUTES, type TokensAnswer } from "@pattern-dump/contracts";
import { save } from "../../../test-support/save.js";
import { gotoComponent, waitForStageReady } from "./helpers.js";

const ready = (page: Page) => page.locator(".tokens-view[data-pd-ready]");
const testBench = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../test-bench");

async function openTokens(page: Page): Promise<void> {
  await page.goto("/_tokens");
  await expect(ready(page)).toBeVisible();
}

test.describe("the Tokens view", () => {
  test("the rail's Tokens link opens it: a table per group, every token with its values as text", async ({ page }) => {
    const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
    expect(answer.tokens.length).toBeGreaterThan(0);
    // Wide enough for test-bench's seven value columns to stay a table (they stack below 60em of Stage width).
    await page.setViewportSize({ width: 1600, height: 900 });
    await gotoComponent(page, "atoms/button");
    await page.getByRole("link", { name: "Tokens", exact: true }).click();
    await expect(ready(page)).toBeVisible();
    await expect(page).toHaveURL(/\/_tokens$/);
    await expect(page.locator(".rail-tokens-link")).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "Tokens" })).toBeVisible();

    await expect(page.locator("tr.token-row")).toHaveCount(answer.tokens.length);
    // Real tables: a column heading per theme and scheme, a row heading per token.
    const table = page.getByRole("table").first();
    await expect(table.getByRole("columnheader", { name: "Token" })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Description" })).toBeVisible();
    for (const t of answer.tokens) {
      const row = page.locator(`tr.token-row[data-token="${t.name}"]`);
      await expect(row.getByRole("rowheader")).toContainText(t.name);
      // Each resolved value is there as text, a swatch never alone.
      for (const v of t.values.filter(x => x.value !== null)) await expect(row).toContainText(v.value!);
    }
    // test-bench's DTCG file describes no token: each says it has no description, words in the normal ink, the glyph marks it.
    const missing = page.locator(".token-undescribed").first();
    await expect(missing).toContainText("No description");
    const [text, glyph] = await missing.evaluate(el => [getComputedStyle(el).color,
      getComputedStyle(el.querySelector(".token-undescribed-glyph")!).color]);
    expect(text).not.toBe(glyph);
  });

  test("the filters narrow the list and say how many are shown", async ({ page }) => {
    const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
    await openTokens(page);
    const name = answer.tokens.map(t => t.name).sort((a, b) => b.length - a.length)[0]!;
    await page.locator(".tokens-view").getByLabel("Filter", { exact: true }).fill(name);
    const shown = page.locator("tr.token-row:visible");
    await expect(shown.filter({ hasText: name }).first()).toBeVisible();
    const count = await shown.count();
    expect(count).toBeLessThan(answer.tokens.length);
    await expect(shown.filter({ hasNotText: name })).toHaveCount(0);
    await expect(page.locator(".tokens-status")).toHaveText(`Showing ${count} of ${answer.tokens.length} tokens.`);
    await page.locator(".tokens-view").getByLabel("Filter", { exact: true }).fill("");
    await page.locator(".tokens-view").getByLabel(/Only undescribed/).check();
    await expect(page.locator("tr.token-row:visible")).toHaveCount(answer.tokens.filter(t => t.description === null).length);
  });

  test("a Used by link opens the component that reads the token, from the keyboard too", async ({ page }) => {
    const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
    const read = answer.tokens.find(t => t.usedBy.length > 0);
    expect(read, "test-bench has a token a component reads").toBeDefined();
    const id = read!.usedBy[0]!;
    await openTokens(page);
    const link = page.locator(`tr.token-row[data-token="${read!.name}"] a.token-used-link`, { hasText: id });
    await link.focus();
    await page.keyboard.press("Enter");
    await waitForStageReady(page, id);
    await expect(page).toHaveURL(new RegExp(`/${id}$`));
    await expect(page.locator(".rail-tokens-link")).not.toHaveAttribute("aria-current", "page");
    // Back returns to the view.
    await page.goBack();
    await expect(ready(page)).toBeVisible();
  });

  test("a long id under Used by breaks only after a slash", async ({ page }) => {
    // A narrow Stage and an id with hyphens and short segments, as Pattern Lab's numbered folders have them.
    const id = "01-molecules/blocks/block-tile-with-a-longer-name/another-folder-level/one-more-nested-level/block-tile";
    let name = "";
    await page.route(`**${PD_ROUTES.tokens}*`, async route => {
      const answer = await (await route.fetch()).json() as TokensAnswer;
      const t = answer.tokens.find(x => x.usedBy.length > 0)!;
      name = t.name;
      t.usedBy = [id];
      await route.fulfill({ json: answer });
    });
    await page.setViewportSize({ width: 900, height: 900 });
    await openTokens(page);
    const link = page.locator(`tr.token-row[data-token="${name}"] a.token-used-link`);
    await expect(link).toHaveText(id);
    await expect(link).toHaveAccessibleName(id);
    // Where each line starts, measured on the text, whatever the markup: the top of each character's box.
    const breaks = await link.evaluate(a => {
      const chars: Array<{ ch: string; top: number }> = [];
      const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        for (let i = 0; i < n.textContent!.length; i++) {
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          chars.push({ ch: n.textContent![i]!, top: Math.round(r.getBoundingClientRect().top) });
        }
      }
      return chars.flatMap((c, i) => (i > 0 && c.top > chars[i - 1]!.top ? [chars.slice(0, i).map(x => x.ch).join("")] : []));
    });
    // The id (longer than its column) wraps, and every line but the last ends with a slash.
    expect(breaks.length).toBeGreaterThan(0);
    for (const before of breaks) expect(before, before).toMatch(/\/$/);
  });

  test("Used by names the base styles that read a token in a rule of no class", async ({ page }) => {
    // test-bench's base layer reads no token in such a rule, so the answer gets one (the server's side: tokens.spec.ts).
    const base = { file: "src/styles/00-base/_document.scss", selector: "body, h1" };
    let name = "";
    await page.route(`**${PD_ROUTES.tokens}*`, async route => {
      const answer = await (await route.fetch()).json() as TokensAnswer;
      const t = answer.tokens.find(x => x.usedBy.length === 0)!;
      name = t.name;
      t.usedByBase = [base];
      await route.fulfill({ json: answer });
    });
    await openTokens(page);
    const cell = page.locator(`tr.token-row[data-token="${name}"] .token-used-by`);
    await expect(cell.locator(".token-used-base")).toHaveText("Base styles: body, h1 in _document.scss");
    await expect(cell.locator(".token-used-base code")).toHaveText("_document.scss");
    await expect(cell.locator(".token-none")).toHaveCount(0);
  });

  test("the Audit tab has the token section beside the findings, and links to the view", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await page.click(".panel-tabs button[data-tab='audit']");
    const heading = page.getByRole("heading", { name: /^Design tokens \(TOKEN_UNDESCRIBED/ });
    await expect(heading).toBeVisible();
    // test-bench's DTCG file describes no token yet: a finding each.
    await expect(page.locator(".audit-tokens")).toContainText("has no description in src/styles/design.tokens.json");
    await page.locator("a.audit-tokens-link").click();
    await expect(ready(page)).toBeVisible();
  });

  test("dark: the view follows the workbench's scheme", async ({ page }) => {
    await openTokens(page);
    const light = await page.locator(".tokens-view").evaluate(el => getComputedStyle(el).color);
    await page.click("label[for=pd-scheme-dark]");
    await expect.poll(() => page.locator(".tokens-view").evaluate(el => getComputedStyle(el).color)).not.toBe(light);
  });

  test("forced colours: a swatch keeps its colour, and its value stays beside it as text", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openTokens(page);
    const swatch = page.locator(".token-swatch").first();
    await expect(swatch).toBeVisible();
    expect(await swatch.evaluate(el => getComputedStyle(el).forcedColorAdjust)).toBe("none");
    await expect(swatch.locator("xpath=following-sibling::code")).not.toBeEmpty();
  });
});

test.describe("the Inspector's Tokens tab", () => {
  test("lists the tokens the open component reads, with their values as text, and links to the full list", async ({ page }) => {
    const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
    const id = answer.tokens.find(t => t.usedBy.length > 0)?.usedBy[0];
    expect(id, "test-bench has a component that reads a token").toBeDefined();
    const read = answer.tokens.filter(t => t.usedBy.includes(id!)).map(t => t.name);
    await page.setViewportSize({ width: 1600, height: 900 });
    await gotoComponent(page, id!);
    await page.getByRole("tab", { name: "Tokens" }).click();
    const tab = page.locator(".panel-content .tokens-tab");
    await expect(tab.getByRole("heading", { name: "Tokens this component reads" })).toBeVisible();
    await expect(tab.locator(".tokens-tab-item")).toHaveCount(read.length);
    for (const name of read) {
      const item = tab.locator(`.tokens-tab-item[data-token="${name}"]`);
      await expect(item.getByRole("heading", { level: 4 })).toHaveText(name);
      const t = answer.tokens.find(x => x.name === name)!;
      for (const v of t.values.filter(x => x.value !== null)) await expect(item).toContainText(v.value!);
    }
    await tab.getByRole("link", { name: "All tokens" }).click();
    await expect(ready(page)).toBeVisible();
  });

  test("says so for a component that reads no token", async ({ page }) => {
    const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
    const tree = await (await page.request.get(PD_ROUTES.tree)).json() as { roots: Array<{ path: string; kind: string; children?: unknown[] }> };
    const ids: string[] = [];
    const walk = (nodes: Array<{ path: string; kind: string; children?: unknown[] }>): void => nodes.forEach(n => {
      if (n.kind === "component") ids.push(n.path);
      walk((n.children ?? []) as typeof nodes);
    });
    walk(tree.roots);
    const none = ids.find(id => !answer.tokens.some(t => t.usedBy.includes(id)))!;
    await page.setViewportSize({ width: 1600, height: 900 });
    await gotoComponent(page, none);
    await page.getByRole("tab", { name: "Tokens" }).click();
    await expect(page.locator(".panel-content .tokens-tab")).toContainText("It reads no design token.");
  });
});

/** The shell is served the real answer as `edit` changes it: the merging of identical values is display only, and
 *  test-bench's themes have no two that match. */
async function serveTokens(page: Page, edit: (answer: TokensAnswer) => void): Promise<TokensAnswer> {
  const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
  edit(answer);
  await page.route(url => new URL(url).pathname === PD_ROUTES.tokens, route => route.fulfill({ json: answer }));
  return answer;
}
/** Give token `t` the value `value` under a theme and scheme. */
function setValue(t: TokensAnswer["tokens"][number], theme: string, scheme: "light" | "dark", value: string): void {
  const v = t.values.find(x => x.theme === theme && x.scheme === scheme);
  if (!v) throw new Error(`test-bench's answer has no ${theme} (${scheme}) value for ${t.name}`);
  v.value = value;
  delete v.problem;
}
/** test-bench's light theme and its light-and-dark "system" theme, the same in light, as most projects have them. */
function systemRepeatsLight(t: TokensAnswer["tokens"][number], light: string, dark: string): void {
  setValue(t, "light", "light", light);
  setValue(t, "system", "light", light);
  setValue(t, "system", "dark", dark);
}

test.describe("values two themes share (#306)", () => {
  test("the Inspector's Tokens tab shows the value once, under the labels of both", async ({ page }) => {
    let name = "";
    let id = "";
    await serveTokens(page, answer => {
      const t = answer.tokens.find(x => x.usedBy.length > 0)!;
      name = t.name;
      id = t.usedBy[0]!;
      systemRepeatsLight(t, "#0f6cbd", "#115ea3");
    });
    await page.setViewportSize({ width: 1600, height: 900 });
    await gotoComponent(page, id);
    await page.getByRole("tab", { name: "Tokens" }).click();
    const item = page.locator(`.panel-content .tokens-tab-item[data-token="${name}"]`);
    const labels = item.locator("dt.tokens-tab-theme");
    await expect(labels.filter({ hasText: "Light, System (light)" })).toHaveCount(1);
    // Every label is in the term's text, so a screen reader hears both; neither stands alone any more.
    expect(await labels.allTextContents()).not.toContain("Light");
    expect(await labels.allTextContents()).not.toContain("System (light)");
    expect(await labels.allTextContents()).toContain("System (dark)");
    await expect(item.locator('dt:text-is("Light, System (light)") + dd')).toContainText("#0f6cbd");
    // In the theme picker's order: light before dark.
    const texts = await labels.allTextContents();
    expect(texts.indexOf("Light, System (light)")).toBeLessThan(texts.indexOf("System (dark)"));
  });

  test("the Tokens view merges two columns only where every token of the group has the same value in both", async ({ page }) => {
    await serveTokens(page, answer => {
      const [a, b, c, d] = answer.tokens;
      // Two groups of two (a group is the DTCG path without its last part): in "same", both tokens repeat light
      // under system (light); in "apart", one does and the other doesn't.
      a!.path = "same.a"; b!.path = "same.b"; c!.path = "apart.c"; d!.path = "apart.d";
      systemRepeatsLight(a!, "#0f6cbd", "#115ea3");
      systemRepeatsLight(b!, "#ffffff", "#000000");
      systemRepeatsLight(c!, "#0f6cbd", "#115ea3");
      systemRepeatsLight(d!, "#ffffff", "#000000");
      setValue(d!, "system", "light", "#fafafa");
    });
    await page.setViewportSize({ width: 1600, height: 900 });
    await openTokens(page);
    const group = (name: string) => page.locator(".tokens-group").filter({ has: page.getByRole("heading", { level: 2, name, exact: true }) });
    const same = group("same");
    await expect(same.getByRole("columnheader", { name: "Light, System (light)", exact: true })).toHaveCount(1);
    await expect(same.getByRole("columnheader", { name: "Light", exact: true })).toHaveCount(0);
    // Each cell is labelled with every theme it stands for, for the stacked rows.
    await expect(same.locator('td[data-label="Light, System (light)"]')).toHaveCount(2);
    const apart = group("apart");
    await expect(apart.getByRole("columnheader", { name: "Light", exact: true })).toHaveCount(1);
    await expect(apart.getByRole("columnheader", { name: "System (light)", exact: true })).toHaveCount(1);
    await expect(apart.getByRole("columnheader", { name: "Light, System (light)", exact: true })).toHaveCount(0);
  });
});

/** The shell's socket, passed through but for the server's own tokens-changed: the test tells the shell of a save
 *  itself, so it tests the tab, not the dev server's watcher (#313). */
async function tokensSocket(page: Page) {
  const told: string[] = [];
  let heard = 0;
  let shell: { send(m: string): void } | null = null;
  await page.routeWebSocket(/^ws:/, ws => {
    shell = ws;
    const server = ws.connectToServer();
    server.onMessage(m => {
      let type = "?";
      try { type = (JSON.parse(String(m)) as { type?: string }).type ?? "?"; } catch { /* not JSON */ }
      if (type === "tokens-changed") { heard++; return; }
      told.push(type);
      ws.send(m);
    });
  });
  return {
    heard: () => heard,
    open: () => expect.poll(() => told.includes("hello"), { timeout: 10_000 }).toBe(true),
    tell: () => (shell as { send(m: string): void } | null)?.send(JSON.stringify({ type: "tokens-changed" })),
  };
}

test.describe("the Inspector's Tokens tab after a save (#280)", () => {
  test("a design.tokens.json saved, then restored, shows and drops its description without a reload", async ({ page }) => {
    const file = path.join(testBench, "src/styles/design.tokens.json");
    const original = await readFile(file, "utf8");
    const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
    const read = answer.tokens.find(t => t.usedBy.length > 0)!;
    const name = read.name;
    const socket = await tokensSocket(page);
    await page.setViewportSize({ width: 1600, height: 900 });
    await gotoComponent(page, read.usedBy[0]!);
    await socket.open();
    await page.getByRole("tab", { name: "Tokens" }).click();
    const item = page.locator(`.panel-content .tokens-tab-item[data-token="${name}"]`);
    await expect(item.locator(".token-undescribed")).toBeVisible();
    await page.evaluate(() => { (window as Window & { __noReload?: boolean }).__noReload = true; });
    const before = socket.heard();
    try {
      await save(file, JSON.stringify({ described: { $description: "Saved while the tab is open.",
        $extensions: { "design.pattern-dump": { property: name } } } }, null, 2));
      socket.tell();
      await expect(item.locator(".tokens-tab-description")).toHaveText("Saved while the tab is open.", { timeout: 10_000 });
      expect(await page.evaluate(() => (window as Window & { __noReload?: boolean }).__noReload)).toBe(true);
    } finally {
      await save(file, original);
      socket.tell();
      // The server's own tokens-changed for both saves, counted from before the first and held back here, so the
      // restore's doesn't reach the next spec's page. One may not come at all while #313 is open: a short wait.
      await expect.poll(() => socket.heard() >= before + 2, { timeout: 5_000 }).toBe(true).catch(() => {});
    }
    await expect(item.locator(".token-undescribed")).toBeVisible({ timeout: 10_000 });
    expect(await page.evaluate(() => (window as Window & { __noReload?: boolean }).__noReload)).toBe(true);
  });
});

test.describe("the Tokens view after a save", () => {
  test.describe.configure({ retries: 2 });
  test("a design.tokens.json saved, then restored, shows and drops its description without a reload", async ({ page }) => {
    // Quarantined while #313 is open: its fix turns this test back on.
    test.fixme(true, "#313: on Linux the dev server can miss a save renamed into place, so no tokens-changed comes");
    const file = path.join(testBench, "src/styles/design.tokens.json");
    const original = await readFile(file, "utf8");
    const answer = await (await page.request.get(PD_ROUTES.tokens)).json() as TokensAnswer;
    const name = answer.tokens[0]!.name;
    await openTokens(page);
    await page.evaluate(() => { (window as Window & { __noReload?: boolean }).__noReload = true; });
    const row = page.locator(`tr.token-row[data-token="${name}"]`);
    await expect(row.locator(".token-undescribed")).toBeVisible();
    try {
      await save(file, JSON.stringify({ described: { $description: "Saved while the view is open.",
        $extensions: { "design.pattern-dump": { property: name } } } }, null, 2));
      await expect(row.locator(".token-description-text")).toHaveText("Saved while the view is open.", { timeout: 10_000 });
      expect(await page.evaluate(() => (window as Window & { __noReload?: boolean }).__noReload)).toBe(true);
    } finally {
      await save(file, original);
      // The restore's own refresh, so it doesn't land in the next spec.
      await expect(row.locator(".token-undescribed")).toBeVisible({ timeout: 10_000 }).catch(() => {});
    }
  });
});

test.describe("the Tokens view at 200% text", () => {
  let profile = "";
  test.afterAll(async () => { if (profile) await rm(profile, { recursive: true, force: true }); });

  test("rows stack under their labels and nothing scrolls sideways", async ({}, testInfo) => {
    // The browser's own font-size setting, as text-size.spec.ts sets it: a fresh profile in the full Chromium build.
    profile = await mkdtemp(path.join(tmpdir(), "pd-tokens-200-"));
    await mkdir(path.join(profile, "Default"), { recursive: true });
    await save(path.join(profile, "Default", "Preferences"), JSON.stringify({ webkit: { webprefs: { default_font_size: 32 } } }));
    const context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", baseURL: testInfo.project.use.baseURL!, viewport: { width: 1280, height: 800 }, reducedMotion: "reduce",
    });
    try {
      const page = context.pages()[0] ?? await context.newPage();
      await openTokens(page);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");
      // Stacked: no column headings shown, each cell labelled from data-label.
      await expect(page.locator(".tokens-table thead th").first()).not.toBeInViewport();
      expect(await page.locator(".tokens-table tr.token-row").first().evaluate(el => getComputedStyle(el).display)).toBe("block");
      // Still a table for assistive technology: its rows, cells, and column and row headings are in the tree.
      const table = page.getByRole("table").first();
      await expect(table.getByRole("columnheader", { name: "Description" })).toHaveCount(1);
      await expect(table.getByRole("rowheader").first()).toBeAttached();
      await expect(table.getByRole("cell").first()).toBeAttached();
      expect(await page.locator("td.token-value").first().evaluate(el => getComputedStyle(el, "::before").content)).not.toBe("none");
      const overflow = await page.evaluate(() => {
        const o = document.getElementById("category-overview")!;
        return { page: document.documentElement.scrollWidth > innerWidth, view: o.scrollWidth > o.clientWidth };
      });
      expect(overflow).toEqual({ page: false, view: false });
    } finally {
      await context.close();
    }
  });
});
