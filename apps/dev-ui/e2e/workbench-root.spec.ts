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

test.describe("a late response", () => {
  test("the root's overview answering after a folder was chosen never replaces the folder (#189)", async ({ page }) => {
    // The root's overview is held until the atoms overview has shown, as when the heavier request answers last.
    let release!: () => void;
    const held = new Promise<void>(r => { release = r; });
    let asked!: () => void;
    const rootAsked = new Promise<void>(r => { asked = r; });
    await page.route(url => new URL(url).pathname === "/api/overview/", async route => {
      asked();
      await held;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await rootAsked;
    await page.locator('.sidebar-tree a[href="/atoms"]').click();
    await expect(page).toHaveURL(/\/atoms$/);
    await showsAtomsOverview(page);

    release();
    // Past the response: the page has its body (the resource entry ends then), and the tasks after it have run.
    await page.waitForFunction(() => performance.getEntriesByType("resource")
      .some(e => new URL(e.name).pathname === "/api/overview/" && (e as PerformanceResourceTiming).responseEnd > 0));
    await page.evaluate(() => new Promise(r => setTimeout(() => setTimeout(() => requestAnimationFrame(r)))));
    await expect(page).toHaveURL(/\/atoms$/);
    await showsAtomsOverview(page);
    await expect(page.locator("#category-overview .overview-doc")).not.toContainText("The fixtures the workbench end-to-end tests run against.");
  });
});

test.describe("a late variant preview", () => {
  test("a variant preview answering after another variant was picked never replaces it (#264 review)", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>(r => { release = r; });
    let asked!: () => void;
    const previewAsked = new Promise<void>(r => { asked = r; });
    await page.route(url => /\/preview\/atoms\/button\b/.test(new URL(url).pathname) && new URL(url).search.includes("secondary"), async route => {
      asked();
      await held;
      await route.continue();
    });
    await page.goto("/atoms/button#secondary", { waitUntil: "domcontentloaded" });
    await previewAsked;
    // The default, picked while the secondary preview is on its way: the newer choice.
    await page.locator(".variant-select").selectOption("");
    const frameButton = page.frameLocator("#preview-frame").locator("button");
    await expect(frameButton).toHaveText("Action");
    release();
    await page.waitForFunction(() => performance.getEntriesByType("resource")
      .some(e => e.name.includes("/preview/atoms/button") && e.name.includes("secondary") && (e as PerformanceResourceTiming).responseEnd > 0));
    await page.evaluate(() => new Promise(r => setTimeout(() => setTimeout(() => requestAnimationFrame(r)))));
    await expect(frameButton).toHaveText("Action");
    await expect(page.locator(".variant-select")).toHaveValue("");
  });

  test("a hashchange after a popstate to another path doesn't cancel that navigation (#264 review)", async ({ page }) => {
    // The HTML spec lets a traversal that changes the path and the fragment fire popstate, then hashchange; Chromium
    // fires no hashchange then, so the order is made here with the page's own handlers: popstate routes to chip,
    // and while chip's detail is on its way a hashchange asks for a variant of the component still shown.
    await page.goto("/atoms/button");
    await expect(page.locator(".preview-caption")).toHaveText("atoms/button");
    let release!: () => void;
    const held = new Promise<void>(r => { release = r; });
    let asked!: () => void;
    const chipAsked = new Promise<void>(r => { asked = r; });
    await page.route(url => new URL(url).pathname === "/api/component/atoms/chip", async route => {
      asked();
      await held;
      await route.continue();
    });
    await page.evaluate(() => {
      history.pushState({}, "", "/atoms/chip#secondary");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await chipAsked;
    await page.evaluate(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL: location.origin + "/atoms/button", newURL: location.href }));
    });
    release();
    await expect(page.locator(".preview-caption")).toHaveText("atoms/chip");
    await expect(page).toHaveURL(/\/atoms\/chip/);
  });

  test("a variant preview answering after a folder was chosen leaves the folder's dock and tree alone (#264 review)", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>(r => { release = r; });
    let asked!: () => void;
    const previewAsked = new Promise<void>(r => { asked = r; });
    // The variant's preview is its own request (a default document comes with the detail).
    await page.route(url => /\/preview\/atoms\/button\b/.test(new URL(url).pathname) && new URL(url).search.includes("secondary"), async route => {
      asked();
      await held;
      await route.continue();
    });
    await page.goto("/atoms/button#secondary", { waitUntil: "domcontentloaded" });
    await previewAsked;
    await page.locator('.sidebar-tree a[href="/atoms"]').click();
    await showsAtomsOverview(page);

    release();
    // The page has its body (the resource entry ends when the body has arrived), and the tasks after it have run.
    await page.waitForFunction(() => performance.getEntriesByType("resource")
      .some(e => e.name.includes("/preview/atoms/button") && e.name.includes("secondary") && (e as PerformanceResourceTiming).responseEnd > 0));
    await page.evaluate(() => new Promise(r => setTimeout(() => setTimeout(() => requestAnimationFrame(r)))));
    await expect(page.locator(".dock")).toHaveAttribute("data-mode", "overview");
    await expect(page.locator('.sidebar-tree a[href="/atoms"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator('.sidebar-tree a[href="/atoms/button"]')).not.toHaveAttribute("aria-current", "page");
  });

  // A variant picked while the preview of the component being opened is on its way: the preview is the picked one's,
  // and the rest of the view is still this component's (#264 review, second round). From another component, and
  // from a folder, whose dock, Inspector and tree highlight must all move to the component. Red on e61ca02, which
  // skipped the rest of the view after such a pick; main before the view claims never skipped it.
  for (const from of ["/atoms/badge", "/atoms"]) {
    test(`a variant picked while the preview loads, coming from ${from}: the component's whole view, the picked variant's preview`, async ({ page }) => {
      await page.goto(from);
      if (from === "/atoms") await showsAtomsOverview(page);
      else await expect(page.locator(".preview-caption")).toHaveText("atoms/badge");
      let release!: () => void;
      const held = new Promise<void>(r => { release = r; });
      let asked!: () => void;
      const previewAsked = new Promise<void>(r => { asked = r; });
      await page.route(url => /\/preview\/atoms\/button\b/.test(new URL(url).pathname) && new URL(url).search.includes("secondary"), async route => {
        asked();
        await held;
        await route.continue();
      });
      // Opened by the shell's own routing, as Back or a link to a variant does.
      await page.evaluate(() => {
        history.pushState({}, "", "/atoms/button#secondary");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await previewAsked;
      await page.locator(".variant-select").selectOption("");
      release();
      await page.waitForFunction(() => performance.getEntriesByType("resource")
        .some(e => e.name.includes("/preview/atoms/button") && e.name.includes("secondary") && (e as PerformanceResourceTiming).responseEnd > 0));
      await page.evaluate(() => new Promise(r => setTimeout(() => setTimeout(() => requestAnimationFrame(r)))));

      await expect(page.locator(".dock")).not.toHaveAttribute("data-mode", "overview");
      await expect(page.locator("#dock-panel-hbs .source-body")).toContainText("df-button");
      await expect(page.locator(".panel")).toContainText("A clickable element that triggers an action.");
      await expect(page.locator('.sidebar-tree a[href="/atoms/button"]')).toHaveAttribute("aria-current", "page");
      await expect(page.locator(`.sidebar-tree a[href="${from}"]`)).not.toHaveAttribute("aria-current", "page");
      // The data is the default's, the variant shown, not the one the detail was asked with. Button has data, so its
      // facet shows, whether or not the view it came from had any.
      await expect(page.locator("#dock-facet-data")).toBeVisible();
      await page.locator("#dock-facet-data").click();
      await expect(page.locator("#dock-panel-data .source-body")).toContainText("Action");
      await expect(page.locator("#dock-panel-data .source-body")).not.toContainText("Cancel");
    });
  }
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
