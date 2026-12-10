// The component pages as a browser shows them, in htwoo.io's shape: the design system is the bench's project, the skin
// the starter's as a pattern package of its own (pd-kiosk-skin). The examples' theme control, what each side's base
// layer reaches, the navigation's fold and filters, a full-width example scaled to its column, and the data table's
// stacked form. Read off the rendered page (the unit specs compare the written markup).
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const frameBody = (page: Page, src: string) => page.frameLocator(`iframe[src="${src}"]`).locator("body");
/** The theme a stylesheet-switched preview has linked. */
const frameTheme = (page: Page, src: string) => page.frameLocator(`iframe[src="${src}"]`).locator("link[data-pd-theme]");
/** The stylesheets the page has loaded, by path (run in the page). */
const loaded = (): string[] => [...document.styleSheets].map(sh => sh.href ? new URL(sh.href).pathname : "").filter(Boolean);

test("the theme control changes every example, never the page, and the next page opens in the same theme", async ({ page }) => {
  await page.goto("/components/swatch/");
  const control = page.getByRole("group", { name: "Theme of the examples" });
  await expect(control).toBeVisible();
  await expect(control.getByRole("radio", { name: "light" })).toBeChecked();
  const pageBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await control.getByRole("radio", { name: "dark" }).check();
  for (const src of ["/preview/atoms/swatch/", "/preview/atoms/swatch~large/"]) {
    await expect(frameTheme(page, src)).toHaveAttribute("data-pd-theme", "dark");
  }
  // The example paints with the dark theme's surface, which pd build wrote; the page keeps its own.
  const swatch = page.frameLocator(`iframe[src="/preview/atoms/swatch/"]`).locator(".swatch");
  await expect.poll(() => swatch.evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(22, 24, 29)");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(pageBackground);

  await page.goto("/components/old-swatch/");
  await expect(page.getByRole("radio", { name: "dark" })).toBeChecked();
  await expect(frameTheme(page, "/preview/atoms/old-swatch/")).toHaveAttribute("data-pd-theme", "dark");
  await expect(page.locator(`iframe[src="/preview/atoms/old-swatch/"]`)).toBeVisible();
});

test("offers the design system's themes for the examples, never the skin's", async ({ page }) => {
  await page.goto("/components/swatch/");
  // Named by the label rule (#287); the radios keep the file names as values.
  await expect(page.locator("#component-theme .component-theme-name")).toHaveText(["Dark", "Light"]);
});

test("the theme control is a radio group of swatches, each named, chosen with the arrow keys", async ({ page }) => {
  await page.goto("/components/swatch/");
  const group = page.getByRole("group", { name: "Theme of the examples" });
  await expect(group.getByRole("radio")).toHaveCount(2);
  // Each swatch shows its theme's own colours, as the workbench's picker reads them: the dark one's surface first.
  const firstBand = (name: string) => group.locator(".component-theme-option").filter({ hasText: name }).locator(".component-theme-swatch rect").first();
  await expect.poll(() => firstBand("dark").evaluate(el => getComputedStyle(el).fill)).toBe("rgb(22, 24, 29)");
  await expect.poll(() => firstBand("light").evaluate(el => getComputedStyle(el).fill)).toBe("rgb(255, 255, 255)");
  // One tab stop; the arrow keys move the choice, and the examples follow it.
  await group.getByRole("radio", { name: "light" }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(group.getByRole("radio", { name: "dark" })).toBeChecked();
  await expect(group.getByRole("radio", { name: "dark" })).toBeFocused();
  await expect(frameTheme(page, "/preview/atoms/swatch/")).toHaveAttribute("data-pd-theme", "dark");
  await page.keyboard.press("ArrowDown");
  await expect(group.getByRole("radio", { name: "light" })).toBeChecked();
  await expect(frameTheme(page, "/preview/atoms/swatch/")).toHaveAttribute("data-pd-theme", "light");
});

test("a swatch shows its theme's colour with no CSS from the skin at all; the skin only restyles it", async ({ page }) => {
  await page.goto("/components/swatch/");
  const group = page.getByRole("group", { name: "Theme of the examples" });
  await expect(group).toBeVisible();
  // Every stylesheet off: the skin's rules for the control are gone, and each band still has a box and its colour.
  await page.evaluate(() => { for (const sheet of document.styleSheets) sheet.disabled = true; });
  const bands = group.locator(".component-theme-option").filter({ hasText: "dark" }).locator(".component-theme-swatch svg");
  await expect(bands).toHaveCount(2);
  for (const [i, colour] of [[0, "rgb(22, 24, 29)"], [1, "rgb(236, 238, 242)"]] as const) {
    const box = (await bands.nth(i).boundingBox())!;
    expect(box.width, `band ${i}`).toBeGreaterThan(0);
    expect(box.height, `band ${i}`).toBeGreaterThan(0);
    expect(await bands.nth(i).locator("rect").evaluate(el => getComputedStyle(el).fill)).toBe(colour);
  }
  // Each band outlined by a thin neutral stroke of its own, so a white band shows on a light page.
  const rect = bands.first().locator("rect");
  await expect(rect).toHaveAttribute("stroke", "gray");
  await expect(rect).toHaveAttribute("stroke-width", "0.125em");
  expect(await rect.evaluate(el => getComputedStyle(el).stroke)).toBe("rgb(128, 128, 128)");
  // A skin's rule wins over the band's own size and stroke: its attributes have no specificity.
  await page.addStyleTag({ content: ".component-theme-swatch svg { width: 2em; } .component-theme-swatch rect { stroke: rgb(255, 0, 0); }" });
  const em = await bands.first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(Math.round((await bands.first().boundingBox())!.width)).toBe(Math.round(2 * em));
  expect(await rect.evaluate(el => getComputedStyle(el).stroke)).toBe("rgb(255, 0, 0)");
});

/** The first `p`'s margin, its font size and the body's, and the root's font size, in px. */
const pMetrics = (page: Page) => page.locator("main p").first().evaluate(p => [
  parseFloat(getComputedStyle(p).marginBlockStart), parseFloat(getComputedStyle(p).fontSize),
  parseFloat(getComputedStyle(document.body).fontSize), parseFloat(getComputedStyle(document.documentElement).fontSize),
]);

test("a regular page with no design-system component links no design-system base: its `p` keeps the skin's size", async ({ page }) => {
  await page.goto("/");
  const sheets = (await page.evaluate(loaded)).filter(h => h.startsWith("/_pd/base"));
  expect(sheets).toEqual(["/_pd/base/pd-kiosk-skin.css"]);
  // The skin sets the size on body alone; the design system's `p { font-size: 0.75rem }` would beat it in any order.
  const [margin, size, bodySize, rem] = await pMetrics(page);
  expect(bodySize).toBe(1.125 * rem);
  expect(size).toBe(bodySize);
  expect(margin).toBe(1.5 * rem);
});

test("a regular page that renders a design-system component links its base, the skin's last (the htwoo.io preview's Kiosk 4)", async ({ page }) => {
  await page.goto("/swatches/");
  await expect(page.locator(".swatch")).toBeVisible();
  const sheets = (await page.evaluate(loaded)).filter(h => h.startsWith("/_pd/base"));
  expect(sheets).toEqual(["/_pd/base.css", "/_pd/base/pd-kiosk-skin.css"]);
  // The skin's margin, 1.5rem, wins over the design system's 0.25rem: same specificity, linked last.
  const [margin, rem] = [(await pMetrics(page))[0], (await pMetrics(page))[3]];
  expect(margin).toBe(1.5 * rem);
});

test("an example is the design system alone, on its own ground; the page is the skin alone", async ({ page }) => {
  await page.goto("/components/swatch/");
  await page.getByRole("radio", { name: "dark" }).check();
  const frame = page.frameLocator(`iframe[src="/preview/atoms/swatch/"]`);
  await expect(frameTheme(page, "/preview/atoms/swatch/")).toHaveAttribute("data-pd-theme", "dark");
  // The design system's ground under its dark theme: its own font, surface and text, nothing of the skin's.
  await expect.poll(() => frame.locator("body").evaluate(b => {
    const cs = getComputedStyle(b);
    return [cs.fontFamily, cs.backgroundColor, cs.backgroundImage, cs.color].join(" | ");
  })).toBe(`"Courier New", monospace | rgb(22, 24, 29) | none | rgb(236, 238, 242)`);
  const frameSheets = await frame.locator("html").evaluate(el => [...el.ownerDocument.styleSheets].map(sh => new URL(sh.href!).pathname));
  expect(frameSheets).toContain("/_pd/base.css");
  expect(frameSheets.filter(h => h.startsWith("/_pd/base/"))).toEqual([]);
  // The page: the skin's base layer, never the design system's.
  const pageSheets = await page.evaluate(loaded);
  expect(pageSheets).toContain("/_pd/base/pd-kiosk-skin.css");
  expect(pageSheets).not.toContain("/_pd/base.css");
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toBe(`Georgia, "Times New Roman", serif`);
});

test("the overview describes a component in text, never a heading", async ({ page }) => {
  await page.goto("/components/");
  const item = page.locator(".component-list li").filter({ has: page.getByRole("link", { name: "Old swatch" }) });
  await expect(item.locator(".component-description")).toHaveText("The first swatch, before it had a label.");
  // hTWOo's shape: a bold label, a hard break and a package path, an import note that is never the description
  // (it was "Main Component"): the first prose after it is.
  const gone = page.locator(".component-list li").filter({ has: page.getByRole("link", { name: "Gone" }) });
  await expect(gone.locator(".component-description")).toHaveText("No longer shipped.");
});

test("an example of a closed dialog says it shows nothing; Pattern Dump never opens it", async ({ page }) => {
  await page.goto("/components/sheet/");
  const example = page.locator("figure.component-example").filter({ has: page.locator(`iframe[src="/preview/atoms/sheet/"]`) });
  await expect(example.locator("figcaption")).toHaveText("This example is a closed dialog, so it shows nothing until it is opened.");
  await expect(page.frameLocator(`iframe[src="/preview/atoms/sheet/"]`).locator("dialog")).not.toHaveAttribute("open", /.*/);
  // The swatch's examples show something, and say nothing of the kind.
  await page.goto("/components/swatch/");
  await expect(page.locator(".component-example-closed")).toHaveCount(0);
});

test("a new visit starts with the default theme", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/components/swatch/");
  await expect(page.getByRole("radio", { name: "light" })).toBeChecked();
  await page.context().close();
});

test("the examples fit their content", async ({ page }) => {
  await page.goto("/components/swatch/");
  const frame = page.locator(`iframe[src="/preview/atoms/swatch~large/"]`);
  await frame.scrollIntoViewIfNeeded();
  const content = await page.frameLocator(`iframe[src="/preview/atoms/swatch~large/"]`).locator("html").evaluate(el => el.scrollHeight);
  await expect.poll(async () => Math.round((await frame.boundingBox())!.height)).toBe(content);
});

test.describe("the navigation", () => {
  test("without sections, is one Components list, A to Z, with no folder name", async ({ page }) => {
    await page.goto("/components/swatch/");
    const nav = page.locator(".component-nav-groups");
    await expect(nav.locator(":scope > li > a.component-nav-group")).toHaveText(["Components"]);
    // The removed page and the draft are hidden by their filters, so read every entry's own text, not what is shown.
    const titles = await nav.locator(":scope > li > ul > li > a").evaluateAll(links => links.map(a => a.firstChild?.textContent?.trim()));
    expect(titles).toEqual(["Frame", "Gone", "Old swatch", "Sheet", "Swatch", "Tile"]);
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
    await expect(page.locator(".component-overview .component-list a")).toHaveText(["Frame", "Gone", "Old swatch", "Sheet", "Swatch", "Tile"]);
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

  test("hides a draft until asked, marks it in words, and shows a component without a status, unmarked (#289)", async ({ page }) => {
    await page.goto("/components/swatch/");
    const draft = page.locator(`.component-nav a[data-status="draft"]`);
    // atoms/sheet's .md sets no status: never hidden, never marked, never a draft.
    const sheet = page.locator(`.component-nav a[href="/components/sheet/"]`);
    await expect(page.getByLabel("Show drafts")).not.toBeChecked();
    await expect(draft).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveText("Sheet");
    await expect(sheet).not.toHaveAttribute("data-status");
    await page.getByLabel("Show drafts").check();
    await expect(draft).toBeVisible();
    await expect(draft).toHaveText("Tile draft");
    // Remembered, as the other filters are.
    const tab = await page.context().newPage();
    await tab.goto("/components/frame/");
    await expect(tab.getByLabel("Show drafts")).toBeChecked();
    await tab.close();
    // The page shown is never hidden from its own navigation.
    await page.getByLabel("Show drafts").uncheck();
    await page.goto("/components/tile/");
    await expect(page.locator(`.component-nav a[aria-current="page"]`)).toBeVisible();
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
    // Kept in localStorage, like the workbench's "Show private": a new tab has them too.
    const tab = await page.context().newPage();
    await tab.goto("/components/swatch/");
    await expect(tab.getByLabel("Show deprecated")).not.toBeChecked();
    await expect(tab.getByLabel("Show removed")).toBeChecked();
    await tab.close();
    // Under the project's name (the bench's site folder has no package.json: the folder's name), so another project
    // served from this address keeps its own.
    expect(await page.evaluate(() => [localStorage.getItem("pd-filter-deprecated:site"),
      localStorage.getItem("pd-filter-removed:site"), localStorage.getItem("pd-filter-removed")]))
      .toEqual(["0", "1", null]);
  });

  test("a filter kept before 1.0.2, under the key without the project's name, is read once and dropped", async ({ page }) => {
    await page.goto("/components/swatch/");
    await page.evaluate(() => {
      localStorage.removeItem("pd-filter-removed:site");
      localStorage.setItem("pd-filter-removed", "1");
    });
    await page.reload();
    await expect(page.getByLabel("Show removed")).toBeChecked();
    expect(await page.evaluate(() => [localStorage.getItem("pd-filter-removed:site"), localStorage.getItem("pd-filter-removed")]))
      .toEqual(["1", null]);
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
  await expect(page.getByRole("link", { name: "Open full width" }).first()).toHaveAttribute("href", "/preview/templates/frame/");
});

test("a full-width example is opaque on a dark page: the design system's ground, never the page's", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "dark", viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto("/components/frame/");
  const frame = page.locator(".component-example-wide iframe").first();
  await frame.scrollIntoViewIfNeeded();
  // Nothing of the skin's reaches the example: its colour scheme is the design system's theme's, not the page's.
  await expect.poll(() => frame.evaluate(f => getComputedStyle((f as HTMLIFrameElement).contentDocument!.documentElement).colorScheme)).toBe("light");
  // Painted, once the frame has its content's height: the empty part of the frame's sidebar column shows the design
  // system's surface, not the page's dark ground.
  await expect.poll(() => frame.evaluate(f => {
    const content = (f as HTMLIFrameElement).contentDocument?.documentElement.scrollHeight ?? 0;
    return content > 1 && Math.abs(f.offsetHeight - content) <= 1;
  })).toBe(true);
  const box = (await frame.boundingBox())!;
  const shot = await page.screenshot({ clip: { x: box.x + 4, y: box.y + box.height - 8, width: 1, height: 1 } });
  const pixel = await page.evaluate(async b64 => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = new OffscreenCanvas(1, 1).getContext("2d")!; c.drawImage(img, 0, 0);
    return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, shot.toString("base64"));
  expect(pixel).toEqual([255, 255, 255]);
  await context.close();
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

test("light and dark follow the site's skin, never the examples' theme", async ({ browser }) => {
  const paint = async (colorScheme: "light" | "dark") => {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await page.goto("/components/swatch/");
    const painted = await page.evaluate(() => ({
      scheme: matchMedia("(prefers-color-scheme: dark)").matches, color: getComputedStyle(document.body).color,
    }));
    // The example keeps the design system's default theme, whatever the viewer asks of the page.
    const example = await page.frameLocator(`iframe[src="/preview/atoms/swatch/"]`).locator(".swatch").evaluate(el => getComputedStyle(el).backgroundColor);
    await context.close();
    return { ...painted, example };
  };
  const light = await paint("light"), dark = await paint("dark");
  // The emulation took: the dark context does ask for dark.
  expect([light.scheme, dark.scheme]).toEqual([false, true]);
  // The skin here is the system theme's (light-dark colours): its text follows the viewer.
  expect(light.color).toBe("rgb(27, 27, 31)");
  expect(dark.color).toBe("rgb(236, 238, 242)");
  expect([light.example, dark.example]).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
});

test.describe("accessibility of the pages in light and dark: axe in Chromium, WCAG A and AA, the page without its examples", () => {
  const ROUTES = ["/", "/components/", "/components/swatch/", "/components/old-swatch/", "/components/frame/", "/components/sheet/"];
  const axe = (page: Page) => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("iframe");
  const summary = (violations: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"]) =>
    violations.map(v => `[${v.impact}] ${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(", ")}`).join("\n");

  for (const colorScheme of ["light", "dark"] as const) {
    for (const route of ROUTES) {
      test(`${route} in ${colorScheme}`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme });
        const page = await context.newPage();
        await page.goto(route);
        expect(await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches)).toBe(colorScheme === "dark");
        const { violations } = await axe(page).analyze();
        expect(violations, `axe violations:\n${summary(violations)}`).toEqual([]);
        await context.close();
      });
    }
  }

  test("the check runs: a planted low-contrast line in dark is caught", async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: "dark" });
    const page = await context.newPage();
    await page.goto("/components/swatch/");
    await page.evaluate(() => {
      const p = document.createElement("p");
      p.textContent = "A planted line, too dark on the dark ground.";
      p.style.color = "#2a2c33";
      document.querySelector(".component-body")!.prepend(p);
    });
    const { violations } = await axe(page).analyze();
    expect(violations.map(v => v.id)).toContain("color-contrast");
    await context.close();
  });
});

test("a component page's preview links load from the built site, at the address pd dev serves", async ({ page, request }) => {
  await page.goto("/components/swatch/");
  // A variant's example: its frame at /preview/<id>~<variant>/, a folder's index.html on this plain static host.
  await expect(page.locator(`figure.component-example iframe[src="/preview/atoms/swatch~large/"]`)).toHaveCount(1);
  const res = await request.get("/preview/atoms/swatch~large/");
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('data-component-id="atoms/swatch~large"');
  // "Open full width" on a full-width example opens that preview.
  await page.goto("/components/frame/");
  const open = page.getByRole("link", { name: "Open full width" }).first();
  await expect(open).toHaveAttribute("href", "/preview/templates/frame/");
  await open.click();
  await expect(page).toHaveURL(/\/preview\/templates\/frame\/$/);
  await expect(page.locator("body")).toHaveAttribute("data-component-id", "templates/frame");
});

