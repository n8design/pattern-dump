// Which response may write which part of the workbench's view (#189, #190; design note DESIGN-264-VIEW-CLAIMS in the
// internal repo). The view has two layers: the page (the component or folder, and everything its detail gives: the
// dock's source, schema and diagnostics, the Inspector, the tree highlight) and the variant (the preview in the frame,
// the variant's data). A variant picked while a navigation or a refresh is on its way changes only the variant layer:
// the pick is kept, and the page layer still arrives. Each response is held in the route, so the order is certain.
// The spec writes into test-bench and restores it after each test.
import { expect, test, type Page, type Route } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PD_GENERATION_HEADER, PD_ROUTES, WORKBENCH_ROUTES, generationBehind } from "@pattern-dump/contracts";
import { gotoComponent } from "./helpers.js";
import { save } from "../../../test-support/save.js";

const testBench = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../test-bench");
const HBS = path.join(testBench, "src/patterns/atoms/button/button.hbs");
const SECONDARY = path.join(testBench, "src/patterns/atoms/button/button~secondary.json");
const originals = new Map<string, string>();

const serverGeneration = async (page: Page) => (await page.request.get("/api/version")).headers()[PD_GENERATION_HEADER.toLowerCase()];

test.beforeEach(async () => { for (const f of [HBS, SECONDARY]) originals.set(f, await readFile(f, "utf8")); });
test.afterEach(async ({ page }) => {
  const before = await serverGeneration(page);
  let changed = false;
  for (const [f, text] of originals) if ((await readFile(f, "utf8")) !== text) { await save(f, text); changed = true; }
  // Let the restores be handled before the next spec.
  if (changed) await expect.poll(async () => generationBehind(before, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);
});

/** Hold the first request `match` accepts until released; `asked` resolves when it is made. With `produce`, the
 *  server answers first and the answer is held (its generation is then the one at the time of asking). */
async function holdFirst(page: Page, match: (url: URL) => boolean, produce = false) {
  let release = (): void => {};
  let asked = (): void => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const wasAsked = new Promise<void>(resolve => { asked = resolve; });
  let held = false;
  await page.route(url => match(new URL(url)), async (route: Route) => {
    if (held) return route.continue();
    held = true;
    const response = produce ? await route.fetch() : null;
    asked();
    await gate;
    return response ? route.fulfill({ response }) : route.continue();
  });
  return { asked: wasAsked, release: () => release() };
}

/** Until the `n`th response to a request whose address `match` matches has its body, and the tasks after it have run.
 *  (A resource entry ends when the body has arrived.) */
async function pastResponse(page: Page, match: string, n: number): Promise<void> {
  await page.waitForFunction(([m, count]) => performance.getEntriesByType("resource")
    .filter(e => new RegExp(m as string).test(e.name) && (e as PerformanceResourceTiming).responseEnd > 0).length >= (count as number),
  [match, n] as const);
  await page.evaluate(() => new Promise(r => setTimeout(() => setTimeout(() => requestAnimationFrame(r)))));
}

/** `promise`, or a failure that names `step` after `ms` (a held request's `asked` has no timeout of its own, so a hang
 *  there would end in the test's timeout with no line). `state` says what the page had then. */
async function within<T>(promise: Promise<T>, ms: number, step: string, state: () => Promise<unknown>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => {
    void state().then(s => reject(new Error(`${step}: not within ${ms} ms; ${JSON.stringify(s)}`)),
      (e: unknown) => reject(new Error(`${step}: not within ${ms} ms; state unreadable: ${String(e)}`)));
  }, ms); });
  try { return await Promise.race([promise, late]); } finally { clearTimeout(timer); }
}

// test-bench's own DTCG file: the specs save over it and restore it, so each save is a change, never a file made again
// right after its removal (#313).
const TOKENS_FILE = path.join(testBench, "src/styles/design.tokens.json");
const firstToken = async (page: Page) =>
  (await (await page.request.get(PD_ROUTES.tokens)).json() as { tokens: Array<{ name: string }> }).tokens[0]!.name;
/** A DTCG file describing the token `name`, as tokens-view.spec.ts saves one. */
const describing = (name: string, text: string) => JSON.stringify({ described: { $description: text,
  $extensions: { "design.pattern-dump": { property: name } } } }, null, 2);

/** The shell's socket, passed through but for the server's own tokens-changed: the test tells the shell of a tokens
 *  save itself (`tell`), so what it tests is the view, not the dev server's watcher (#313). The server reads the file
 *  on every /api/tokens, so each read the shell makes still answers with the saved file. `told`: the types the shell
 *  was sent; `heard`: the server's own tokens-changed, held back. */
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
    told,
    heard: () => heard,
    /** Until the shell's socket is open and the server has said hello. */
    open: () => expect.poll(() => told.includes("hello"), { timeout: 10_000 }).toBe(true),
    tell: () => {
      if (!shell) throw new Error("the shell's socket isn't open");
      (shell as { send(m: string): void }).send(JSON.stringify({ type: "tokens-changed" }));
      told.push("tokens-changed (the test's)");
    },
  };
}

