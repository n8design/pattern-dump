// The workbench's targets and forced colours (1.0, the styling inventory's items 10-12):
//   1. Every control is at least 24 × 24px at 100% text (WCAG 2.5.8). Links inside an author's prose are the
//      inline exception and are left out; so are the radios drawn by their labels (theme chips, Colours).
//   2. The Filter checkboxes are sized in em, so they grow with the text.
//   3. Forced colours: the current tree item keeps its bar, in the guide line's colour, so the line stays continuous
//      and the item has its own mark; the viewport buttons have no box at rest and the chosen one a clear edge.
//      The severity slider in forced colours is in text-size.spec.ts: it lost its track at large text.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

/** Every visible control under 24px either way: its kind, size and text. */
const smallTargets = (page: Page) => page.evaluate(() => {
  // The author's Docs go straight into .panel-content, so their prose links are told apart by the open tab: the
  // Inspector's other tabs list links in li too, and those are targets.
  const docsOpen = document.querySelector('.panel-tabs [data-tab="docs"][aria-selected="true"]') !== null;
  const prose = (el: Element) => docsOpen && el.matches(".panel-content :is(p, li, td, blockquote) a");
  return [...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, summary, [role=tab], [role=radio], label:has(input[type=checkbox])")]
    .filter((el) => el.checkVisibility()
      && !el.closest(".doc-example")
      && !prose(el)
      && !el.matches(".rail-scheme-radio, .theme-radio")
      && !(el.matches("input[type=checkbox]") && el.closest("label")))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { el: `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${(el.textContent ?? "").trim().slice(0, 20)}"`, w: r.width, h: r.height };
    })
    .filter(({ w, h }) => w < 23.95 || h < 23.95)
    .map(({ el, w, h }) => `${el} ${w.toFixed(1)}×${h.toFixed(1)}`);
});

test.describe("targets and forced colours", () => {
  test("every control is at least 24px at 100% text: the rail with its lines open, the dock, the Inspector, the galleries, Tokens", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    for (const summary of [".theme-picker-summary", ".a11y-picker-summary", ".filter-picker-summary"]) {
      await page.locator(summary).click();
    }
    await expect(page.locator(".sidebar-filters")).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);

    for (const tab of ["#dock-tab-html", "#dock-tab-diagnostics", "#dock-tab-console", "#dock-tab-source"]) {
      await page.locator(tab).click();
      expect(await smallTargets(page), tab).toEqual([]);
    }
    // Each tab's links once they are there: Audit and Tokens load theirs after the click.
    for (const [tab, ready] of [["relationships", ".rel-link"], ["tokens", ".tokens-tab-all"], ["audit", ".audit-link"], ["docs", "> *"]]) {
      await page.locator(`.panel-tabs [data-tab="${tab}"]`).click();
      await expect(page.locator(`.panel-content ${ready}`).first()).toBeVisible();
      expect(await smallTargets(page), tab).toEqual([]);
    }

    // A Docs page with code blocks: their Copy buttons.
    await gotoComponent(page, "atoms/md-specimen");
    await page.locator('.panel-tabs [data-tab="docs"]').click();
    await expect(page.locator(".panel-content .copy-btn").first()).toBeAttached();
    expect(await smallTargets(page)).toEqual([]);

    // The root overview and a folder: their gallery labels, short names too ("Kit").
    for (const route of ["/", "/atoms"]) {
      await page.goto(route);
      await expect(page.locator(".gallery-label-link").first()).toBeVisible();
      expect(await smallTargets(page), route).toEqual([]);
    }

    // The Tokens view, from the rail's Tokens entry.
    await page.goto("/_tokens");
    await expect(page.locator(".tokens-view[data-pd-ready]")).toBeVisible();
    expect(await smallTargets(page), "/_tokens").toEqual([]);
  });

  test("the Filter checkboxes are sized in em: one em of their label's text", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await page.locator(".filter-picker-summary").click();
    const sizes = await page.locator(".sidebar-filter:not([hidden])").evaluateAll((labels) => labels.map((label) => {
      const box = label.querySelector("input")!.getBoundingClientRect();
      return { w: box.width, h: box.height, em: parseFloat(getComputedStyle(label).fontSize) };
    }));
    expect(sizes.length).toBeGreaterThan(2);
    for (const { w, h, em } of sizes) {
      expect(w).toBeCloseTo(em, 1);
      expect(h).toBeCloseTo(em, 1);
    }
  });

  test.describe("forced colours", () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ forcedColors: "active" });
    });

    test("the current tree item keeps its bar, in the guide line's colour, over the line", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const look = await page.locator('.sidebar-tree .tree-link[aria-current="page"]').evaluate((link) => {
        const bar = getComputedStyle(link, "::before");
        const list = link.closest("ul")!;
        const line = getComputedStyle(list);
        const l = link.getBoundingClientRect().left + parseFloat(bar.left);
        const lineLeft = list.getBoundingClientRect().left;
        return {
          bar: bar.backgroundColor, line: line.borderInlineStartColor, lineWidth: parseFloat(line.borderInlineStartWidth),
          covers: l <= lineLeft && l + parseFloat(bar.width) >= lineLeft + parseFloat(line.borderInlineStartWidth),
        };
      });
      expect(look.bar).not.toBe("rgba(0, 0, 0, 0)");
      expect(look.bar).toBe(look.line);
      expect(look.lineWidth).toBeGreaterThan(0);
      expect(look.covers).toBe(true);

      // Any other row: no bar.
      const other = await page.locator('.sidebar-tree .tree-link[href="/atoms/badge"]').evaluate((link) =>
        getComputedStyle(link, "::before").backgroundColor);
      expect(other).toBe("rgba(0, 0, 0, 0)");
    });

    test("the viewport buttons: no box at rest, the chosen one a clear edge", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const edge = (sel: string) => page.locator(sel).evaluate((el) => {
        const s = getComputedStyle(el);
        return { border: s.borderTopColor, outline: s.outlineStyle === "none" ? 0 : parseFloat(s.outlineWidth), shadow: s.boxShadow };
      });
      const rest = await edge('.rail-vp-btn[data-vp="tablet"]');
      expect(rest).toMatchObject({ border: "rgba(0, 0, 0, 0)", outline: 0, shadow: "none" });
      const chosen = await edge('.rail-vp-btn[aria-checked="true"]');
      expect(chosen.border).not.toBe("rgba(0, 0, 0, 0)");
      expect(chosen.outline).toBeGreaterThanOrEqual(2);
    });

    test("the severity slider's focus ring is the system's Highlight, with no glow", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      await page.locator(".a11y-picker-summary").click();
      await page.locator(".cvd-type-btn", { hasText: "Protanopia" }).click();
      const slider = page.locator(".cvd-severity-slider");
      await expect(slider).toBeEnabled();
      await slider.focus();
      await page.keyboard.press("ArrowLeft");
      await expect(slider).toBeFocused();
      const ring = await slider.evaluate((el) => {
        const probe = document.body.appendChild(document.createElement("span"));
        probe.style.color = "Highlight";
        const highlight = getComputedStyle(probe).color;
        probe.remove();
        const s = getComputedStyle(el);
        return { focusVisible: el.matches(":focus-visible"), outline: s.outlineColor, highlight, shadow: s.boxShadow };
      });
      expect(ring.focusVisible).toBe(true);
      expect(ring.outline).toBe(ring.highlight);
      expect(ring.shadow).toBe("none");
    });
  });
});
