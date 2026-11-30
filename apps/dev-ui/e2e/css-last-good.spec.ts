// A reload after a stylesheet fails to compile (#166): the preview keeps the stylesheet's last good CSS, read off the
// rendered button, and the Console still says the stylesheet is broken, so the old CSS can't pass for a success. Once
// the file compiles again, a reload shows no such line.
//
// Writes into the git-tracked test-bench, like the other HMR specs, and restores in a finally.
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gotoComponentReady } from "./helpers.js";
import { save } from "../../../test-support/save.js";

const testBench = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../test-bench");
const scss = path.join(testBench, "src/styles/01-atoms/button.scss");
const buildError = (page: Page) =>
  page.locator('#dock-panel-console .console p[data-level="error"]', { hasText: "Build error: SCSS button.scss" });
const padding = (page: Page) => page.frameLocator("#preview-frame").locator(".df-button").first()
  .evaluate(el => getComputedStyle(el).paddingTop);

/** The workbench loaded afresh on the button, with the Console open. */
async function load(page: Page): Promise<void> {
  await gotoComponentReady(page, "atoms/button");
  await page.click("#dock-tab-console");
}

test("after a broken save and a reload: the last good CSS, and the error on the Console", async ({ page }) => {
  test.setTimeout(60_000);
  const original = await readFile(scss, "utf8");
  await load(page);
  // The button's own stylesheet painted: $df-space-sm, not the UA's padding.
  const good = "24px";
  await expect.poll(() => padding(page)).toBe(good);
  try {
    await save(scss, `${original}\n.pd-broken { color: ; }\n`);
    await expect(buildError(page)).toHaveCount(1, { timeout: 20_000 });

    await load(page);
    await expect(buildError(page)).toHaveCount(1);
    await expect(buildError(page)).toContainText("Expected expression.");
    await expect.poll(() => padding(page)).toBe(good);
  } finally {
    await save(scss, original);
  }
  // Fixed: a reload shows the CSS and no build error. Reloaded until the restore is handled.
  await expect.poll(async () => { await load(page); return buildError(page).count(); }, { timeout: 20_000 }).toBe(0);
  await expect.poll(() => padding(page)).toBe(good);
});
