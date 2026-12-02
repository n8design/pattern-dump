// The workbench frame (Nav Rail, Inspector, dock, Console) follows the system setting; the previews keep their own
// scheme (--pd-preview-scheme). Under each scheme, the colours as painted: text at 4.5:1 or more on its ground,
// control edges and focus/active outlines at 3:1 or more (WCAG 1.4.3, 1.4.11). Values: docs/development/palette.md.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

type Pair = { name: string; fg: string; ground: string; opacity: number };

/** Each pair's contrast as painted: on a 1×1 canvas, the ground first, then the colour over it with its alpha and the
 *  element's opacity; the read-back sRGB of both gives the WCAG 2 ratio. Any CSS colour (oklch(), color-mix(), …). */
async function contrasts(page: Page, pairs: Pair[]): Promise<Record<string, number>> {
  return page.evaluate((list) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (ground: string, fg?: string, alpha = 1): number[] => {
      ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = ground; ctx.fillRect(0, 0, 1, 1);
      if (fg) { ctx.globalAlpha = alpha; ctx.fillStyle = fg; ctx.fillRect(0, 0, 1, 1); }
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const out: Record<string, number> = {};
    for (const p of list) {
      const a = lum(paint(p.ground, p.fg, p.opacity)), b = lum(paint(p.ground));
      out[p.name] = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }
    return out;
  }, pairs);
}

/** A colour of an element, its ground and its opacity. Text sits on the nearest painted background from the element
 *  itself (a button paints its own), and so does an outline drawn inside it (a negative offset); an edge or any
 *  other outline sits on the one from its parent. */
