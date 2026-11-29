// The Nav Rail's status filters (FEAT-KIOSK decision 13): "Show deprecated" (on by default) and "Show removed" (off by
// default) beside "Show private". A deprecated or removed entry says so in text. test-bench has no such component, so
// the tree the shell fetches is given two statuses on the way (atoms/badge deprecated, atoms/chip removed); everything
// else is the real server's. Read off the rendered rail.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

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

test.describe("Nav Rail — status filters", () => {
  test.beforeEach(async ({ page }) => { await withStatuses(page); });

  test("deprecated is shown and says so; removed is hidden until asked for", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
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
    await page.uncheck(".show-deprecated-check");
    await page.check(".show-removed-check");
    await page.reload();
    await page.waitForSelector(node("atoms/button"));
    await expect(page.locator(".show-deprecated-check")).not.toBeChecked();
    await expect(page.locator(node("atoms/badge"))).toBeHidden();
    await expect(page.locator(node("atoms/chip"))).toBeVisible();
  });

  test("opening a hidden removed component turns its filter on, so the rail shows where it is", async ({ page }) => {
    await gotoComponent(page, "atoms/chip");
    await expect(page.locator(".show-removed-check")).toBeChecked();
    await expect(page.locator(node("atoms/chip"))).toBeVisible();
  });
});
