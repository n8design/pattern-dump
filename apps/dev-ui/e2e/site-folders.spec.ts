import { test, expect } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

// test-bench has no `site` block and one site folder, `layouts/`: a style guide whose site is a separate project
// (#383). The rail still groups that folder under Site. storefront-bench's workbench.spec.ts covers a project with
// a site.

test("a project without a site block groups its site folder under Site, closed", async ({ page }) => {
  await gotoComponent(page, "atoms/button");
  expect((await (await page.request.get("/api/config")).json()).site).toBe(false);

  const site = page.locator(`.sidebar-tree > .tree-node[data-path="pd:site"]`);
  const top = await page.locator(".sidebar-tree > .tree-node").evaluateAll(lis => lis.map(li => (li as HTMLElement).dataset.path));
  expect(top).not.toContain("layouts");
  expect(top.at(-1)).toBe("pd:site");
  await expect(site.locator(":scope > .tree-folder-row .tree-folder-label")).toHaveText("Site");
  await expect(site.locator(":scope > .tree-folder-row > details")).not.toHaveAttribute("open");
  const inside = await site.locator(":scope > ul > .tree-node").evaluateAll(lis => lis.map(li => (li as HTMLElement).dataset.path));
  expect(inside).toEqual(["layouts"]);
});

test("a component in the Site folder opens it when selected", async ({ page }) => {
  await gotoComponent(page, "layouts/article-shell");
  const site = page.locator(`.sidebar-tree > .tree-node[data-path="pd:site"]`);
  await expect(site.locator(":scope > .tree-folder-row > details")).toHaveAttribute("open");
  await expect(site.locator(`[data-path="layouts/article-shell"]`)).toBeVisible();
});
