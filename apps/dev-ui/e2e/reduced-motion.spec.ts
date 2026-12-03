// Every page of this suite runs with reduced motion (playwright.config.ts, contextOptions): the setting applies, so
// no View Transition runs and a click never waits on one's overlay (#182). A spec that tests a transition turns it
// back on for itself.
import { expect, test } from "@playwright/test";

test("a page in this suite prefers reduced motion", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
});

test.describe("a spec that tests a transition", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("turns it back on for itself", async ({ page }) => {
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(false);
  });
});
