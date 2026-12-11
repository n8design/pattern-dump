import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

// Safari leaves a preview drawn as its own layer (one that scrolls, or has fixed or animated parts) out of an SVG
// reference filter (rail/a11y-control.ts). There, Achromatopsia takes grayscale(), and the control says which types
// it can't draw everywhere. Playwright's WebKit draws the SVG filter on every layer, so these tests check what the
// workbench chooses per engine; the gap itself shows only in Safari.

const frameFilter = (page: Page): Promise<string> =>
  page.locator("#preview-frame").evaluate((f: HTMLIFrameElement) => getComputedStyle(f).filter);

const note = (page: Page) => page.locator(".cvd-safari-note");

test("in WebKit the panel says which types leave a layered preview in its colours; elsewhere it says nothing", async ({ page, browserName }) => {
  await gotoComponent(page, "atoms/button", "?cvd=deuteranopia:1");
  if (browserName === "webkit") {
    await expect(note(page)).toBeVisible();
    await expect(note(page)).toHaveText(/^In Safari, Protanopia, Deuteranopia and Tritanopia leave a preview\s+that scrolls/);
  } else {
    await expect(note(page)).toBeHidden();
  }
});

test("Achromatopsia is grayscale() at its severity in WebKit and the SVG filter elsewhere", async ({ page, browserName }) => {
  await gotoComponent(page, "atoms/button", "?cvd=achromatopsia:0.47");
  if (browserName === "webkit") expect(await frameFilter(page)).toBe("grayscale(0.47)");
  else expect(await frameFilter(page)).toMatch(/url\(["']?#cvd/);
});

test("the other types keep the SVG filter in every engine, and switching away from Achromatopsia drops grayscale()", async ({ page }) => {
  await gotoComponent(page, "atoms/button", "?cvd=achromatopsia:1");
  await page.click('.cvd-type-btn[data-cvd-type="tritanopia"]');
  expect(await frameFilter(page)).toMatch(/url\(["']?#cvd/);
  await page.click('.cvd-type-btn[data-cvd-type="none"]');
  expect(await frameFilter(page)).not.toMatch(/url|grayscale/);
});
