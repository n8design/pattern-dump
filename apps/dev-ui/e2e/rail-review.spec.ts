// Stefan's rail review for 1.0 (visual, final):
//   1. Source order is the visual order: the title; Preview (Theme, Accessibility, the viewport sizes); Navigation
//      (search, Filter, the tree; the rail's one <nav>); at the foot the group "Interface" (the panel toggles, Colours),
//      then Connected. Only "Interface" has a visible heading; Preview and Navigation are named by aria-label.
//   2. No red for selection or status: red is for errors only (Disco while on aside). Read off the painted styles.
//   3. The colour-vision severity as a percentage beside the slider and in the Accessibility summary; the URL keeps 0-1.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

/** --pd-accent (the red) as the browser resolves it, in the rail's scheme. */
const accent = (page: Page) => page.locator(".sidebar").evaluate(el => {
  const probe = document.createElement("span");
  probe.style.color = "var(--pd-accent)";
  el.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
});

test.describe("Nav Rail — the 1.0 review", () => {
  test("the groups in source order; only Interface has a visible heading; one <nav>", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const order = await page.locator(".sidebar").evaluate(rail => {
      const keys: Array<[string, string]> = [
        ["title", ".rail-brand"], ["preview", ".rail-group-preview"], ["theme", ".theme-picker"],
        ["accessibility", ".a11y-picker"], ["viewport", ".rail-vp-cluster"], ["navigation", ".rail-group-navigation"],
        ["search", ".sidebar-search"], ["filter", ".filter-picker"], ["tree", ".sidebar-tree"],
        ["interface", ".rail-group-interface"], ["toggles", ".rail-toggle-cluster"], ["colours", ".rail-scheme"],
        ["connected", ".rail-status"],
      ];
      const els = keys.map(([k, sel]) => [k, rail.querySelector(sel)!] as const);
      return els.slice().sort((a, b) => (a[1].compareDocumentPosition(b[1]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)).map(e => e[0]);
    });
    expect(order).toEqual(["title", "preview", "theme", "accessibility", "viewport", "navigation", "search", "filter",
      "tree", "interface", "toggles", "colours", "connected"]);

    await expect(page.getByRole("region", { name: "Preview" })).toBeAttached();
    await expect(page.getByRole("navigation")).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Navigation" }).locator(".sidebar-tree")).toBeAttached();
    await expect(page.getByRole("region", { name: "Interface" })).toBeAttached();
    await expect(page.locator(".sidebar .rail-group-label")).toHaveText(["Interface"]);
    await expect(page.locator("details.filter-picker")).not.toHaveAttribute("open");

    // The visual order follows: each group starts below the one before.
    const tops = await Promise.all([".rail-group-preview", ".rail-group-navigation", ".rail-group-interface", ".rail-status"]
      .map(sel => page.locator(sel).evaluate(el => el.getBoundingClientRect().top)));
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  });

  test("no red for selection or status: tree, folder head, panel toggles, Connected, the severity fill", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const red = await accent(page);
    const painted = await page.evaluate(() => {
      const cs = (sel: string, pseudo?: string) => getComputedStyle(document.querySelector(sel)!, pseudo ?? null);
      return {
        current: cs('.sidebar-tree [aria-current="page"]').color,
        currentPill: cs('.sidebar-tree [aria-current="page"]', "::before").backgroundColor,
        folderHead: cs('.tree-node[data-path="atoms"] > .tree-folder-row .tree-folder').color,
        dot: cs(".rail-status", "::before").backgroundColor,
        toggle: cs('.panel-toggle-btn').color,
      };
    });
    for (const [what, colour] of Object.entries(painted)) expect(colour, what).not.toBe(red);
    // Neutral while connected.
    await expect(page.locator(".rail-status")).toHaveAttribute("data-state", "connected");

    // The severity fill paints the ink, not red, once a simulation is on.
    await page.click(".a11y-picker-summary");
    await page.click('.cvd-type-btn[data-cvd-type="achromatopsia"]');
    const fill = await page.locator(".cvd-severity-slider").evaluate(el => getComputedStyle(el, "::-webkit-slider-runnable-track").backgroundImage);
    expect(fill).not.toContain(red);
  });

  test("severity as a percentage beside the slider, to screen readers and in the summary; the URL keeps 0 to 1", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await page.click(".a11y-picker-summary");
    await page.click('.cvd-type-btn[data-cvd-type="achromatopsia"]');
    await page.locator(".cvd-severity-slider").fill("0.47");
    await expect(page.locator(".cvd-severity-value")).toHaveText("47%");
    await expect(page.locator(".cvd-severity-slider")).toHaveAttribute("aria-valuetext", "47%");
    await expect(page.locator(".a11y-signal")).toHaveText("Achrom. · 47%");
    expect(new URL(page.url()).searchParams.get("cvd")).toBe("achromatopsia:0.47");
  });
});
