// The Nav Rail's Colours choice (Stefan, 1.0): Auto, the default, follows the system; Light and Dark are an explicit
// opt-in that pins the frame (Nav Rail, Inspector, dock, Console) whatever the system says. The previews keep their own
// scheme (--pd-preview-scheme), and the workbench's code blocks follow the frame once a choice is made.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

const radio = (value: string) => `.rail-scheme input[value="${value}"]`;
/** The radios are visually hidden under their segments: a reader clicks the segment, the label. */
const choose = (page: Page, value: string) => page.click(`.rail-scheme-option[for="pd-scheme-${value}"]`);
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
    await expect(page.getByRole("group", { name: "Colours" }).getByRole("radio", { name: /^Auto/ })).toBeChecked();
    await expect(page.locator("html")).not.toHaveAttribute("data-pd-scheme", /.*/);
    expect(await railGround(page)).toBe(await surfaceUnder(page, "dark"));
    await page.emulateMedia({ colorScheme: "light" });
    expect(await railGround(page)).toBe(await surfaceUnder(page, "light"));
  });

  test("Light pins the frame under a dark system, and Dark under a light one; the choice survives a reload", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await gotoComponent(page, "atoms/md-specimen");
    await choose(page, "light");
    await expect(page.locator("html")).toHaveAttribute("data-pd-scheme", "light");
    expect(await railGround(page)).toBe(await surfaceUnder(page, "light"));

    await page.emulateMedia({ colorScheme: "light" });
    await choose(page, "dark");
    expect(await railGround(page)).toBe(await surfaceUnder(page, "dark"));

    await page.reload();
    await page.waitForSelector(".sidebar-tree .tree-node");
    await expect(page.locator(radio("dark"))).toBeChecked();
    expect(await railGround(page)).toBe(await surfaceUnder(page, "dark"));

    await choose(page, "auto");
    await expect(page.locator("html")).not.toHaveAttribute("data-pd-scheme", /.*/);
    expect(await railGround(page)).toBe(await surfaceUnder(page, "light"));
  });

  test("the previews keep their own scheme; the Docs code blocks follow the choice", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await gotoComponent(page, "atoms/md-specimen");
    await page.click('.panel-tabs [data-tab="docs"]');
    await choose(page, "dark");
    expect(await scheme(page, "#preview-frame")).toBe("light");
    expect(await scheme(page, ".panel-content .shiki")).toBe("dark");
    await choose(page, "light");
    expect(await scheme(page, ".panel-content .shiki")).toBe("light");
  });

  test("the radios are one group in the Interface group, before Connected, and arrow keys move the choice", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const group = page.getByRole("group", { name: "Colours" });
    await expect(group.getByRole("radio")).toHaveCount(3);
    for (const h of await page.locator(".rail-scheme-option").evaluateAll(ls => ls.map(l => l.getBoundingClientRect().height))) {
      expect(h).toBeGreaterThanOrEqual(24); // each label is its radio's target (WCAG 2.5.8)
    }
    // The rail review's order: the Interface group (the panel toggles, Colours), then Connected.
    const placed = await page.evaluate(() => ({
      inInterface: !!document.querySelector(".rail-group-interface .rail-scheme"),
      beforeStatus: !!(document.querySelector(".rail-scheme")!.compareDocumentPosition(document.querySelector(".rail-status")!) & Node.DOCUMENT_POSITION_FOLLOWING),
    }));
    expect(placed).toEqual({ inInterface: true, beforeStatus: true });
    await page.locator(radio("auto")).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(radio("light"))).toBeChecked();
    await expect(page.locator("html")).toHaveAttribute("data-pd-scheme", "light");
  });

  // Auto names the scheme it follows, and keeps up with the system while the page is open (Stefan, 1.0).
  test("Auto reads Auto (dark) or Auto (light), following the system live", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await gotoComponent(page, "atoms/button");
    const auto = page.locator('.rail-scheme-option[for="pd-scheme-auto"]');
    await expect(auto).toHaveText("Auto (dark)");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(auto).toHaveText("Auto (light)");
  });

  // A segmented control: one joined group, the shared selected mark on the chosen segment, one Tab stop.
  test("the segments are joined, the chosen one carries the selected mark, and the group is one Tab stop", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await choose(page, "dark");
    const box = (v: string) => page.locator(`.rail-scheme-option[for="pd-scheme-${v}"]`).boundingBox();
    const [a, l, d] = [await box("auto"), await box("light"), await box("dark")];
    expect(Math.abs(a!.x + a!.width - l!.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(l!.x + l!.width - d!.x)).toBeLessThanOrEqual(0.5);
    expect(a!.y).toBeCloseTo(d!.y, 0);
    const mark = (v: string) => page.locator(`.rail-scheme-option[for="pd-scheme-${v}"]`).evaluate(el => {
      const cs = getComputedStyle(el);
      return { shadow: cs.boxShadow, edge: cs.borderTopColor, color: cs.color };
    });
    expect((await mark("dark")).shadow).not.toBe("none");
    expect((await mark("dark")).edge).toBe((await mark("dark")).color); // the edge in the current colour
    expect((await mark("light")).shadow).toBe("none");

    await page.locator(radio("dark")).focus();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).not.toBe("pd-color-scheme");
  });
});

// A Docs image with a dark variant (markdown.ts: a <picture> with a (prefers-color-scheme: dark) source) follows the
// Colours choice, not the system's setting (#225). The detail's doc is given such a picture here: test-bench's docs have
// no dark image of their own.
test.describe("Colours: a Docs image's dark variant", () => {
  // No space in either: srcset reads a space as the end of a URL.
  const LIGHT = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='4'%20height='4'/%3E%3C!--light--%3E";
  const DARK = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='4'%20height='4'/%3E%3C!--dark--%3E";

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("pd-e2e-color-scheme-reset")) {
        localStorage.removeItem("pd-view-state");
        sessionStorage.setItem("pd-e2e-color-scheme-reset", "1");
      }
    });
    await page.route(url => new URL(url).pathname === "/api/component/atoms/md-specimen", async route => {
      const res = await route.fetch();
      const detail = await res.json() as { doc?: string };
      detail.doc = `<picture class="dark-test"><source media="(prefers-color-scheme: dark)" srcset="${DARK}"><img src="${LIGHT}" alt="Figure"></picture>`
        + (detail.doc ?? "");
      await route.fulfill({ response: res, json: detail });
    });
  });

  const shown = (page: Page) => page.locator(".dark-test img").evaluate(img => (img as HTMLImageElement).currentSrc);

  test("Light on a dark system shows the light image, Dark the dark one, Auto the system's", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await gotoComponent(page, "atoms/md-specimen");
    await page.click('.panel-tabs [data-tab="docs"]');
    await expect.poll(() => shown(page)).toBe(DARK);
    await choose(page, "light");
    await expect.poll(() => shown(page)).toBe(LIGHT);
    await choose(page, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => shown(page)).toBe(DARK);
    await choose(page, "auto");
    await expect.poll(() => shown(page)).toBe(LIGHT);
  });

  test("a Docs view rendered after the choice starts in it", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await gotoComponent(page, "atoms/button");
    await choose(page, "light");
    await page.locator('.sidebar-tree a[href="/atoms/md-specimen"]').click();
    await page.click('.panel-tabs [data-tab="docs"]');
    await expect.poll(() => shown(page)).toBe(LIGHT);
  });
});

