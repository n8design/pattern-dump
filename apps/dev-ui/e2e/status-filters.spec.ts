// The Nav Rail's status filters (FEAT-KIOSK decision 13): "Show deprecated" (on by default) and "Show removed" (off by
// default) beside "Show private". A deprecated or removed entry says so in text. test-bench has no such component, so
// the tree the shell fetches is given two statuses on the way (atoms/badge deprecated, atoms/chip removed); everything
// else is the real server's. Read off the rendered rail.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent, openFilters } from "./helpers.js";

const node = (path: string) => `.sidebar-tree .tree-node[data-path="${path}"]`;
const STATUS: Record<string, string> = { "atoms/badge": "deprecated", "atoms/chip": "removed" };

async function withStatuses(page: Page): Promise<void> {
  await page.route("**/api/tree", async route => {
    const res = await route.fetch();
    const tree = await res.json() as { roots: Array<Record<string, unknown>> };
    const mark = (nodes: Array<Record<string, unknown>>): void => {
      for (const n of nodes) {
        const s = STATUS[n["path"] as string];
        if (s) n["status"] = s;
        mark((n["children"] as Array<Record<string, unknown>> | undefined) ?? []);
      }
    };
    mark(tree.roots);
    await route.fulfill({ response: res, json: tree });
  });
  // Every test starts from the defaults, whatever an earlier one stored.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("pd-e2e-status-filters-reset")) {
      localStorage.removeItem("pd-view-state");
      sessionStorage.setItem("pd-e2e-status-filters-reset", "1");
    }
  });
}

test.describe("Nav Rail · status filters", () => {
  test.beforeEach(async ({ page }) => { await withStatuses(page); });

  test("deprecated is shown and says so; removed is hidden until asked for", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openFilters(page);
    await expect(page.locator(".show-deprecated-check")).toBeChecked();
    await expect(page.locator(".show-removed-check")).not.toBeChecked();
    await expect(page.locator(node("atoms/badge"))).toBeVisible();
    await expect(page.locator(`${node("atoms/badge")} .tree-link`)).toContainText("deprecated");
    await expect(page.locator(node("atoms/chip"))).toBeHidden();

    await page.uncheck(".show-deprecated-check");
    await expect(page.locator(node("atoms/badge"))).toBeHidden();
    await page.check(".show-removed-check");
    await expect(page.locator(node("atoms/chip"))).toBeVisible();
    await expect(page.locator(`${node("atoms/chip")} .tree-link`)).toContainText("removed");
  });

  test("the choice survives a reload", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openFilters(page);
    await page.uncheck(".show-deprecated-check");
    await page.check(".show-removed-check");
    await page.reload();
    await page.waitForSelector(node("atoms/button"));
    await openFilters(page);
    await expect(page.locator(".show-deprecated-check")).not.toBeChecked();
    await expect(page.locator(node("atoms/badge"))).toBeHidden();
    await expect(page.locator(node("atoms/chip"))).toBeVisible();
  });

  test("opening a hidden removed component turns its filter on, so the rail shows where it is", async ({ page }) => {
    await gotoComponent(page, "atoms/chip");
    await expect(page.locator(".show-removed-check")).toBeChecked();
    await expect(page.locator(node("atoms/chip"))).toBeVisible();
  });

  // Stefan's 1.0 styling decisions: the four filters sit in a Filter disclosure (the Accessibility pattern), closed by
  // default, one per line, all "Show …"; in the rail review the search field moved above it (search, Filter, the tree).
  // Keyboard order is the source order.
  test("the filters are a group named Filter, one per line, after the search field", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openFilters(page);
    const group = page.getByRole("group", { name: "Filter" });
    await expect(group.getByRole("checkbox")).toHaveCount(4);
    for (const name of ["Show private", "Show deprecated", "Show removed", "Show packages"]) {
      await expect(group.getByRole("checkbox", { name })).toBeVisible();
    }
    // Each label is the checkbox's target, at least 24px tall (WCAG 2.5.8).
    for (const h of await group.locator("label").evaluateAll(ls => ls.map(l => l.getBoundingClientRect().height))) {
      expect(h).toBeGreaterThanOrEqual(24);
    }
    const tops = await group.locator("label").evaluateAll(ls => ls.map(l => l.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(4);
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);

    await page.locator(".sidebar-search input").focus();
    await page.keyboard.press("Tab");
    await expect(page.locator(".filter-picker-summary")).toBeFocused();
  });

  // The search field is drawn like the variant select, and both meet the 24px minimum target (WCAG 2.5.8).
  test("the search field and the variant select are the same height, at least 24px", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openFilters(page);
    await expect(page.locator(".variant-bar")).toBeVisible();
    const search = await page.locator(".sidebar-search input").boundingBox();
    const select = await page.locator(".variant-select").boundingBox();
    expect(search!.height).toBeGreaterThanOrEqual(24);
    expect(select!.height).toBeCloseTo(search!.height, 1);
  });

  // The closed line says the filters' state, as Theme and Accessibility say theirs: "Filter" at the defaults,
  // "Filter · <n> changed" otherwise, counting a filter a script turned on too.
  test("Filter is closed by default, and its closed line counts the filters off their defaults", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const details = page.locator("details.filter-picker");
    const summary = page.locator(".filter-picker-summary");
    await expect(details).not.toHaveAttribute("open");
    await expect(page.locator(".show-internals-check")).toBeHidden();
    await expect(summary).toHaveText("Filter");

    await openFilters(page);
    await page.check(".show-internals-check");
    await page.uncheck(".show-deprecated-check");
    await expect(summary).toHaveText("Filter · 2 changed");
    await page.check(".show-deprecated-check");
    await expect(summary).toHaveText("Filter · 1 changed");
    await page.uncheck(".show-internals-check");
    await expect(summary).toHaveText("Filter");

    // Opening a removed component turns its filter on by script: the line counts it.
    await gotoComponent(page, "atoms/chip");
    await expect(summary).toHaveText("Filter · 1 changed");
  });
});
