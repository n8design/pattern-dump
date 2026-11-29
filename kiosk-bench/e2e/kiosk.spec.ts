// The component pages as a browser shows them, built with the starter's skin: the examples' theme control, the
// navigation's fold and filters, a full-width example scaled to its column, and the data table's stacked form. Read off
// the rendered page (the unit specs compare the written markup).
import { expect, test, type Page } from "@playwright/test";

const frameBody = (page: Page, src: string) => page.frameLocator(`iframe[src="${src}"]`).locator("body");

test("the theme control changes every example, never the page, and the next page opens in the same theme", async ({ page }) => {
  await page.goto("/components/swatch/");
  const control = page.getByLabel("Theme of the examples");
  await expect(control).toBeVisible();
  await expect(control).toHaveValue("light");
  const pageBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await control.selectOption("dark");
  for (const src of ["/preview/atoms/swatch", "/preview/atoms/swatch~large"]) {
    await expect(frameBody(page, src)).toHaveAttribute("data-theme", "dark");
  }
  // The example paints with the dark theme's surface; the page keeps its own.
  const swatch = page.frameLocator(`iframe[src="/preview/atoms/swatch"]`).locator(".swatch");
  await expect.poll(() => swatch.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe("rgb(255, 255, 255)");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(pageBackground);

  await page.goto("/components/old-swatch/");
  await expect(page.getByLabel("Theme of the examples")).toHaveValue("dark");
  await expect(frameBody(page, "/preview/atoms/old-swatch")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(`iframe[src="/preview/atoms/old-swatch"]`)).toBeVisible();
});

test("a new visit starts with the default theme", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/components/swatch/");
  await expect(page.getByLabel("Theme of the examples")).toHaveValue("light");
  await page.context().close();
});

test("the examples fit their content", async ({ page }) => {
  await page.goto("/components/swatch/");
  const frame = page.locator(`iframe[src="/preview/atoms/swatch~large"]`);
  await frame.scrollIntoViewIfNeeded();
  const content = await page.frameLocator(`iframe[src="/preview/atoms/swatch~large"]`).locator("html").evaluate(el => el.scrollHeight);
  await expect.poll(async () => Math.round((await frame.boundingBox())!.height)).toBe(content);
});

test.describe("the navigation", () => {
  test("without sections, is one Components list, A to Z, with no folder name (FEAT-KIOSK decision 21)", async ({ page }) => {
    await page.goto("/components/swatch/");
    const nav = page.locator(".component-nav-groups");
    await expect(nav.locator(":scope > li > a.component-nav-group")).toHaveText(["Components"]);
    // The removed page is hidden by its filter, so read every entry's own text, not what is shown.
    const titles = await nav.locator(":scope > li > ul > li > a").evaluateAll(links => links.map(a => a.firstChild?.textContent?.trim()));
    expect(titles).toEqual(["frame", "Gone", "Old swatch", "Swatch"]);
    await expect(page.locator(".component-nav")).not.toContainText(/Atoms|Templates/);
    await expect(page.locator(".component-crumbs")).not.toContainText(/Atoms|Templates/);
  });

  test("with only the default group, has no group level: one breadcrumb step, no h2 in the overview, links to the overview", async ({ page }) => {
    await page.goto("/components/swatch/");
    await expect(page.locator(".component-crumbs li")).toHaveText(["Components"]);
    await expect(page.locator("a.component-nav-group")).toHaveAttribute("href", "/components/");
    await page.goto("/components/");
    await expect(page.locator("h1")).toHaveText("Components");
    await expect(page.locator(".component-overview h2")).toHaveCount(0);
    await expect(page.locator(".component-overview .component-list a")).toHaveText(["frame", "Gone", "Old swatch", "Swatch"]);
  });

  test("is a column on a wide page, its summary no control; folded and closed on a narrow one", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/components/swatch/");
    const fold = page.locator(".component-nav-fold");
    await expect(fold).toHaveAttribute("open", "");
    await expect(fold.locator("summary")).toHaveAttribute("tabindex", "-1");
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(fold).not.toHaveAttribute("open", "");
    await expect(fold.locator("summary")).not.toHaveAttribute("tabindex", /.*/);
  });

  test("marks deprecated and removed in words; shows deprecated and hides removed until asked, and remembers it", async ({ page }) => {
    await page.goto("/components/swatch/");
    const deprecated = page.locator(`.component-nav a[data-status="deprecated"]`);
    const removed = page.locator(`.component-nav a[data-status="removed"]`);
    await expect(deprecated).toHaveText("Old swatch deprecated");
    await expect(deprecated).toBeVisible();
    await expect(removed).toBeHidden();
    await page.getByLabel("Show deprecated").uncheck();
    await page.getByLabel("Show removed").check();
    await expect(deprecated).toBeHidden();
    await expect(removed).toBeVisible();
    await page.goto("/components/frame/");
    await expect(page.getByLabel("Show deprecated")).not.toBeChecked();
    await expect(page.locator(`.component-nav a[data-status="removed"]`)).toBeVisible();
  });
});

