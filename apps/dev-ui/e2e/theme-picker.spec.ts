// Nav Rail — theme picker widget.
//
// Coverage before this file: the widget itself had none. Existing tests drive the theme STATE
// machine (persistence, ?theme=, fullpage live-sync) or set data-theme directly on the iframe body,
// bypassing the UI. interaction.spec.ts:254 was the only test that made the picker cause a change,
// and it dispatches `change` programmatically rather than exercising the control.
//
// Note on keyboard: `.theme-picker-list` carries role="radiogroup", but setupRadiogroupKeyboard
// (main.ts:2865) is only ever called on the CVD group and the viewport toolbar -- never here. The
// picker uses NATIVE <input type="radio"> with a shared name, so arrow-key navigation and roving
// tabindex come from the browser. These tests assert the resulting behaviour, not the mechanism.
//
// Two facts about the real widget that these tests are built on, both verified rather than assumed:
//
//   1. The radios are SR-ONLY (_rail.scss:79 -- clip-path: inset(50%), 1px box). They are focusable
//      but not clickable, so the user-facing affordance is the chip <label>. Playwright's .check()
//      cannot act on them; clicking the label is both the honest path and the working one.
//   2. store.local.theme defaults to "" (store.ts:161), so on a FRESH load no radio is checked and
//      the summary reads "(no theme)" -- even though test-bench's config declares default: light.
//      The picker reflects shell state, not the project's default theme.

import { test, expect } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

const list = ".theme-picker-list";
const radios = `${list} input.theme-radio`;

async function openPicker(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    document.querySelector<HTMLDetailsElement>("details.theme-picker")!.open = true;
  });
  await expect(page.locator(list)).toBeVisible();
}

