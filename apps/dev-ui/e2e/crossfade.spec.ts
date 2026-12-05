// Opening a component swaps the Stage frame's document with a View Transition crossfade (stage/frame-document.ts). The
// browser runs the transition's update, the write, once it has captured the old pixels. A transition that never gets
// there must not keep the component's preview out of the frame (#146): past a short wait the document is written
// without it. Here every transition's update is held for good, so the wait is certain, not left to timing.
import { test, expect, type Page } from "@playwright/test";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

/** Every View Transition started from here on holds its update: the browser never runs it. */
async function holdEveryTransition(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const start = document.startViewTransition.bind(document);
    const w = window as unknown as { pdTransitions: number };
    w.pdTransitions = 0;
    document.startViewTransition = ((update?: () => unknown) => {
      w.pdTransitions++;
      void update;
      return start(() => new Promise<void>(() => {}));
    }) as typeof document.startViewTransition;
  });
}

const frameShows = (page: Page, id: string) =>
  expect(page.frameLocator("#preview-frame").locator(`body[data-component-id='${id}']`)).toBeAttached({ timeout: 2_000 });

test("a crossfade whose update the browser never runs still shows the component, on the first view and the next", async ({ page }) => {
  await holdEveryTransition(page);
  await page.goto("/atoms/badge");
  await frameShows(page, "atoms/badge");
  await page.locator('.sidebar-tree a.tree-link[href="/atoms/button"]').click();
  await frameShows(page, "atoms/button");
  await expect(page.frameLocator("#preview-frame").locator("button")).toHaveText("Action");
  // The swaps went through transitions: this tests the wait, not a browser without them.
  expect(await page.evaluate(() => (window as unknown as { pdTransitions: number }).pdTransitions)).toBeGreaterThanOrEqual(2);
});