test("a full-width component is drawn at desktop width and scaled to its column", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/components/frame/");
  const frame = page.locator(".component-example-wide iframe").first();
  const [frameWidth, em, stageWidth] = await frame.evaluate(f => [f.offsetWidth, parseFloat(getComputedStyle(f).fontSize), f.parentElement!.clientWidth]);
  expect(frameWidth).toBe(80 * em);
  expect(stageWidth).toBeLessThan(frameWidth);
  // The drawn box is the column's width.
  await expect.poll(async () => Math.round((await frame.boundingBox())!.width)).toBe(stageWidth);
  // Once the frame has its content's height (the fitter sets it when the preview reports it), the stage is as tall as
  // the scaled frame. The page's ResizeObserver follows the frame a frame later, so both are read in one pass, and
  // the outcome is waited for, never one moment of it.
  await expect.poll(() => frame.evaluate(f => {
    const content = (f as HTMLIFrameElement).contentDocument?.documentElement.scrollHeight ?? 0;
    if (content <= 1 || Math.abs(f.offsetHeight - content) > 1) return "not fitted yet";
    const off = Math.abs(f.parentElement!.getBoundingClientRect().height - f.getBoundingClientRect().height);
    return off <= 1 ? "stage as tall as the scaled frame" : `stage off by ${off}`;
  })).toBe("stage as tall as the scaled frame");
  await expect(page.getByRole("link", { name: "Open full width" }).first()).toHaveAttribute("href", "/preview/templates/frame");
});

test("the data table stacks at a phone's width, one labelled value a line, and no page scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/components/swatch/");
  const table = page.locator(".component-data");
  expect(await table.evaluate(t => getComputedStyle(t).display)).toBe("block");
  // Each value's label shows beside it (hidden while the table is a table).
  await expect(table.locator(".component-cell-label").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await table.evaluate(t => getComputedStyle(t).display)).toBe("table");
  await expect(table.locator(".component-cell-label").first()).toBeHidden();
});

test("on a skin without dark, the page stays light when the viewer asks for dark (FEAT-KIOSK decision 22)", async ({ browser }) => {
  const paint = async (colorScheme: "light" | "dark") => {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await page.goto("/components/swatch/");
    const painted = await page.evaluate(() => {
      const body = getComputedStyle(document.body), root = getComputedStyle(document.documentElement);
      return { scheme: matchMedia("(prefers-color-scheme: dark)").matches, background: body.backgroundColor, color: body.color, colorScheme: root.colorScheme };
    });
    await context.close();
    return painted;
  };
  const light = await paint("light"), dark = await paint("dark");
  // The emulation took: the dark context does ask for dark.
  expect([light.scheme, dark.scheme]).toEqual([false, true]);
  expect({ ...dark, scheme: false }).toEqual(light);
  expect(light.colorScheme).not.toMatch(/dark/);
});