test.describe("Nav Rail — theme picker", () => {
  const chip = (name: string) => `${list} label[aria-label="${name}"]`;

  test("fresh load: the picker shows the theme actually in effect", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);

    await expect(page.locator(radios)).not.toHaveCount(0);

    // The preview is ALWAYS themed: with no ?theme= the server falls back to its configured default
    // (routes.ts:303-311), so the body carries data-theme="light". The picker used to read
    // "(no theme)" with nothing checked, describing shell state while claiming to describe the
    // document. It now reports what the user is looking at.
    await expect(page.locator(".theme-picker-current-name")).toHaveText("light");
    await expect(page.locator(`${radios}:checked`)).toHaveValue("light");
  });

  test("the picker's readout matches the rendered preview body", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);

    // THE invariant that was broken. Verified on the rendered DOM, not on stored state: whatever
    // the picker claims must equal the data-theme the preview document is actually using.
    const shown = await page.locator(".theme-picker-current-name").textContent();
    await expect(page.frameLocator("#preview-frame").locator("body"))
      .toHaveAttribute("data-theme", shown!.trim());
  });

  test("clicking a chip selects that theme and applies it to the preview", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);

    await page.click(chip("brand-blue"));

    await expect(page.locator(`${radios}:checked`)).toHaveValue("brand-blue");
    await expect(page.locator(".theme-picker-current-name")).toHaveText("brand-blue");
    // Verified on the rendered preview document, not on stored state.
    await expect(page.frameLocator("#preview-frame").locator("body"))
      .toHaveAttribute("data-theme", "brand-blue");
  });

  test("arrow keys move the selection and apply it (native radiogroup behaviour)", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);

    const values = await page.locator(radios).evaluateAll(
      (els) => els.map((e) => (e as HTMLInputElement).value),
    );
    expect(values.length).toBeGreaterThan(1);

    await page.click(chip(values[0]!));
    await expect(page.locator(".theme-picker-current-name")).toHaveText(values[0]!);

    // The sr-only input is focusable even though it is not clickable.
    await page.locator(`${radios}[value="${values[0]}"]`).focus();
    await page.keyboard.press("ArrowDown");

    await expect(page.locator(`${radios}:checked`)).toHaveValue(values[1]!);
    await expect(page.locator(".theme-picker-current-name")).toHaveText(values[1]!);
    await expect(page.frameLocator("#preview-frame").locator("body"))
      .toHaveAttribute("data-theme", values[1]!);
  });

  test("the readout announces the hovered theme, then restores the active one", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);

    await page.click(chip("brand-blue"));
    await expect(page.locator(".theme-picker-readout")).toHaveText("brand-blue");

    await page.hover(chip("brand-red"));
    await expect(page.locator(".theme-picker-readout")).toHaveText("brand-red");

    // Leaving restores the ACTIVE theme, not the last hovered one -- aria-live must not lie.
    await page.hover(".theme-picker-summary");
    await expect(page.locator(".theme-picker-readout")).toHaveText("brand-blue");
  });

  test("each chip is labelled, so the swatch is not the only affordance", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);

    const labels = page.locator(`${list} label.theme-swatch-chip`);
    const count = await labels.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await expect(labels.nth(i)).toHaveAttribute("aria-label", /.+/);
    }
  });

  // #212: keyboard focus sits on the visually hidden radio, so the ring is drawn on its chip from the radio's
  // :focus-visible. Arrow keys move the choice (native radios), and the ring moves with it.
  test("keyboard: Tab into the chips shows a focus ring on the focused chip", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);
    await page.focus(".theme-picker-summary");
    await page.keyboard.press("Tab");
    const focused = page.locator(`${radios}:focus`);
    await expect(focused).toHaveCount(1);
    const ring = (radio: import("@playwright/test").Locator) => radio.evaluate(el => {
      const chip = el.nextElementSibling as HTMLElement;
      const cs = getComputedStyle(chip);
      return { matches: el.matches(":focus-visible"), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
    });
    const first = await ring(focused);
    expect(first.matches).toBe(true);
    expect(first.style).toBe("solid");
    expect(first.width).toBeGreaterThanOrEqual(2);

    await page.keyboard.press("ArrowRight");
    const next = await ring(page.locator(`${radios}:focus`));
    expect(next.matches).toBe(true);
    expect(next.style).toBe("solid");
  });

  // Stefan, 1.0: swatches win. A theme with swatch colours of its own shows them, whatever color-scheme it declares
  // (test-bench's teams-dark: a dark brand theme). A theme without swatches shows "ABC" in the pair its color-scheme
  // declares (light; system, fixed below), and one with neither keeps the hatching. test-bench has no swatch-less Dark
  // theme and no theme with neither, so two are added to the list the picker reads: "night" (dark) and "plain".
  test("swatches win; a theme without them shows ABC in its declared pair, one with neither the hatching", async ({ page }) => {
    await page.route("**/api/themes", async route => {
      const res = await route.fetch();
      const themes = await res.json() as Array<Record<string, unknown>>;
      const empty = { "--bodyBackground": null, "--themePrimary": null, "--accent": null };
      themes.push({ name: "night", tokens: empty, scheme: "dark" }, { name: "plain", tokens: empty });
      await route.fulfill({ response: res, json: themes });
    });
    await page.emulateMedia({ colorScheme: "light" });
    await gotoComponent(page, "atoms/button");
    await openPicker(page);
    const chip = (name: string) => page.locator(`.theme-swatch-chip[data-theme="${name}"]`);
    // A dark brand theme keeps its swatches.
    await expect(chip("teams-dark").locator(".theme-swatch-strip .theme-swatch-band:not(.theme-swatch-undefined)")).toHaveCount(3);
    await expect(chip("teams-dark").locator(".theme-abc")).toHaveCount(0);
    await expect(chip("brand-blue").locator(".theme-abc")).toHaveCount(0);
    // Without swatches: ABC in the declared pair.
    await expect(chip("light").locator(".theme-abc")).toHaveAttribute("data-scheme", "light");
    await expect(chip("night").locator(".theme-abc")).toHaveAttribute("data-scheme", "dark");
    await expect(chip("system").locator(".theme-abc")).toHaveAttribute("data-scheme", "system");
    await expect(chip("light").locator(".theme-swatch-undefined")).toHaveCount(0);
    // Neither: the hatching of slots it doesn't define.
    await expect(chip("plain").locator(".theme-abc")).toHaveCount(0);
    await expect(chip("plain").locator(".theme-swatch-undefined")).toHaveCount(3);
    // The "ABC" is decoration; the theme's name is the accessible label.
    await expect(chip("light").locator(".theme-abc")).toHaveAttribute("aria-hidden", "true");
    await expect(chip("light")).toHaveAttribute("aria-label", "light");
    await expect(chip("system")).toHaveAttribute("aria-label", "system (light)");
    // Text contrast 4.5:1 or more on both pairs (the frame's ink on its surface, pinned per chip).
    for (const name of ["light", "night"]) {
      const ratio = await chip(name).locator(".theme-abc").evaluate(el => {
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        const rgb = (c: string) => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
        const lum = (c: number[]) => { const [r, g, b] = c.slice(0, 3).map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
        const cs = getComputedStyle(el);
        const [a, b] = [lum(rgb(cs.color)), lum(rgb(cs.backgroundColor))];
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      expect(ratio, name).toBeGreaterThanOrEqual(4.5);
    }
  });

  // The picker is decoupled from the rail's Colours choice: a System theme's NAME says what the preview resolves to,
  // whatever Colours is set to (its chip is fixed, below).
  for (const [system, colours] of [["light", "dark"], ["dark", "light"]] as const) {
    test(`Colours ${colours} with the system ${system}: the System theme reads "system (${system})"`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: system });
      await gotoComponent(page, "atoms/button");
      await page.click(`.rail-scheme-option[for="pd-scheme-${colours}"]`);
      await openPicker(page);
      await expect(page.locator('.theme-swatch-chip[data-theme="system"]')).toHaveAttribute("aria-label", `system (${system})`);
    });
  }

  // Stefan, 1.0: the System chip is fixed, not resolving: the light pair with a small dark corner (about a quarter of
  // the chip), "ABC" clear of it, under either system setting and any Colours choice.
  test("the System chip is fixed: the light pair with a dark corner, the text clear of it", async ({ page }) => {
    for (const system of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: system });
      await gotoComponent(page, "atoms/button");
      await openPicker(page);
      const m = await page.locator('.theme-swatch-chip[data-theme="system"] .theme-abc').evaluate(el => {
        const surface = (scheme: string) => {
          const probe = document.createElement("div");
          probe.style.cssText = `color-scheme:${scheme};background:var(--pd-surface)`;
          document.body.appendChild(probe);
          const c = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return c;
        };
        const chip = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el.querySelector(".theme-abc-text")!);
        const text = range.getBoundingClientRect();
        return {
          ground: getComputedStyle(el).backgroundColor, light: surface("light"),
          corner: getComputedStyle(el.querySelector(".theme-abc-corner")!).backgroundColor, dark: surface("dark"),
          // The text box's bottom-right corner, in the chip's own 0..1 coordinates: the diagonal runs (1, 0.3)-(0.3, 1).
          reach: (text.right - chip.left) / chip.width + (text.bottom - chip.top) / chip.height,
        };
      });
      expect(m.ground, system).toBe(m.light);
      expect(m.corner, system).toBe(m.dark);
      expect(m.reach, system).toBeLessThan(1.3);
    }
  });

  test("at 100% text the six chips fit one row, and swatch and ABC chips are the same height", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openPicker(page);
    const boxes = await page.locator(`${list} .theme-swatch-chip`).evaluateAll(ls => ls.map(l => l.getBoundingClientRect()).map(r => ({ top: r.top, height: r.height })));
    expect(boxes.length).toBe(6);
    expect(new Set(boxes.map(b => Math.round(b.top))).size).toBe(1);
    expect(new Set(boxes.map(b => Math.round(b.height * 10) / 10)).size).toBe(1);
    // Both kinds have the same hairline edge, the --pd-border-rest token.
    for (const sel of [".theme-swatch-strip", ".theme-abc"]) {
      await expect(page.locator(`${list} ${sel}`).first()).toHaveCSS("border-top-style", "solid");
    }
  });

  test("the closed row shows the chosen theme's chip and name, upright; the System name follows the system live", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await gotoComponent(page, "atoms/button");
    await openPicker(page);
    await page.click('.theme-swatch-chip[data-theme="system"]');
    await expect(page.locator(".theme-picker-swatch .theme-abc")).toHaveAttribute("data-scheme", "system");
    await expect(page.locator(".theme-picker-current-name")).toHaveText("system (light)");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator(".theme-picker-current-name")).toHaveText("system (dark)");
    for (const sel of [".theme-picker-current-name", ".theme-picker-readout"]) {
      await expect(page.locator(sel)).toHaveCSS("font-style", "normal");
    }
  });
});
