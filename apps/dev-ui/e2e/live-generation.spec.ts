// The workbench and the live-reload generation (core/generation.ts): a document that was taken before a
// change the shell has since heard of is fetched again, and a document older than the one a frame shows
// never replaces it. A response is held in the route after the server has produced it, so which one is
// older does not depend on timing. The spec writes into test-bench and restores it after each test.
import { expect, test, type Page, type Route } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PD_GENERATION_HEADER, generationBehind } from "@pattern-dump/contracts";
import { CROSSFADE_WAIT_MS } from "../src/stage/frame-document.js";
import { gotoComponent } from "./helpers.js";
import { save } from "../../../test-support/save.js";

const testBench = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../test-bench");
const ICON = path.join(testBench, "src/patterns/atoms/icon/icon.hbs");
const BUTTON = path.join(testBench, "src/patterns/atoms/button/button.json");
const CHIP = path.join(testBench, "src/patterns/atoms/chip/chip.hbs");
const originals = new Map<string, string>();

test.beforeEach(async () => { for (const f of [ICON, BUTTON, CHIP]) originals.set(f, await readFile(f, "utf8")); });
test.afterEach(async ({ page }) => {
  const before = await serverGeneration(page);
  for (const [f, text] of originals) await save(f, text);
  // Let the restores be handled before the next spec.
  await expect.poll(async () => generationBehind(before, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);
});

const serverGeneration = async (page: Page) => (await page.request.get("/api/version")).headers()[PD_GENERATION_HEADER.toLowerCase()];
const srcdoc = (page: Page) => page.locator("#preview-frame").getAttribute("srcdoc");

/** Hold the first response to `pattern`, after the server has produced it, until released. */
async function holdFirst(page: Page, pattern: Parameters<Page["route"]>[0]) {
  let release = (): void => {};
  let produced = (_generation: string): void => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const fetched = new Promise<string>(resolve => { produced = resolve; });
  let held = false;
  await page.route(pattern, async (route: Route) => {
    if (held) return route.continue();
    held = true;
    const response = await route.fetch();
    produced(response.headers()[PD_GENERATION_HEADER.toLowerCase()] ?? "");
    await gate;
    return route.fulfill({ response });
  });
  return { fetched, release: () => release() };
}

test("a component opened while it changed is fetched again: its preview is the changed one", async ({ page }) => {
  await gotoComponent(page, "atoms/button");
  // The detail navigation fetches for atoms/icon is produced, then held.
  const hold = await holdFirst(page, "**/api/component/atoms/icon");
  await page.locator('.sidebar-tree a.tree-link[href="/atoms/icon"]').click();
  const generation = await hold.fetched;

  // The change, handled meanwhile: its reload names atoms/icon, which is not yet the open component.
  await save(ICON, `${originals.get(ICON)}<b class="zz-generation">changed while opening</b>\n`);
  await expect.poll(async () => generationBehind(generation, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);

  hold.release();
  // The held detail is from before the change; the shell has heard of a newer generation and fetches again.
  await expect.poll(() => srcdoc(page), { timeout: 10_000 }).toContain("changed while opening");
  await page.unrouteAll({ behavior: "wait" });
});

// Opening a component swaps the frame's document with a View Transition crossfade, whose write runs later, once the
// old pixels are captured. The refetch above writes directly. On a slow runner the transition's write came last and
// put the document from before the change back (#171). Here every transition's update is held until the refetch has
// been shown, and so is the crossfade's own fallback (CROSSFADE_WAIT_MS, #146). Released together, the held fallback
// runs first and makes the swap's late write; the transition's update then finds it done. The late write is certain,
// not left to timing.
test.describe("with View Transitions", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("a component opened while it changed keeps the changed preview when the swap's transition writes last", async ({ page }) => {
    await page.addInitScript((fallbackMs: number) => {
      const start = document.startViewTransition.bind(document);
      const setTimer = window.setTimeout.bind(window);
      const heldTimers: (() => void)[] = [];
      let gate: Promise<void> | null = null;
      let open = (): void => {};
      const held: Promise<unknown>[] = [];
      const w = window as unknown as { pdHoldTransitions: () => void; pdLetTransitionsGo: () => Promise<number> };
      w.pdHoldTransitions = () => { gate = new Promise<void>(resolve => { open = resolve; }); };
      w.pdLetTransitionsGo = async () => {
        open(); gate = null;
        heldTimers.splice(0).forEach(run => run());
        await Promise.all(held);
        return held.length;
      };
      // The crossfade's fallback timer, set while transitions are held: held with them.
      window.setTimeout = ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
        if (gate && ms === fallbackMs && typeof handler === "function") {
          heldTimers.push(() => { (handler as (...a: unknown[]) => void)(...args); });
          (window as unknown as { pdHeldFallbacks: number }).pdHeldFallbacks = heldTimers.length;
          return 0;
        }
        return setTimer(handler, ms, ...args);
      }) as typeof window.setTimeout;
      document.startViewTransition = ((update?: () => unknown) => {
        const wait = gate;
        if (!wait) return start(update);
        const transition = start(async () => { await wait; await update?.(); });
        held.push(transition.updateCallbackDone.catch(() => {}));
        return transition;
      }) as typeof document.startViewTransition;
    }, CROSSFADE_WAIT_MS);
    await gotoComponent(page, "atoms/button");
    const hold = await holdFirst(page, "**/api/component/atoms/icon");
    await page.locator('.sidebar-tree a.tree-link[href="/atoms/icon"]').click();
    const generation = await hold.fetched;
    await save(ICON, `${originals.get(ICON)}<b class="zz-generation">changed while opening</b>\n`);
    await expect.poll(async () => generationBehind(generation, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);

    // The held detail is applied: its swap's transition is held, and the refetch shows the changed preview.
    await page.evaluate(() => (window as unknown as { pdHoldTransitions: () => void }).pdHoldTransitions());
    hold.release();
    await expect.poll(() => srcdoc(page), { timeout: 10_000 }).toContain("changed while opening");

    // The swap's write runs last, made by its held fallback. Its document is older than the one shown, so that stays.
    const ran = await page.evaluate(() => (window as unknown as { pdLetTransitionsGo: () => Promise<number> }).pdLetTransitionsGo());
    expect(ran).toBeGreaterThan(0);
    // The fallback was held: unheld, it would have written the swap's document before the refetch, not after it.
    expect(await page.evaluate(() => (window as unknown as { pdHeldFallbacks?: number }).pdHeldFallbacks ?? 0)).toBeGreaterThan(0);
    expect(await srcdoc(page)).toContain("changed while opening");
    await page.unrouteAll({ behavior: "wait" });
  });
});

