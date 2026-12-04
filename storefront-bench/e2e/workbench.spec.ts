// The skin's layouts and partials are ordinary patterns: the bench's workbench, on pd.localhost, lists
// them in its Nav Rail and documents them in its Inspector.
import { expect, test } from "./fixtures.js";
import { WORKBENCH } from "./helpers.js";

const SKIN: Array<[id: string, docs: string]> = [
  ["layouts/page", "Every page without a layout: uses this one."],
  ["layouts/article", "lede string optional"],
  ["layouts/doc", "page.headings"],
  ["layouts/home", "For the site's own index.md"],
  ["partials/document", "Used as a block partial"],
  ["partials/header", "At the top of every page"],
  ["partials/nav", "Built from the pages folder"],
  ["partials/footer", "At the bottom of every page"],
];

test.describe("the skin in the workbench", () => {
  test("lists every layout and partial, the embedded component, and the placed slider and slide", async ({ page }) => {
    await page.goto(`${WORKBENCH}/layouts/page`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    const hrefs = await page.locator(".sidebar-tree a.tree-link").evaluateAll(as => as.map(a => a.getAttribute("href")));
    expect(hrefs.sort()).toEqual(["/components/callout", "/components/card", "/components/compact-card", "/components/icon-label", "/components/slide", "/components/slider", "/components/toc", "/layouts/article", "/layouts/categories", "/layouts/category", "/layouts/doc", "/layouts/home", "/layouts/listing", "/layouts/page", "/layouts/tag", "/layouts/tags", "/partials/document", "/partials/footer", "/partials/head", "/partials/header", "/partials/nav", "/views/compact"]);
  });

  test("documents partials/head, whose preview shows nothing: its markup all belongs in a head", async ({ page }) => {
    await page.goto(`${WORKBENCH}/partials/head`);
    await page.waitForFunction(() => !!(document.getElementById("preview-frame") as HTMLIFrameElement | null)
      ?.contentDocument?.querySelector("body[data-component-id='partials/head']"));
    await expect(page.locator(".panel")).toContainText("What the skin adds to every page's");
    const body = page.frameLocator("#preview-frame").locator("body");
    expect((await body.innerText()).trim()).toBe("");
    await expect(body.locator(`link[rel="icon"]`)).toHaveCount(1);
  });

  for (const [id, docs] of SKIN) {
    test(`documents ${id} and previews it`, async ({ page }) => {
      await page.goto(`${WORKBENCH}/${id}`);
      await page.waitForFunction((cid: string) => !!(document.getElementById("preview-frame") as HTMLIFrameElement | null)
        ?.contentDocument?.querySelector(`body[data-component-id='${cid}']`), id);
      await expect(page.locator(".panel")).toContainText(docs);
      expect((await page.frameLocator("#preview-frame").locator("body").innerText()).trim()).not.toBe("");
    });
  }

  // Which pages a layout renders, and how each got it, so nobody has to guess (childLayout on a folder's index.md).
  test("lists a layout's pages in its Relationships, each with where its layout came from", async ({ page }) => {
    await page.goto(`${WORKBENCH}/layouts/article`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    await page.click("button[data-tab='relationships']");
    const pages = page.locator(".rel-panel .rel-group-heading", { hasText: /^Pages$/ });
    await expect(pages).toBeVisible();
    await expect(pages.locator("xpath=following-sibling::ul[1]").locator(".rel-item")).toHaveText([
      "pages/articles/harbour.md (childLayout of pages/articles/index.md)",
    ]);
    await page.goto(`${WORKBENCH}/layouts/doc`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    await page.click("button[data-tab='relationships']");
    await expect(page.locator(".rel-panel .rel-group-heading", { hasText: /^Pages$/ }).locator("xpath=following-sibling::ul[1]").locator(".rel-item"))
      .toHaveText(["pages/about.md (its own layout)", "pages/articles/plain.md (its own layout)", "pages/guides/setup.md (its own layout)"]);
  });

  // A generated tag or category page has no file: listed by route, with what generated it.
  test("lists the generated tag pages and their index under their layouts", async ({ page }) => {
    const itemsOf = async (id: string) => {
      await page.goto(`${WORKBENCH}/${id}`);
      await page.waitForSelector("#preview-frame[srcdoc]");
      await page.click("button[data-tab='relationships']");
      return page.locator(".rel-panel .rel-group-heading", { hasText: /^Pages$/ }).locator("xpath=following-sibling::ul[1]").locator(".rel-item");
    };
    await expect(await itemsOf("layouts/tag")).toHaveText([
      `/tags/design/ (the page of the tag "design", from site.tagPages)`,
      `/tags/images/ (the page of the tag "images", from site.tagPages)`,
      `/tags/layout/ (the page of the tag "layout", from site.tagPages)`,
    ]);
    await expect(await itemsOf("layouts/categories")).toHaveText(["/categories/ (the index of the categories, from site.categoryPages)"]);
  });

  test("shows no Pages group on a component that is not a layout", async ({ page }) => {
    await page.goto(`${WORKBENCH}/components/card`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    await page.click("button[data-tab='relationships']");
    await expect(page.locator(".rel-panel .rel-group-heading", { hasText: /^Used by$/ })).toBeVisible();
    await expect(page.locator(".rel-panel .rel-group-heading", { hasText: /^Pages$/ })).toHaveCount(0);
  });
});

test.describe("the Site folder in the Nav Rail", () => {
  const site = (page: import("@playwright/test").Page) => page.locator(".sidebar-tree > .tree-site");

  test("comes after the project's own folders, closed, and holds the site's layouts, partials and views", async ({ page }) => {
    await page.goto(`${WORKBENCH}/components/callout`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    const top = await page.locator(".sidebar-tree > .tree-node").evaluateAll(lis => lis.map(li => (li as HTMLElement).dataset.path));
    expect(top).toEqual(["components", "pd:site"]);
    await expect(site(page).locator(":scope > .tree-folder-row .tree-folder-label")).toHaveText("Site");
    await expect(site(page).locator(":scope > .tree-folder-row > details")).not.toHaveAttribute("open");
    // Closed: neither its line nor its folders show.
    await expect(site(page).locator(".tree-site-description")).toBeHidden();
    await expect(site(page).locator(":scope > ul")).toBeHidden();
    const inside = await site(page).locator(":scope > ul > .tree-node").evaluateAll(lis => lis.map(li => (li as HTMLElement).dataset.path));
    expect(inside).toEqual(["layouts", "partials", "views"]);
  });

  test("opens with the keyboard, and shows its line", async ({ page }) => {
    await page.goto(`${WORKBENCH}/components/callout`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    await site(page).locator(":scope > .tree-folder-row summary").focus();
    await page.keyboard.press("Enter");
    await expect(site(page).locator(".tree-site-description")).toHaveText("Layouts, partials and views: what the site's pages are built from.");
    await expect(site(page).locator(".tree-site-description")).toBeVisible();
    await expect(site(page).locator(":scope > ul")).toBeVisible();
  });

  test("a partial in it gets no inset: it is part of a whole page", async ({ page }) => {
    await page.goto(`${WORKBENCH}/partials/header`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    await expect(page.locator(".stage-view")).toHaveAttribute("data-partial", "");
    await expect(page.locator("#preview-frame")).toHaveCSS("padding-top", "0px");
  });

  test("is open when the item on screen is inside it", async ({ page }) => {
    await page.goto(`${WORKBENCH}/layouts/article`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    await expect(site(page).locator(":scope > .tree-folder-row > details")).toHaveAttribute("open", "");
    await expect(site(page).locator(`a.tree-link[href="/layouts/article"]`)).toBeVisible();
  });
});

