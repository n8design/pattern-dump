// The skin's layouts and partials, from its pattern package, are ordinary patterns: the demo's workbench, on pd.localhost, lists
// them in its Nav Rail and documents them in its Inspector.
import { expect, test } from "@playwright/test";
import { WORKBENCH } from "./helpers.js";

const SKIN: Array<[id: string, docs: string]> = [
  ["layouts/page", "Every page without a layout: uses this one."],
  ["layouts/article", "lede string optional"],
  ["layouts/home", "For the site's own index.md"],
  ["partials/rows", "On a folder's own page, one row for each page in the folder"],
  ["partials/document", "Used as a block partial"],
  ["partials/header", "At the top of every page"],
  ["partials/nav", "Built from the pages folder"],
  ["partials/footer", "At the bottom of every page"],
  ["partials/marquee", "Built from the page itself"],
];

test.describe("the skin in the workbench", () => {
  test("lists every layout and partial, and the embedded component", async ({ page }) => {
    await page.goto(`${WORKBENCH}/layouts/page`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    const hrefs = await page.locator(".sidebar-tree a.tree-link").evaluateAll(as => as.map(a => a.getAttribute("href")));
    expect(hrefs.sort()).toEqual(["/components/callout", "/layouts/article", "/layouts/home", "/layouts/page", "/partials/document", "/partials/footer", "/partials/header", "/partials/marquee", "/partials/nav", "/partials/rows"]);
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
});