/** Put the tokens file back. The server's own tokens-changed for it is held back by `tokensSocket`, and it may not
 *  come at all while #313 is open: a short wait for it, so a late one doesn't reach the next spec's page. */
async function restoreTokens(original: string, socket: { heard(): number }) {
  const before = socket.heard();
  await save(TOKENS_FILE, original);
  await expect.poll(() => socket.heard() > before, { timeout: 5_000 }).toBe(true).catch(() => {});
}

const frameButton = (page: Page) => page.frameLocator("#preview-frame").locator("button");
const isButtonDetail = (url: URL, variant: string | null) =>
  url.pathname === "/api/component/atoms/button" && url.searchParams.get("variant") === variant;

test("Back from the variants gallery, the default picked while the detail is on its way: the pick and the page both show", async ({ page }) => {
  await gotoComponent(page, "atoms/button", "#secondary");
  await expect(frameButton(page)).toHaveText("Cancel");
  await page.locator(".variant-select").selectOption("__all__");
  await expect(page.locator("#variants-gallery")).toBeVisible();

  const hold = await holdFirst(page, url => isButtonDetail(url, "secondary"));
  await page.goBack();
  await hold.asked;
  await page.locator(".variant-select").selectOption("");
  hold.release();
  await pastResponse(page, "/api/component/atoms/button\\?variant=secondary", 2);

  // The variant layer: the pick, in the frame, the select and the URL.
  await expect(frameButton(page)).toHaveText("Action");
  await expect(page.locator(".variant-select")).toHaveValue("");
  await expect(page).toHaveURL(/\/atoms\/button$/);
  // The page layer: the component's single view, its source and Inspector.
  await expect(page.locator("#variants-gallery")).toBeHidden();
  await expect(page.locator("#single-preview")).toBeVisible();
  await expect(page.locator("#dock-panel-hbs .source-body")).toContainText("df-button");
  await expect(page.locator(".panel")).toContainText("A clickable element that triggers an action.");
});