// The refetch above is of the default variant's document. A variant picked while it is in flight is what the frame
// shows, and the default arriving after it never replaces it.
test("a variant picked while the default preview is fetched again stays: the default arrives after it, and is dropped", async ({ page }) => {
  const isDefault = (url: URL) => url.pathname === "/preview/atoms/chip" && !url.searchParams.has("variant");
  // Set once the shell has read the default refetch's body and acted on it: the flag is set in a task after the
  // body's promise resolves, so the shell's own continuation of it has run by then.
  await page.addInitScript(() => {
    const text = Response.prototype.text;
    Response.prototype.text = function (this: Response) {
      const body = text.call(this);
      const url = new URL(this.url);
      if (url.pathname === "/preview/atoms/chip" && !url.searchParams.has("variant")) {
        void body.then(() => setTimeout(() => { (window as unknown as { pdDefaultHandled: boolean }).pdDefaultHandled = true; }, 0));
      }
      return body;
    };
  });
  await gotoComponent(page, "atoms/button");
  const detail = await holdFirst(page, "**/api/component/atoms/chip");
  await page.locator('.sidebar-tree a.tree-link[href="/atoms/chip"]').click();
  const generation = await detail.fetched;
  await save(CHIP, `${originals.get(CHIP)}<b class="zz-generation">changed while opening</b>\n`);
  await expect.poll(async () => generationBehind(generation, await serverGeneration(page)), { timeout: 10_000 }).toBe(true);

  // The held detail is applied; it is behind the change, so the default preview is fetched again, and held.
  const refetch = await holdFirst(page, isDefault);
  detail.release();
  await refetch.fetched;

  // Meanwhile the user picks a variant, and the frame shows it.
  await page.locator(".variant-select").selectOption("danger");
  await expect.poll(() => srcdoc(page), { timeout: 10_000 }).toContain("Danger Chip");

  // The default's refetch arrives last: the variant stays.
  refetch.release();
  await page.waitForFunction(() => (window as unknown as { pdDefaultHandled?: boolean }).pdDefaultHandled === true);
  expect(await srcdoc(page)).toContain("Danger Chip");
  await page.unrouteAll({ behavior: "wait" });
});

test("an older preview response never replaces a newer one: two quick saves, the first resolving last", async ({ page }) => {
  await gotoComponent(page, "atoms/button");
  const data = JSON.parse(originals.get(BUTTON)!) as Record<string, unknown>;
  // The first save's preview is produced, then held.
  const hold = await holdFirst(page, "**/preview/atoms/button*");
  await save(BUTTON, JSON.stringify({ ...data, label: "First save" }));
  await hold.fetched;

  // Every document the frame is given, in order: the end state alone would not show a stale document that
  // was put in and then fetched again.
  await page.evaluate(() => {
    const frame = document.getElementById("preview-frame")!;
    const shown: string[] = [];
    (window as unknown as { shown: string[] }).shown = shown;
    new MutationObserver(() => { shown.push(frame.getAttribute("srcdoc") ?? ""); })
      .observe(frame, { attributes: true, attributeFilter: ["srcdoc"] });
  });
  // The second save's preview goes through and is shown.
  await save(BUTTON, JSON.stringify({ ...data, label: "Second save" }));
  await expect.poll(() => srcdoc(page), { timeout: 10_000 }).toContain("Second save");

  // The first one arrives last, and is dropped: it is older than what the frame shows, so the frame is
  // never given it.
  hold.release();
  await page.waitForTimeout(1_000);
  const shown = await page.evaluate(() => (window as unknown as { shown: string[] }).shown);
  const second = shown.findIndex(doc => doc.includes("Second save"));
  expect(second).toBeGreaterThanOrEqual(0);
  expect(shown.slice(second).filter(doc => doc.includes("First save"))).toEqual([]);
  await page.unrouteAll({ behavior: "wait" });
});
