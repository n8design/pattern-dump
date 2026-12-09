// With scripting off a page is still readable, and every live example still leads into the workbench.
import { expect, test } from "./fixtures.js";
import { BUILD_WORKBENCH_URL, isDev, WORKBENCH } from "./helpers.js";

test.use({ javaScriptEnabled: false });

test.describe("storefront pages with JavaScript off", () => {
  test("the home page reads, and its example is a frame with a working link beside it", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("Storefront bench");
    await expect(page.locator(".page-body")).toContainText("Every markdown file in pages/ is a page");
    const frame = page.locator("figure.doc-example iframe");
    await expect(frame).toHaveAttribute("src", "/preview/components/callout/");
    // The frame has the height its component declares (x-pd-example-height, as its height attribute): it is not
    // fitted without script, and still shows the component, at the height it would start at with script.
    expect(Math.round(await frame.evaluate((f: HTMLIFrameElement) => f.clientHeight))).toBe(112);
    const base = isDev(info) ? `${WORKBENCH}/` : BUILD_WORKBENCH_URL;
    await expect(page.locator("figure.doc-example figcaption a")).toHaveAttribute("href", `${base}components/callout/`);
  });

  test("a live example lists its component's variants, each a link that opens that variant's preview", async ({ page }) => {
    await page.goto("/");
    const variants = page.locator("figure.doc-example .doc-example-variants a");
    expect(await variants.evaluateAll(as => as.map(a => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])))
      .toEqual([["default", "/preview/components/callout/", "true"], ["warning", "/preview/components/callout~warning/", null]]);
    await variants.filter({ hasText: "warning" }).click();
    await expect(page).toHaveURL(/\/preview\/components\/callout~warning(\/|\.html)?$/);
    await expect(page.locator("body")).toContainText("Careful");
  });

  test("an article reads, nav and all", async ({ page }) => {
    await page.goto("/guides/setup/");
    await expect(page.locator(".article-lede")).toHaveText("Three folders make a site — the pages, the layouts that dress them, and the components they show.");
    await expect(page.locator('.site-nav a[aria-current="page"]')).toHaveText(["Setup"]);
  });
});