async function onGround(page: Page, name: string, selector: string, property: string): Promise<Pair> {
  return page.locator(selector).first().evaluate((el, [n, prop]) => {
    const inside = prop === "color" || (prop === "outline-color" && parseFloat(getComputedStyle(el).outlineOffset) < 0);
    const transparent = (c: string) => c === "transparent" || /^rgba\(.*,\s*0\)$/.test(c);
    let ground = "";
    for (let e: Element | null = inside ? el : el.parentElement; e && !ground; e = e.parentElement) {
      const bg = getComputedStyle(e).backgroundColor;
      if (!transparent(bg)) ground = bg;
    }
    let opacity = 1;
    for (let e: Element | null = el; e; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
    return { name: n!, fg: getComputedStyle(el).getPropertyValue(prop!), ground, opacity };
  }, [name, property] as const);
}

/** A token's value as a colour, resolved on the root. */
async function token(page: Page, name: string): Promise<string> {
  return page.evaluate((t) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${t})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`workbench frame, ${colorScheme} system setting`, () => {
    test.use({ colorScheme });

    test("the frame follows the system setting; the previews keep their own scheme", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const s = await page.evaluate(() => {
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        ctx.fillStyle = getComputedStyle(document.body).backgroundColor; ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return {
          root: getComputedStyle(document.documentElement).colorScheme,
          bodyIsDark: (r! + g! + b!) / 3 < 128,
          frame: getComputedStyle(document.getElementById("preview-frame")!).colorScheme,
          fullpage: getComputedStyle(document.getElementById("fullpage-frame")!).colorScheme,
          // The Docs tab's live example and a gallery tile, as their markup is built (markdown.ts, galleries.ts).
          docExample: (() => {
            const probe = document.createElement("div");
            probe.className = "doc-example";
            document.querySelector(".panel-content")!.appendChild(probe);
            const v = getComputedStyle(probe).colorScheme;
            probe.remove();
            return v;
          })(),
          galleryTile: (() => {
            const item = document.createElement("div");
            item.className = "gallery-item";
            const tile = item.appendChild(document.createElement("iframe"));
            document.querySelector(".stage-view")!.appendChild(item);
            const v = getComputedStyle(tile).colorScheme;
            item.remove();
            return v;
          })(),
          previewScheme: getComputedStyle(document.documentElement).getPropertyValue("--pd-preview-scheme").trim(),
        };
      });
      expect(s.root).toBe("light dark");
      expect(s.bodyIsDark).toBe(colorScheme === "dark");
      expect(s.previewScheme).toBe("light");
      expect(s.frame).toBe(s.previewScheme);
      expect(s.docExample).toBe(s.previewScheme);
      expect(s.galleryTile).toBe(s.previewScheme);
      expect(s.fullpage).toBe(s.previewScheme);
      // Why this checks the frame element's color-scheme and not what the document inside it sees: a browser takes an
      // embedded document's prefers-color-scheme from its frame's used color-scheme, so the pin above keeps the preview
      // light. Checked on 2026-12-02: Stefan, in real Chrome 158 on macOS without emulation, both ways (macOS dark, a
      // frame pinned light reads light; macOS light, a frame pinned dark reads dark: the 1.1 switcher's mechanism).
      // Firefox and WebKit were checked under Playwright's dark colorScheme, for the light pin only: a frame pinned
      // light reads light. This test can't show it in Chromium: there Playwright's colorScheme (DevTools' emulated
      // media) is forced into every frame, so the preview's matchMedia reads the emulated value, not the pin.
    });

    test("text is 4.5:1 or more on its ground", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const surface = await token(page, "--pd-surface");
      const pairs: Pair[] = [];
      const tok = async (name: string, fg: string) => pairs.push({ name, fg: await token(page, fg), ground: surface, opacity: 1 });
      await tok("--pd-ink", "--pd-ink");
      await tok("--pd-ink-muted", "--pd-ink-muted");
      await tok("--pd-link", "--pd-link");
      await tok("--pd-link-hover", "--pd-link-hover");
      await tok("--pd-accent (as text)", "--pd-accent");
      pairs.push({ name: "--pd-accent-ink on --pd-accent", fg: await token(page, "--pd-accent-ink"), ground: await token(page, "--pd-accent"), opacity: 1 });
      // Rendered elements whose colour isn't a plain token use.
      pairs.push(await onGround(page, "variant bar caption", ".variant-bar", "color"));
      pairs.push(await onGround(page, "dock facet", "#dock-facet-data", "color"));
      pairs.push(await onGround(page, "dock copy button", ".dock-copy-btn", "color"));
      pairs.push(await onGround(page, "CVD type, unchecked", '.cvd-type-btn[aria-checked="false"]', "color"));
      pairs.push(await onGround(page, "CVD type, checked", '.cvd-type-btn[aria-checked="true"]', "color"));
      await page.click("#dock-tab-diagnostics");
      pairs.push(await onGround(page, "run rendered checks", ".pd-run-rendered", "color"));
      const r = await contrasts(page, pairs);
      for (const [name, ratio] of Object.entries(r)) expect(ratio, `${name}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    });

    test("control edges and focus/active outlines are 3:1 or more on their ground", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const surface = await token(page, "--pd-surface");
      const pairs: Pair[] = [
        { name: "--pd-border-control", fg: await token(page, "--pd-border-control"), ground: surface, opacity: 1 },
        { name: "--pd-border-active (focus, active, drag)", fg: await token(page, "--pd-border-active"), ground: surface, opacity: 1 },
        { name: "--pd-accent (focus ring, state edge)", fg: await token(page, "--pd-accent"), ground: surface, opacity: 1 },
      ];
      // Not --pd-warning: a mark beside a line that carries its meaning in words, 2.39:1 in light by the palette's
      // own choice (docs/development/palette.md).
      // The control edges as rendered, so a control that drifts back to a decorative token fails here.
      pairs.push(await onGround(page, "variant select edge", ".variant-select", "border-top-color"));
      pairs.push(await onGround(page, "dock copy button edge", ".dock-copy-btn", "border-top-color"));
      pairs.push(await onGround(page, "CVD type edge, unchecked", '.cvd-type-btn[aria-checked="false"]', "border-top-color"));
      pairs.push(await onGround(page, "CVD type edge, checked", '.cvd-type-btn[aria-checked="true"]', "border-top-color"));
      await page.click("#dock-tab-diagnostics");
      pairs.push(await onGround(page, "run rendered checks edge", ".pd-run-rendered", "border-top-color"));
      // The Stage frame's focus outline: drawn inside the frame (outline-offset -1px), on its Canvas.
      await page.locator("#preview-frame").evaluate((f) => f.classList.add("frame-focused"));
      pairs.push(await onGround(page, "preview frame focus outline", "#preview-frame", "outline-color"));
      const r = await contrasts(page, pairs);
      for (const [name, ratio] of Object.entries(r)) expect(ratio, `${name}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
    });
  });
}
