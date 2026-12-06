// The workbench's breakpoints follow the browser's text size: the narrow layout's media query and the rail's
// container queries are in em, and the script that opens the Inspector on first load asks the same media query.
//
// The text size is the browser's own font-size setting, as a reader sets it: a fresh profile whose Preferences
// hold `webkit.webprefs.default_font_size`, opened in the full Chromium build (`channel: "chromium"`). Playwright's
// headless shell ignores that preference, and setting the size through the DevTools protocol gave a wrong layout
// in the Kiosk spike, so neither is used here.
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { save } from "../../../test-support/save.js";
import { aboveThePinnedHead, copyPlace, cvdRows, firstLine, footRow, gotoComponent, pinRailFont } from "./helpers.js";

const profiles: string[] = [];

async function openWithTextSize(baseURL: string, fontSize: number, width: number): Promise<{ context: BrowserContext; page: Page }> {
  const dir = await mkdtemp(path.join(tmpdir(), "pd-text-size-"));
  profiles.push(dir);
  await mkdir(path.join(dir, "Default"), { recursive: true });
  await save(path.join(dir, "Default", "Preferences"),
    JSON.stringify({ webkit: { webprefs: { default_font_size: fontSize } } }));
  const context = await chromium.launchPersistentContext(dir, {
    channel: "chromium",
    baseURL,
    viewport: { width, height: 800 },
    reducedMotion: "reduce",
  });
  const page = context.pages()[0] ?? await context.newPage();
  return { context, page };
}

/** The Inspector's state once the component is in the Stage: init() applies its first-load choice before it routes. */
async function inspectorOpen(page: Page): Promise<boolean> {
  await gotoComponent(page, "atoms/button");
  return page.locator(".main").evaluate((el) => (el as HTMLElement).dataset["panelOpen"] !== undefined);
}

test.afterAll(async () => {
  await Promise.all(profiles.map((dir) => rm(dir, { recursive: true, force: true })));
});

