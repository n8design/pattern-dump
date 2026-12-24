// A source view (/source/<id>/rendered and /data) says noindex for itself: it is a fragment, never a page for a search
// result. The workbench shows its markup in the HTML and Data views, and the page that shows it stays indexable: the
// view's robots tag never reaches the workbench's own document, also when a view has no <pre> and is shown whole.

import { test, expect, type Page } from "@playwright/test";

const robotsTags = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll("meta")].filter(m => /^(robots|googlebot|bingbot)$/i.test(m.getAttribute("name") ?? "")).length);

test.describe("a source view's noindex stays in the view", () => {
  test("the HTML view shows the rendered markup, and the workbench's document has no robots tag", async ({ page }) => {
    await page.goto("/atoms/input");
    await page.waitForSelector("#preview-frame[srcdoc]");
    const answered = page.waitForResponse(r => new URL(r.url()).pathname === "/source/atoms/input/rendered");
    await page.click("button[data-tab='html']");
    // The view itself says noindex, first.
    expect((await (await answered).text()).startsWith(`<meta name="robots" content="noindex">\n`)).toBe(true);
    const htmlBody = page.locator("#dock-panel-html .source-body");
    await expect(htmlBody).toContainText("df-input");
    expect(await robotsTags(page)).toBe(0);
  });

  test("a view without a <pre>, shown whole: its robots tag is left out", async ({ page }) => {
    await page.route(url => new URL(url).pathname === "/source/atoms/input/rendered", route =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body: `<meta name="robots" content="noindex">\n<p class="plain-view">plain view</p>` }));
    await page.goto("/atoms/input");
    await page.waitForSelector("#preview-frame[srcdoc]");
    await page.click("button[data-tab='html']");
    const htmlBody = page.locator("#dock-panel-html .source-body");
    await expect(htmlBody.locator(".plain-view")).toHaveText("plain view");
    expect(await robotsTags(page)).toBe(0);
    expect(await htmlBody.innerHTML()).not.toContain("robots");
  });
});
