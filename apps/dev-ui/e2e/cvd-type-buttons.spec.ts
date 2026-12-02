// The colour-vision type buttons and the workbench's selected mark (#196). At rest a type looks like any workbench
// button: full ink, the control edge, no opacity. The selected one, like the selected theme chip, carries the mark
// (abstracts/_mixins.scss, selected-mark): an edge of --pd-selected-edge in the current colour and the label at
// --pd-font-weight-medium, two cues that aren't colour. Choosing moves nothing: widths are reserved. Contrast of the
// edges and labels as painted is in dark-mode.spec.ts.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

const BTN = ".cvd-type-btn";

async function openPicker(page: Page): Promise<void> {
  await gotoComponent(page, "atoms/button");
  await page.click(".a11y-picker-summary");
  await expect(page.locator(BTN).first()).toBeVisible();
}

/** What a type button paints that isn't its colour, plus its colours and width. */
async function looks(page: Page) {
  return page.locator(BTN).evaluateAll(els => els.map(el => {
    const cs = getComputedStyle(el);
    let opacity = 1;
    for (let e: Element | null = el; e; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
    const probe = (v: string) => { const s = document.createElement("span"); s.style.color = v; document.body.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; };
    return {
      type: (el as HTMLElement).dataset.cvdType!,
      checked: el.getAttribute("aria-checked") === "true",
      opacity,
      color: cs.color,
      ink: probe("var(--pd-ink)"),
      borderColor: cs.borderTopColor,
      control: probe("var(--pd-border-control)"),
      borderWidth: parseFloat(cs.borderTopWidth),
      ring: cs.boxShadow,
      weight: Number(cs.fontWeight),
      medium: Number(getComputedStyle(document.documentElement).getPropertyValue("--pd-font-weight-medium")),
      edge: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pd-selected-edge")) *
        parseFloat(getComputedStyle(document.documentElement).fontSize),
      width: el.getBoundingClientRect().width,
      height: el.getBoundingClientRect().height,
    };
  }));
}

/** The width of the ring an inset box-shadow paints ("<colour> 0px 0px 0px <spread> inset"), or 0 for none. */
const ringWidth = (shadow: string): number => {
  if (shadow === "none") return 0;
  const px = [...shadow.matchAll(/(-?[\d.]+)px/g)].map(m => parseFloat(m[1]!));
  return /inset/.test(shadow) ? (px[3] ?? 0) : 0;
};

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`colour-vision type buttons, ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("at rest a type is a plain workbench button: full ink, the control edge, no opacity", async ({ page }) => {
      await openPicker(page);
      const rest = (await looks(page)).filter(b => !b.checked);
      expect(rest).toHaveLength(4);
      for (const b of rest) {
        expect(b.opacity, `${b.type} opacity`).toBe(1);
        expect(b.color, `${b.type} text`).toBe(b.ink);
        expect(b.borderColor, `${b.type} edge`).toBe(b.control);
        expect(ringWidth(b.ring), `${b.type} ring`).toBe(0);
        expect(b.weight, `${b.type} weight`).toBeLessThan(b.medium);
      }
    });

    test("the selected type carries the selected mark: an edge and a weight, not only a colour", async ({ page }) => {
      await openPicker(page);
      for (const type of ["none", "protanopia", "achromatopsia"]) {
        await page.click(`${BTN}[data-cvd-type="${type}"]`);
        const all = await looks(page);
        const sel = all.find(b => b.checked)!;
        const rest = all.find(b => !b.checked)!;
        expect(sel.type).toBe(type);
        expect(sel.opacity).toBe(1);
        // The edge in the current colour, --pd-selected-edge in all (the border plus the inset ring).
        expect(sel.borderColor, `${type} edge colour`).toBe(sel.color);
        expect(sel.borderWidth + ringWidth(sel.ring), `${type} edge width`).toBeCloseTo(sel.edge, 1);
        // No fill: the accent no longer marks it.
        expect(await page.locator(`${BTN}[data-cvd-type="${type}"]`).evaluate(el => getComputedStyle(el).backgroundColor))
          .toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);
        // Without colour: a thicker edge and a heavier label than a type at rest.
        expect(sel.borderWidth + ringWidth(sel.ring)).toBeGreaterThan(rest.borderWidth + ringWidth(rest.ring));
        expect(sel.weight).toBe(sel.medium);
        expect(sel.weight).toBeGreaterThan(rest.weight);
      }
    });

    test("choosing a type changes no button's size", async ({ page }) => {
      await openPicker(page);
      const before = await looks(page);
      for (const type of ["protanopia", "deuteranopia", "tritanopia", "achromatopsia", "none"]) {
        await page.click(`${BTN}[data-cvd-type="${type}"]`);
        const now = await looks(page);
        for (let i = 0; i < now.length; i++) {
          expect(now[i]!.width, `${now[i]!.type} width, ${type} selected`).toBeCloseTo(before[i]!.width, 1);
          expect(now[i]!.height, `${now[i]!.type} height, ${type} selected`).toBeCloseTo(before[i]!.height, 1);
        }
      }
    });

    test("the labels' reserved width isn't part of the name: each radio is named by its label", async ({ page }) => {
      await openPicker(page);
      // The reserved copy is the label itself: data-label and the text are kept in step by hand (shell.html).
      for (const b of await page.locator(BTN).evaluateAll(els => els.map(el => [(el as HTMLElement).dataset.label, el.textContent!.trim()]))) {
        expect(b[0]).toBe(b[1]);
      }
      for (const [type, name] of [["none", "None"], ["deuteranopia", "Deuteranopia"]] as const) {
        await expect(page.getByRole("radio", { name, exact: true })).toHaveAttribute("data-cvd-type", type);
      }
    });

    test("a theme chip keeps its size when selected and carries the same mark", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      await page.click(".theme-picker-summary");
      const chips = page.locator(".theme-swatch-chip");
      await expect(chips.first()).toBeVisible();
      const boxes = async () => chips.evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const radio = document.getElementById(el.getAttribute("for")!) as HTMLInputElement;
        return { w: r.width, h: r.height, checked: radio.checked, border: parseFloat(cs.borderTopWidth), borderColor: cs.borderTopColor, color: cs.color, ring: cs.boxShadow };
      }));
      const before = await boxes();
      const target = before.findIndex(c => !c.checked);
      await chips.nth(target).click();
      const after = await boxes();
      expect(after[target]!.checked).toBe(true);
      for (let i = 0; i < after.length; i++) {
        expect(after[i]!.w, `chip ${i} width`).toBeCloseTo(before[i]!.w, 1);
        expect(after[i]!.h, `chip ${i} height`).toBeCloseTo(before[i]!.h, 1);
      }
      const sel = after[target]!;
      const edge = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pd-selected-edge")) *
        parseFloat(getComputedStyle(document.documentElement).fontSize));
      expect(sel.borderColor).toBe(sel.color);
      expect(sel.border + ringWidth(sel.ring)).toBeCloseTo(edge, 1);
    });

    test("in forced colours the selected type and theme chip keep an edge: an inside outline", async ({ page }) => {
      await page.emulateMedia({ forcedColors: "active" });
      await openPicker(page);
      await page.click(".theme-picker-summary");
      const outline = (sel: string) => page.locator(sel).first().evaluate(el => {
        const cs = getComputedStyle(el);
        return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), offset: parseFloat(cs.outlineOffset) };
      });
      const edge = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pd-selected-edge")) *
        parseFloat(getComputedStyle(document.documentElement).fontSize));
      for (const sel of [`${BTN}[aria-checked="true"]`, ".theme-radio:checked + .theme-swatch-chip"]) {
        const o = await outline(sel);
        expect(o.style, sel).toBe("solid");
        expect(o.width, sel).toBeCloseTo(edge, 1);
        expect(o.offset, sel).toBeCloseTo(-edge, 1);
      }
      expect((await outline(`${BTN}[aria-checked="false"]`)).style).toBe("none");
    });

    test("keyboard: Tab reaches the types, Space and Enter select, focus is visible", async ({ page }) => {
      await openPicker(page);
      // From the picker's summary, Tab lands on the checked type (roving tabindex).
      await page.focus(".a11y-picker-summary");
      await page.keyboard.press("Tab");
      await expect(page.locator(`${BTN}[data-cvd-type="none"]`)).toBeFocused();
      const ring = await page.locator(`${BTN}[data-cvd-type="none"]`).evaluate(el => {
        const cs = getComputedStyle(el);
        return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), color: cs.outlineColor, matches: el.matches(":focus-visible") };
      });
      expect(ring.matches).toBe(true);
      expect(ring.style).not.toBe("none");
      expect(ring.width).toBeGreaterThanOrEqual(2);

      // Space on a type selects it.
      await page.locator(`${BTN}[data-cvd-type="tritanopia"]`).focus();
      await page.keyboard.press("Space");
      await expect(page.locator(`${BTN}[data-cvd-type="tritanopia"]`)).toHaveAttribute("aria-checked", "true");
      expect(page.url()).toContain("cvd=tritanopia");

      // Enter on a type selects it.
      await page.locator(`${BTN}[data-cvd-type="protanopia"]`).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(`${BTN}[data-cvd-type="protanopia"]`)).toHaveAttribute("aria-checked", "true");
      await expect(page.locator(`${BTN}[data-cvd-type="tritanopia"]`)).toHaveAttribute("aria-checked", "false");
    });
  });
}