test.describe("text size", () => {
  test("at 20px text, a 1000px window starts with the Inspector collapsed, and the script agrees", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 20, 1000);
    try {
      await page.goto("/");
      // The preference took: the root font size is the reader's setting.
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("20px");
      // 56.25em at 20px is 1125px, so 1000px is narrow for the CSS and for matchMedia alike.
      expect(await page.evaluate(() => matchMedia("(max-width: 56.25em)").matches)).toBe(true);
      expect(await inspectorOpen(page)).toBe(false);
      await expect(page.locator(".panel")).not.toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("at 16px text, the same 1000px window starts with the Inspector open", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 16, 1000);
    try {
      expect(await inspectorOpen(page)).toBe(true);
      await expect(page.locator(".panel")).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("at 20px text, a window wider than 1125px starts with the Inspector open", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 20, 1200);
    try {
      expect(await inspectorOpen(page)).toBe(true);
      await expect(page.locator(".panel")).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("at 20px text, the rail's accessibility label shortens at 187.5px and hides at 100px", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 20, 1280);
    try {
      await gotoComponent(page, "atoms/button");
      const picker = page.locator(".a11y-picker");
      expect(await picker.evaluate((el) => getComputedStyle(el).fontSize)).toBe("20px");
      const full = page.locator(".a11y-label-full");
      const short = page.locator(".a11y-label-short");
      // 9.375em and 5em of the picker's own 20px; the former 150px and 80px would still show the full label at 180px.
      await picker.evaluate((el) => { (el as HTMLElement).style.width = "188px"; });
      await expect(full).toBeVisible();
      await picker.evaluate((el) => { (el as HTMLElement).style.width = "180px"; });
      await expect(full).toBeHidden();
      await expect(short).toBeVisible();
      await picker.evaluate((el) => { (el as HTMLElement).style.width = "100px"; });
      await expect(short).toBeHidden();
    } finally {
      await context.close();
    }
  });

  // A reflow failure fixed for 1.0: below the narrow breakpoint the open Inspector is an overlay, and without a width
  // of its own it took the width of its widest unbreakable line (a Docs code line), 2306px at 760px and 200% text.
  test("at 32px text, a 760px window: the opened Inspector stays inside the window, a long code line scrolls inside it", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 32, 760);
    try {
      await gotoComponent(page, "atoms/md-specimen");
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");
      if (await page.locator(".panel-toggle-btn").getAttribute("aria-expanded") !== "true") await page.click(".panel-toggle-btn");
      await page.click('.panel-tabs [data-tab="docs"]');
      await expect(page.locator(".panel-content .shiki-container").first()).toBeVisible();
      const m = await page.evaluate(() => {
        const r = document.querySelector(".panel")!.getBoundingClientRect();
        const widest = Math.max(...[...document.querySelectorAll(".panel-content code")].map(c => c.scrollWidth));
        return { left: r.left, right: r.right, vw: document.documentElement.clientWidth, pageScroll: document.documentElement.scrollWidth, widest };
      });
      expect(m.widest).toBeGreaterThan(m.vw); // the content that used to set the width is still there
      expect(m.left).toBeGreaterThanOrEqual(0);
      expect(m.right).toBeLessThanOrEqual(m.vw + 0.5);
      expect(m.pageScroll).toBeLessThanOrEqual(m.vw);
    } finally {
      await context.close();
    }
  });

  // Stefan, 1.0: at 200% text the rail grows with the text (its width is in rem), so the foot row keeps its fit: one
  // line, at the default width and at the rail's narrowest, in the pinned font (helpers.ts pinRailFont: Montserrat at
  // size-adjust 90%, the row 294.7px of 303px at 100% text, about 8px of slack; a wider system font wraps it, by design). In the machine's own font and under a reader's
  // text spacing (WCAG 1.4.12) it is one line or a clean wrap, each segment still a 48px target.
  test("at 32px text the foot row: one line where the font allows it, a clean wrap otherwise", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 32, 2560);
    try {
      await gotoComponent(page, "atoms/button");
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");
      await expect(footRow(page)).resolves.toMatchObject({ inside: true, overlap: false, minTarget: 48 });
      await pinRailFont(page);
      await expect.poll(async () => (await footRow(page)).lines).toBe(1);
      await expect(footRow(page)).resolves.toMatchObject({ inside: true, overlap: false, minTarget: 48 });
      await page.evaluate(() => (document.querySelector(".main") as HTMLElement).style.setProperty("--pd-sidebar-w", "0px"));
      await expect(footRow(page)).resolves.toMatchObject({ lines: 1, inside: true, overlap: false, minTarget: 48 });
      await page.addStyleTag({ content: "* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }" });
      await expect.poll(async () => (await footRow(page)).lines).toBeGreaterThan(1);
      await expect(footRow(page)).resolves.toMatchObject({ inside: true, overlap: false, minTarget: 48 });
    } finally {
      await context.close();
    }
  });

  test("at 32px text with Theme, Accessibility and Filter open, nothing in the rail overlaps and the tree scrolls into reach", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 32, 1280);
    try {
      await gotoComponent(page, "atoms/button");
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");
      for (const summary of [".theme-picker-summary", ".a11y-picker-summary", ".filter-picker-summary"]) {
        await page.locator(summary).click();
      }
      await expect(page.locator(".sidebar-filters")).toBeVisible();

      // Every visible control and heading in the rail, and the tree as one box (its sticky heads cover its own rows
      // by design), each cut to what its scrolling ancestors show. The radios hidden under the theme chips and the
      // Colours segments are left out: they are drawn by their labels.
      const overlaps = () => page.evaluate(() => {
        const shown = (el: Element) => {
          const r = el.getBoundingClientRect();
          let box = { l: r.left, t: r.top, r: r.right, b: r.bottom };
          for (let a = el.parentElement; a; a = a.parentElement) {
            const s = getComputedStyle(a);
            if (s.overflowX === "visible" && s.overflowY === "visible") continue;
            const q = a.getBoundingClientRect();
            box = { l: Math.max(box.l, q.left), t: Math.max(box.t, q.top), r: Math.min(box.r, q.right), b: Math.min(box.b, q.bottom) };
          }
          return box;
        };
        const parts = [...document.querySelectorAll(
          ".sidebar :is(button, a[href], input:not([type=radio]), select, summary, label, h2, .vp-readout, .rail-status)",
        )].filter((el) => !el.closest(".sidebar-tree") && el.checkVisibility());
        parts.push(document.querySelector(".sidebar-tree")!);
        const found: string[] = [];
        for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
          const a = parts[i]!, b = parts[j]!;
          if (a.contains(b) || b.contains(a)) continue;
          const A = shown(a), B = shown(b);
          if (Math.min(A.r, B.r) - Math.max(A.l, B.l) > 1 && Math.min(A.b, B.b) - Math.max(A.t, B.t) > 1)
            found.push(`${a.className || a.tagName} × ${b.className || b.tagName}`);
        }
        return found;
      });
      expect(await overlaps()).toEqual([]);

      // The rail scrolls; the foot stays where it is, below the scrolling part.
      const scroller = page.locator(".rail-scroll");
      const foot = await page.locator(".rail-foot").boundingBox();
      expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      expect(await page.locator(".rail-foot").boundingBox()).toEqual(foot);
      expect(await overlaps()).toEqual([]);

      // Scrolled to its end, the rail shows the tree with room for rows, above the foot; its last row is reachable.
      const tree = (await page.locator(".sidebar-tree").boundingBox())!;
      expect(tree.y + tree.height).toBeLessThanOrEqual(foot!.y + 1);
      const minimum = await page.locator(".sidebar-tree").evaluate((el) => 12 * parseFloat(getComputedStyle(el).fontSize));
      expect(tree.height).toBeGreaterThanOrEqual(minimum - 1);
      const last = page.locator(".sidebar-tree .tree-link:visible").last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      const row = (await last.boundingBox())!;
      expect(row.y + row.height).toBeLessThanOrEqual(foot!.y + 1);

      // A route change brings the current row into view in the tree only: the rail stays where the reader put it.
      await scroller.evaluate((el) => { el.scrollTop = 0; });
      await page.locator(".sidebar-tree a.tree-link[href='/atoms/chip']").evaluate((el) => (el as HTMLElement).click());
      await expect(page.locator(".sidebar-tree a.tree-link[href='/atoms/chip']")).toHaveAttribute("aria-current", "page");
      expect(await scroller.evaluate((el) => el.scrollTop)).toBe(0);

      // A classic scrollbar (Windows, Linux, macOS set to always show them) takes about 15px from the scrolling rail
      // at any text size; against this rail in rem, that is 30px at 32px text. At the rail's narrowest the viewport
      // buttons narrow toward their 24px target and all eight stay inside it. Headless Chromium draws overlay
      // scrollbars only, so end padding stands in for the bar.
      await page.addStyleTag({ content: ".rail-scroll { padding-inline-end: 30px; }" });
      await page.evaluate(() => (document.querySelector(".main") as HTMLElement).style.setProperty("--pd-sidebar-w", "0px"));
      const fit = await page.evaluate(() => {
        const rail = document.querySelector(".rail-scroll")!;
        const edge = rail.getBoundingClientRect().left + rail.clientWidth;
        const buttons = [...document.querySelectorAll(".rail-vp-cluster .rail-vp-btn")].filter((b) => b.checkVisibility());
        const edge2 = edge - parseFloat(getComputedStyle(rail).paddingInlineEnd);
        return { scrollbar: edge - edge2, buttons: buttons.length,
          outside: buttons.filter((b) => b.getBoundingClientRect().right > edge2 + 0.5).length,
          narrowest: Math.min(...buttons.map((b) => b.getBoundingClientRect().width)) };
      });
      expect(fit.scrollbar).toBe(30);
      expect(fit).toMatchObject({ buttons: 8, outside: 0 });
      expect(fit.narrowest).toBeGreaterThanOrEqual(24);
    } finally {
      await context.close();
    }
  });

  // The inventory's 200% findings (items 5, 7 and 13, and the rows above the pinned head; workbench-polish.spec.ts
  // has the same at 100%): the Copy button fits beside the facets, in one place in Source and HTML; the Console's
  // text follows the text size, as the Source view's does; the colour-vision types stay 3 + 2; no tree row shows
  // above a pinned folder head, where the strip it covers is twice as tall.
  test("at 32px text: the Dock's Copy button, the Console, the colour-vision rows, the pinned folder head", async ({}, testInfo) => {
    const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, 32, 1280);
    try {
      await gotoComponent(page, "atoms/button");
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");

      // The Inspector stays as the first load sets it: at this size it starts collapsed, an overlay when open.
      await page.locator("#dock-tab-source").click();
      const source = await copyPlace(page);
      const facet = (await page.locator(".dock-facet").first().boundingBox())!;
      await page.locator("#dock-tab-html").click();
      const html = await copyPlace(page);
      expect(source.inside).toBe(true);
      expect(source.rowH).toBeLessThan(facet.height * 1.5); // one line: the button didn't wrap
      expect(html.top).toBeCloseTo(source.top, 1);
      expect(html.right).toBeCloseTo(source.right, 1);

      await page.locator("#dock-tab-source").click();
      const code = await firstLine(page, "#dock-panel-hbs .source-body code");
      await page.locator("#dock-tab-console").click();
      await expect(page.locator(".console p").first()).toBeVisible();
      expect((await firstLine(page, ".console p")).size).toBe(code.size);

      await page.locator(".a11y-picker-summary").click();
      expect(await cvdRows(page)).toEqual([["None", "Protanopia", "Deuteranopia"], ["Tritanopia", "Achromatopsia"]]);
      await page.locator(".a11y-picker-summary").click();

      expect(await aboveThePinnedHead(page)).toEqual({ strip: 0, rows: [], scrolled: true });
    } finally {
      await context.close();
    }
  });

  // Forced colours drop the slider's drawn track and thumb; the browser's own slider, tried first, draws no track
  // at large text. Its painted pixels show the track: across the middle row, most of the slider is not the ground.
  for (const fontSize of [16, 32]) {
    test(`at ${fontSize}px text in forced colours, the severity slider paints its track`, async ({}, testInfo) => {
      const { context, page } = await openWithTextSize(testInfo.project.use.baseURL!, fontSize, 1280);
      try {
        await page.emulateMedia({ forcedColors: "active" });
        await gotoComponent(page, "atoms/button");
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(`${fontSize}px`);
        await page.locator(".a11y-picker-summary").click();
        const slider = page.locator(".cvd-severity-slider");
        await slider.scrollIntoViewIfNeeded();
        const png = await slider.screenshot({ animations: "disabled" });
        const painted = await page.evaluate(async (b64) => {
          const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
          const c = new OffscreenCanvas(img.width, img.height);
          const x = c.getContext("2d")!;
          x.drawImage(img, 0, 0);
          const row = x.getImageData(0, Math.floor(img.height / 2), img.width, 1).data;
          const ground = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
          let ink = 0;
          for (let i = 0; i < row.length; i += 4) {
            if (Math.abs(row[i] - ground[0]) + Math.abs(row[i + 1] - ground[1]) + Math.abs(row[i + 2] - ground[2]) > 96) ink++;
          }
          return ink / (row.length / 4);
        }, png.toString("base64"));
        expect(painted).toBeGreaterThan(0.8);
      } finally {
        await context.close();
      }
    });
  }
});
