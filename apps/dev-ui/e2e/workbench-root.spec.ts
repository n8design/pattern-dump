// The workbench root and folder routes, in pd dev (the static build has the same tests in static/static-build.spec.ts).
//   - A folder overview loaded with a trailing slash ("/atoms/", how a static host serves a folder) is the folder's
//     overview, as "/atoms" is; a component route with one opens the component.
//   - test-bench sets no shell.start, so the root shows the whole style guide: patterns/index.md as its introduction,
//     then the top folders in tree order, each with its index.md text and a link to its overview. (With
//     shell.start the root opens the start item: package-bench/e2e/workbench-start.spec.ts.)

import { test, expect, type Page } from "@playwright/test";

async function showsAtomsOverview(page: Page): Promise<void> {
  await expect(page.locator("#category-overview .gallery-item iframe").first()).toBeVisible();
  await expect(page.locator("#category-overview .overview-doc")).toContainText("Foundational building blocks");
  await expect(page.locator(".stage-message")).toHaveCount(0);
}

test.describe("folder routes", () => {
  test("a folder overview opens without a trailing slash", async ({ page }) => {
    await page.goto("/atoms");
    await showsAtomsOverview(page);
  });

  test("a folder overview opens with a trailing slash", async ({ page }) => {
    await page.goto("/atoms/");
    await showsAtomsOverview(page);
    await expect(page).toHaveTitle("Atoms · Test bench");
  });

  test("a component opens with a trailing slash", async ({ page }) => {
    await page.goto("/atoms/button/");
    await expect(page.locator(".preview-caption")).toHaveText("atoms/button");
    await expect(page.locator(".stage-message")).toHaveCount(0);
  });
});

test.describe("the root without shell.start", () => {
  test("shows the introduction, then the top folders with their text and a link to their overview", async ({ page }) => {
    await page.goto("/");
    const overview = page.locator("#category-overview");
    await expect(overview).toBeVisible();
    await expect(overview.locator(":scope > .overview-doc")).toContainText("The fixtures the workbench end-to-end tests run against.");
    const folders = overview.locator(".gallery > .gallery-item");
    // In tree order: the top folders the Nav Rail shows (test-bench has no private top folder).
    const tree = await (await page.request.get("/api/tree")).json() as { roots: Array<{ kind: string; title: string }> };
    const titles = tree.roots.filter(n => n.kind === "group").map(n => n.title);
    expect(titles.length).toBeGreaterThan(1);
    await expect(folders.locator(".gallery-label")).toHaveText(titles);
    const atoms = folders.filter({ has: page.locator('a[href="/atoms"]') });
    await expect(atoms.locator(".overview-doc")).toContainText("Foundational building blocks");
    await expect(page.locator("#single-preview")).toBeHidden();

    // The link opens the folder's overview.
    await atoms.locator("a.gallery-label-link").click();
    await expect(page).toHaveURL(/\/atoms$/);
    await showsAtomsOverview(page);
  });
});