test("a refresh after a template change, the default picked while its detail is on its way: the pick stays, the source is fresh", async ({ page }) => {
  // The socket is held until the change is saved, so the shell learns of it from the hello and refreshes the component.
  let releaseSocket!: () => void;
  const socketHeld = new Promise<void>(r => { releaseSocket = r; });
  await page.routeWebSocket(/^ws:/, async ws => { await socketHeld; ws.connectToServer(); });
  await gotoComponent(page, "atoms/button", "#secondary");
  await expect(frameButton(page)).toHaveText("Cancel");
  const before = await serverGeneration(page);
  await save(HBS, originals.get(HBS)!.replace("<button ", '<button data-changed="yes" '));
  await expect.poll(async () => generationBehind(before, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);

  const hold = await holdFirst(page, url => isButtonDetail(url, "secondary"));
  releaseSocket();
  await hold.asked;
  await page.locator(".variant-select").selectOption("");
  // The pick's own preview is the changed template's.
  await expect(frameButton(page)).toHaveAttribute("data-changed", "yes");
  hold.release();
  await pastResponse(page, "/api/component/atoms/button\\?variant=secondary", 2);

  await expect(frameButton(page)).toHaveText("Action");
  await expect(frameButton(page)).toHaveAttribute("data-changed", "yes");
  await expect(page.locator(".variant-select")).toHaveValue("");
  await expect(page.locator("#dock-panel-hbs .source-body")).toContainText('data-changed="yes"');
});

test("a detail fetched again after a change, a variant picked before it returns: the dock has the picked variant's diagnostics", async ({ page }) => {
  // Opening the button, its detail is produced and held while a change to the secondary variant's data is saved and
  // heard: the detail is behind it, so the shell fetches it again in the background. That refetch is held too.
  // The socket is passed through here, so the test knows when the shell has been told of the change.
  const told: string[] = [];
  await page.routeWebSocket(/^ws:/, ws => {
    const server = ws.connectToServer();
    server.onMessage(m => { told.push(String(m)); ws.send(m); });
  });
  await gotoComponent(page, "atoms/badge");
  const opening = await holdFirst(page, url => isButtonDetail(url, null), true);
  await page.locator('.sidebar-tree a.tree-link[href="/atoms/button"]').click();
  await opening.asked;
  const before = await serverGeneration(page);
  // A boolean field given a string: a SHAPE_MISMATCH on the secondary variant only.
  const toldBefore = told.length;
  await save(SECONDARY, JSON.stringify({ ...JSON.parse(originals.get(SECONDARY)!), disabled: "yes" }));
  await expect.poll(async () => generationBehind(before, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => told.slice(toldBefore).some(m => m.includes("atoms/button")), { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => new Promise(r => setTimeout(() => setTimeout(r))));
  // Registered later, it takes the next request: the refetch (the opening's is already held by the first).
  const refetch = await holdFirst(page, url => isButtonDetail(url, null), true);
  opening.release();
  await refetch.asked;

  // The secondary variant, picked before the refetch returns: its own detail arrives first.
  const picked = page.waitForResponse(r => isButtonDetail(new URL(r.url()), "secondary"));
  await page.locator(".variant-select").selectOption("secondary");
  await picked;
  await expect(frameButton(page)).toHaveText("Cancel");
  refetch.release();
  await pastResponse(page, "/api/component/atoms/button$", 2);

  await page.click("[data-tab='diagnostics']");
  await expect(page.locator("#dock-panel-diagnostics .diagnostics li[data-kind='SHAPE_MISMATCH']")).toContainText('"disabled"');
});

// A navigation to another view still on its way when the user goes back to the component shown, or picks one of its
// variants: the newer choice is the component, and the other view never lands over it (#189, #264 review).
const isBadgeDetail = (url: URL) => url.pathname === "/api/component/atoms/badge";

test("Back while another component's detail is on its way: the component stays, the other never lands", async ({ page }) => {
  await gotoComponent(page, "atoms/button");
  const hold = await holdFirst(page, isBadgeDetail);
  await page.locator('.sidebar-tree a.tree-link[href="/atoms/badge"]').click();
  await hold.asked;
  await page.goBack();
  await expect(page).toHaveURL(/\/atoms\/button$/);
  hold.release();
  await pastResponse(page, "/api/component/atoms/badge", 1);

  await expect(page.locator(".preview-caption")).toHaveText("atoms/button");
  await expect(frameButton(page)).toHaveText("Action");
  await expect(page.locator("#dock-panel-hbs .source-body")).toContainText("df-button");
  await expect(page.locator('.sidebar-tree a[href="/atoms/button"]')).toHaveAttribute("aria-current", "page");
});

test("a variant picked in the shown component's select while another's detail is on its way: the pick stands", async ({ page }) => {
  await gotoComponent(page, "atoms/button");
  const title = await page.title();
  const hold = await holdFirst(page, isBadgeDetail);
  await page.locator('.sidebar-tree a.tree-link[href="/atoms/badge"]').click();
  await hold.asked;
  await page.locator(".variant-select").selectOption("secondary");
  await expect(frameButton(page)).toHaveText("Cancel");
  hold.release();
  await pastResponse(page, "/api/component/atoms/badge", 1);

  await expect(page).toHaveURL(/\/atoms\/button#secondary$/);
  await expect(page.locator(".preview-caption")).toHaveText("atoms/button");
  await expect(frameButton(page)).toHaveText("Cancel");
  await expect(page.locator(".variant-select")).toHaveValue("secondary");
  await expect(page.locator("#dock-panel-hbs .source-body")).toContainText("df-button");
  // The tab names the component shown, not the one the cancelled navigation went to (#297).
  await expect(page).toHaveTitle(title);
});

test("a variant picked while the Tokens view is on its way: the component stays, and the Tokens link isn't current (#297)", async ({ page }) => {
  await gotoComponent(page, "atoms/button");
  const title = await page.title();
  const hold = await holdFirst(page, url => url.pathname === PD_ROUTES.tokens);
  await page.locator(".rail-tokens-link").click();
  await hold.asked;
  await page.locator(".variant-select").selectOption("secondary");
  await expect(frameButton(page)).toHaveText("Cancel");
  hold.release();
  await pastResponse(page, "/api/tokens", 1);

  await expect(page).toHaveURL(/\/atoms\/button#secondary$/);
  await expect(page.locator(".preview-caption")).toHaveText("atoms/button");
  await expect(page.locator(".tokens-view")).toHaveCount(0);
  await expect(page.locator(".rail-tokens-link")).not.toHaveAttribute("aria-current", "page");
  await expect(page.locator('.sidebar-tree a[href="/atoms/button"]')).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveTitle(title);
});

test("a variant picked in the variants gallery while a refresh is on its way: the refresh still applies (#296)", async ({ page }) => {
  // The socket is held until the change is saved, so the shell learns of it from the hello and refreshes the component.
  let releaseSocket!: () => void;
  const socketHeld = new Promise<void>(r => { releaseSocket = r; });
  await page.routeWebSocket(/^ws:/, async ws => { await socketHeld; ws.connectToServer(); });
  await page.goto("/atoms/button/variants");
  await expect(page.locator("#variants-gallery")).toBeVisible();
  const before = await serverGeneration(page);
  await save(HBS, originals.get(HBS)!.replace("<button ", '<button data-changed="yes" '));
  await expect.poll(async () => generationBehind(before, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);

  const hold = await holdFirst(page, url => isButtonDetail(url, null));
  releaseSocket();
  await hold.asked;
  await page.locator(".variant-select").selectOption("secondary");
  await expect(frameButton(page)).toHaveText("Cancel");
  hold.release();
  await pastResponse(page, "/api/component/atoms/button$", 2);

  await expect(page).toHaveURL(/\/atoms\/button#secondary$/);
  await expect(frameButton(page)).toHaveText("Cancel");
  await expect(page.locator(".variant-select")).toHaveValue("secondary");
  await expect(page.locator("#dock-panel-hbs .source-body")).toContainText('data-changed="yes"');
});

test("the Tokens view read again after saves, a component opened meanwhile: the component opens", async ({ page }) => {
  // Two saves while the view's read is held: the second asks for one more read after it (refreshTokens). By then a
  // component was opened, and that read must not cancel it. The test tells the shell of each save (tokensSocket).
  const original = await readFile(TOKENS_FILE, "utf8");
  const name = await firstToken(page);
  const socket = await tokensSocket(page);
  const told = socket.told;
  const state = async () => ({ url: page.url(), told, reads: await page.evaluate(() => performance
    .getEntriesByType("resource").filter(e => new URL(e.name).pathname === "/api/tokens")
    .map(e => ({ at: Math.round(e.startTime), done: (e as PerformanceResourceTiming).responseEnd > 0 }))) });
  await page.goto(WORKBENCH_ROUTES.tokens);
  await expect(page.locator(".tokens-view[data-pd-ready]")).toBeVisible();
  await socket.open();
  const read = await holdFirst(page, url => url.pathname === PD_ROUTES.tokens);
  try {
    await save(TOKENS_FILE, describing(name, "First save."));
    socket.tell();
    await within(read.asked, 10_000, "the read after the first save", state);
    await save(TOKENS_FILE, describing(name, "Second save."));
    // The second save's tokens-changed, which queues the read after the held one.
    socket.tell();
    await page.evaluate(() => new Promise(r => setTimeout(() => setTimeout(r))));

    const opening = await holdFirst(page, url => isButtonDetail(url, null));
    // Opened by the shell's own routing, as a link does (the tree's atoms folder is closed on this view).
    await page.evaluate(() => {
      history.pushState({}, "", "/atoms/button");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await within(opening.asked, 10_000, "the button's detail", state);
    read.release();
    await pastResponse(page, "/api/tokens", 2);
    opening.release();

    await expect(page).toHaveURL(/\/atoms\/button$/);
    await expect(page.locator(".preview-caption")).toHaveText("atoms/button");
    await expect(page.locator("#single-preview")).toBeVisible();
    await expect(page.locator('.sidebar-tree a[href="/atoms/button"]')).toHaveAttribute("aria-current", "page");
  } finally {
    await restoreTokens(original, socket);
  }
});

for (const first of ["answers", "fails"] as const) {
  test(`the Tokens view's first read ${first} after a save's read has drawn: the fresher view stays (#295)`, async ({ page }) => {
    // The view's own read is held; a save meanwhile reads the tokens again, and that read draws first. The held read,
    // older, then answers (as it was before the save) or fails: neither may draw over the fresher view.
    const original = await readFile(TOKENS_FILE, "utf8");
    const name = await firstToken(page);
    const socket = await tokensSocket(page);
    let release = (): void => {};
    let asked = (): void => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const wasAsked = new Promise<void>(resolve => { asked = resolve; });
    let held = false;
    await page.route(url => new URL(url).pathname === PD_ROUTES.tokens, async (route: Route) => {
      if (held) return route.continue();
      held = true;
      const response = first === "answers" ? await route.fetch() : null;
      asked();
      await gate;
      return response ? route.fulfill({ response }) : route.fulfill({ status: 500, body: "The held read failed." });
    });
    // From a component, as the socket connects once the first view is drawn.
    await gotoComponent(page, "atoms/button");
    await socket.open();
    await page.locator(".rail-tokens-link").click();
    await wasAsked;
    await expect(page).toHaveURL(new RegExp(`${WORKBENCH_ROUTES.tokens}$`));
    const text = "Saved while the view's first read is on its way.";
    const description = page.locator(`tr.token-row[data-token="${name}"] .token-description-text`);
    try {
      await save(TOKENS_FILE, describing(name, text));
      socket.tell();
      await expect(description).toHaveText(text, { timeout: 10_000 });
      release();
      await pastResponse(page, "/api/tokens", 2);
      await expect(description).toHaveText(text);
      await expect(page.locator(".stage-message")).toHaveCount(0);
    } finally {
      release();
      await restoreTokens(original, socket);
    }
  });
}
