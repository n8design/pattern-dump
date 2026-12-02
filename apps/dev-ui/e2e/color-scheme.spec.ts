// The Nav Rail's Colours choice (Stefan, 1.0): Auto, the default, follows the system; Light and Dark are an explicit
// opt-in that pins the frame (Nav Rail, Inspector, dock, Console) whatever the system says. The previews keep their own
// scheme (--pd-preview-scheme), and the workbench's code blocks follow the frame once a choice is made.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

const radio = (value: string) => `.rail-scheme input[value="${value}"]`;
const scheme = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate(el => getComputedStyle(el).colorScheme);
/** The frame's painted ground (body), compared against the --pd-surface token resolved under each scheme. */
const railGround = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const surfaceUnder = (page: Page, s: "light" | "dark") => page.evaluate(which => {
  const probe = document.createElement("div");
  probe.style.cssText = `color-scheme:${which};background:var(--pd-surface)`;
  document.body.appendChild(probe);
  const c = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return c;
}, s);

test.describe("Colours: Auto, Light, Dark", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("pd-e2e-color-scheme-reset")) {
        localStorage.removeItem("pd-view-state");
        sessionStorage.setItem("pd-e2e-color-scheme-reset", "1");
      }
    });
  });

  test("Auto is the default and follows the system", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await gotoComponent(page, "atoms/md-specimen");
    await expect(page.getByRole("group", { name: "Colours" }).getByRole("radio", { name: "Auto" })).toBeChecked();
    await expect(page.locator("html")).not.toHaveAttribute("data-pd-scheme", /.*/);
    expect(await railGround(page)).toBe(await surfaceUnder(page, "dark"));
    await page.emulateMedia({ colorScheme: "light" });
    expect(await railGround(page)).toBe(await surfaceUnder(page, "light"));
  });

  test("Light pins the frame under a dark system, and Dark under a light one; the choice survives a reload", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await gotoComponent(page, "atoms/md-specimen");
    await page.check(radio("light"));
    await expect(page.locator("html")).toHaveAttribute("data-pd-scheme", "light");
    expect(await railGround(page)).toBe(await surfaceUnder(page, "light"));

    await page.emulateMedia({ colorScheme: "light" });
    await page.check(radio("dark"));
    expect(await railGround(page)).toBe(await surfaceUnder(page, "dark"));

    await page.reload();
    await page.waitForSelector(".sidebar-tree .tree-node");
    await expect(page.locator(radio("dark"))).toBeChecked();
    expect(await railGround(page)).toBe(await surfaceUnder(page, "dark"));

    await page.check(radio("auto"));
    await expect(page.locator("html")).not.toHaveAttribute("data-pd-scheme", /.*/);
    expect(await railGround(page)).toBe(await surfaceUnder(page, "light"));
  });

  test("the previews keep their own scheme; the Docs code blocks follow the choice", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await gotoComponent(page, "atoms/md-specimen");
    await page.click('.panel-tabs [data-tab="docs"]');
    await page.check(radio("dark"));
    expect(await scheme(page, "#preview-frame")).toBe("light");
    expect(await scheme(page, ".panel-content .shiki")).toBe("dark");
    await page.check(radio("light"));
    expect(await scheme(page, ".panel-content .shiki")).toBe("light");
  });

  test("the radios are one group in the source order, after the connection status, and arrow keys move the choice", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const group = page.getByRole("group", { name: "Colours" });
    await expect(group.getByRole("radio")).toHaveCount(3);
    for (const h of await page.locator(".rail-scheme-option").evaluateAll(ls => ls.map(l => l.getBoundingClientRect().height))) {
      expect(h).toBeGreaterThanOrEqual(24); // each label is its radio's target (WCAG 2.5.8)
    }
    const follows = await page.evaluate(() =>
      !!(document.querySelector(".rail-status")!.compareDocumentPosition(document.querySelector(".rail-scheme")!) & Node.DOCUMENT_POSITION_FOLLOWING));
    expect(follows).toBe(true);
    await page.locator(radio("auto")).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(radio("light"))).toBeChecked();
    await expect(page.locator("html")).toHaveAttribute("data-pd-scheme", "light");
  });
});
