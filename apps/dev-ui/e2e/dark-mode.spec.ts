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

/** The focus ring of the focused control (a hidden radio's is on its label): style, colour against --pd-focus, offset in
 *  px against --pd-focus-offset, and the clipping ancestors (overflow) that cut any side of it. */
async function focusRing(page: Page): Promise<{ what: string; style: string; color: string; want: string; offset: number;
  wantOffset: number; width: number; wantWidth: number; shadow: string; clips: string[] } | null> {
  return page.evaluate(() => {
    let el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || el.tagName === "IFRAME") return null;
    if (el.matches(".theme-radio, .rail-scheme-radio")) el = el.nextElementSibling as HTMLElement;
    const cs = getComputedStyle(el);
    const probe = document.createElement("span");
    probe.style.cssText = "color: var(--pd-focus); inline-size: var(--pd-focus-offset); block-size: var(--pd-focus-width); position: absolute";
    el.parentElement!.appendChild(probe);
    const want = getComputedStyle(probe).color;
    const wantOffset = probe.getBoundingClientRect().width;
    const wantWidth = probe.getBoundingClientRect().height;
    probe.remove();
    // The ring reaches past the hairline by the glow (--pd-focus-room is its full reach).
    const room = document.createElement("span");
    room.style.cssText = "inline-size: var(--pd-focus-room); position: absolute";
    el.parentElement!.appendChild(room);
    const grow = room.getBoundingClientRect().width;
    room.remove();
    const r = el.getBoundingClientRect();
    const ring = { l: r.left - grow, t: r.top - grow, r: r.right + grow, b: r.bottom + grow };
    const clips: string[] = [];
    for (let a = el.parentElement; a; a = a.parentElement) {
      const acs = getComputedStyle(a);
      if (acs.overflowX === "visible" && acs.overflowY === "visible") continue;
      const ar = a.getBoundingClientRect();
      const box = { l: ar.left + a.clientLeft, t: ar.top + a.clientTop, r: ar.left + a.clientLeft + a.clientWidth, b: ar.top + a.clientTop + a.clientHeight };
      const cut = acs.overflowX !== "visible" && (ring.l < box.l - 0.5 || ring.r > box.r + 0.5)
        || acs.overflowY !== "visible" && (ring.t < box.t - 0.5 || ring.b > box.b + 0.5);
      if (cut) clips.push(a.className || a.tagName);
    }
    return { what: String(el.className || el.tagName), style: cs.outlineStyle, color: cs.outlineColor, want,
      offset: parseFloat(cs.outlineOffset), wantOffset, width: parseFloat(cs.outlineWidth), wantWidth, shadow: cs.boxShadow, clips };
  });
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
        { name: "--pd-focus (every focus ring)", fg: await token(page, "--pd-focus"), ground: surface, opacity: 1 },
        { name: "--pd-accent (errors, Disco on)", fg: await token(page, "--pd-accent"), ground: surface, opacity: 1 },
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

    // Stefan, 1.0: every keyboard focus ring in the workbench is the ink, through one token (--pd-focus), and the
    // token reaches 3:1 on the frame's surface (the pair above). Tab through the rail, then focus the Inspector and
    // dock tabs: each focused control's ring is solid and in --pd-focus. A visually hidden radio draws its ring on the
    // label after it.
    test("every focus ring is --pd-focus, offset from its control and never cut", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const seen: string[] = [];
      const check = (r: NonNullable<Awaited<ReturnType<typeof focusRing>>>) => {
        expect(r.style, r.what).toBe("solid");
        expect(r.color, r.what).toBe(r.want);
        expect(r.offset, r.what).toBeCloseTo(r.wantOffset, 1);
        expect(r.width, r.what).toBeCloseTo(r.wantWidth, 1);
        expect(r.shadow, r.what).not.toBe("none"); // the glow
        expect(r.clips, r.what).toEqual([]);
      };
      // Two passes, the tree between them left out (it has a look of its own; the test below): from the top of the rail
      // to the tree, then from the foot's first button on through the stage and the dock.
      const pass = async (start: string, presses: number) => {
        await page.locator(start).focus();
        await page.keyboard.press("Shift+Tab");
        for (let i = 0; i < presses; i++) {
          await page.keyboard.press("Tab");
          if (await page.evaluate(() => !!document.activeElement?.closest(".sidebar-tree"))) break;
          const r = await focusRing(page);
          if (!r) continue;
          seen.push(r.what);
          check(r);
        }
      };
      await pass(".theme-picker-summary", 20);
      await pass(".panel-toggle-btn", 15);
      expect(seen.length).toBeGreaterThan(14);
      for (const sel of ['.panel-tabs [data-tab="docs"]', "#dock-tab-source"]) {
        await page.locator(sel).focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        const r = await focusRing(page);
        expect(r, sel).not.toBeNull();
        check(r!);
      }
    });

    // Stefan, 1.0 (option A): the hairline stands a strip of the ground away from its control and never touches an ink
    // fill: --pd-focus against the ink is only 1.37 / 2.68:1, so its neighbour must be the ground. Pinned on a filled
    // Interface button and the severity slider, so the ring can't move onto the control's edge.
    test("a focused filled Interface button and the CVD slider: the hairline keeps the full offset", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      if (await page.locator(".panel-toggle-btn").getAttribute("aria-expanded") !== "true") await page.click(".panel-toggle-btn");
      await expect(page.locator(".panel-toggle-btn")).toHaveAttribute("aria-expanded", "true");
      await page.locator(".dock-toggle-btn").focus();
      await page.keyboard.press("Shift+Tab");
      await expect(page.locator(".panel-toggle-btn")).toBeFocused();
      const button = await focusRing(page);
      expect(button!.style).toBe("solid");
      expect(button!.color).toBe(button!.want);
      expect(button!.offset).toBeCloseTo(button!.wantOffset, 1);
      expect(button!.width).toBeCloseTo(button!.wantWidth, 1);
      expect(button!.clips).toEqual([]);

      await page.click(".a11y-picker-summary");
      await page.click('.cvd-type-btn[data-cvd-type="achromatopsia"]');
      await page.locator('.cvd-type-btn[data-cvd-type="achromatopsia"]').focus();
      await page.keyboard.press("Tab");
      await expect(page.locator(".cvd-severity-slider")).toBeFocused();
      const slider = await focusRing(page);
      expect(slider!.style).toBe("solid");
      expect(slider!.color).toBe(slider!.want);
      expect(slider!.offset).toBeCloseTo(slider!.wantOffset, 1);
      expect(slider!.width).toBeCloseTo(slider!.wantWidth, 1);
      expect(slider!.clips).toEqual([]);
    });

    // The focus ring stays visibly different from the selected mark: on a focused selected theme chip both show, the
    // mark's inset edge and the ring's hairline and glow outside it.
    test("a focused selected theme chip keeps its selected mark and adds the focus ring", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      await page.click(".theme-picker-summary");
      await page.focus(".theme-picker-summary");
      await page.keyboard.press("Tab"); // onto the checked theme's radio
      const r = await focusRing(page);
      expect(r).not.toBeNull();
      expect(r!.shadow).toContain("inset"); // the selected mark
      // The mark, the ground strip and the glow: three layers, each "<colour> 0px 0px 0px <spread>".
      expect((r!.shadow.match(/0px 0px 0px [\d.]+px/g) ?? []).length).toBeGreaterThanOrEqual(3);
      expect(r!.style).toBe("solid");
      expect(r!.color).toBe(r!.want);
      expect(r!.offset).toBeCloseTo(r!.wantOffset, 1);
    });

    // Stefan, 1.0 (variant 1): keyboard focus in the tree is the text and a hairline underline in --pd-focus, no ring,
    // glow or tint; the outline is transparent, so forced colours still draw a ring. The ink bar marks the current item
    // only: a focused link that isn't current has none, the current one keeps it with focus.
    test("tree focus: text and underline in --pd-focus, no ring or glow, the ink bar only on the current item", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const look = (sel: string) => page.locator(sel).first().evaluate(el => {
        (document.activeElement as HTMLElement | null)?.blur(); // a mouse click may have focused it without :focus-visible
        (el as HTMLElement).focus({ focusVisible: true } as FocusOptions);
        const cs = getComputedStyle(el), bar = getComputedStyle(el, "::before");
        const probe = document.createElement("span");
        probe.style.cssText = "color: var(--pd-focus); block-size: var(--pd-focus-width); position: absolute";
        el.parentElement!.appendChild(probe);
        const want = getComputedStyle(probe).color, width = probe.getBoundingClientRect().height;
        probe.remove();
        return { focused: el.matches(":focus-visible"), color: cs.color, line: cs.textDecorationLine, lineColor: cs.textDecorationColor,
          thickness: parseFloat(cs.textDecorationThickness), outline: cs.outlineColor, outlineStyle: cs.outlineStyle,
          shadow: cs.boxShadow, bar: bar.backgroundColor, want, width };
      });
      const ink = await token(page, "--pd-ink");
      const other = await look('.sidebar-tree .tree-node[data-path="atoms/badge"] .tree-link');
      expect(other.focused).toBe(true);
      expect(other.color).toBe(other.want);
      expect(other.line).toBe("underline");
      expect(other.lineColor).toBe(other.want);
      expect(other.thickness).toBeCloseTo(other.width, 1);
      expect(other.outlineStyle).toBe("solid");
      expect(other.outline).toBe("rgba(0, 0, 0, 0)");
      expect(other.shadow).toBe("none");
      expect(other.bar).toBe("rgba(0, 0, 0, 0)"); // no ink bar on a focused link that isn't current
      const current = await look('.sidebar-tree .tree-link[aria-current="page"]');
      expect(current.color).toBe(current.want);
      expect(current.bar).toBe(ink); // the current item keeps its bar with focus
      // A collapsed folder head over the current page: its trail ink gives way to the focus colour.
      const head = '.sidebar-tree .tree-node[data-path="atoms"] > .tree-folder-row summary.tree-folder';
      await page.locator(head).click();
      await expect(page.locator('.sidebar-tree .tree-node[data-path="atoms"] > .tree-folder-row details')).not.toHaveAttribute("open");
      const collapsed = await look(head);
      expect(collapsed.color).toBe(collapsed.want);
      expect(collapsed.line).toBe("underline");
    });

    test("tree focus in forced colours: the transparent outline is drawn as a ring", async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, forcedColors: "active" });
      const page = await context.newPage();
      try {
        await gotoComponent(page, "atoms/button");
        const r = await page.locator('.sidebar-tree .tree-node[data-path="atoms/badge"] .tree-link').first().evaluate(el => {
          (el as HTMLElement).focus({ focusVisible: true } as FocusOptions);
          const cs = getComputedStyle(el);
          return { style: cs.outlineStyle, colour: cs.outlineColor, width: parseFloat(cs.outlineWidth) };
        });
        expect(r.style).toBe("solid");
        expect(r.colour).not.toBe("rgba(0, 0, 0, 0)");
        expect(r.width).toBeGreaterThan(0);
      } finally {
        await context.close();
      }
    });

    // Stefan, 1.0 (option B): the preview frame's focus ring. In Fit and full layout the frame fills its scrolling
    // container, so the ring sits inside its edge in two tones (the --pd-focus hairline, the workbench's ground just
    // inside it), no offset, no glow; the preview keeps its size and Fit readout. A preset size keeps the outside ring
    // with its glow. Either way it is solid, in the token as the workbench's scheme resolves it, and never cut.
    test("the preview frame's focus ring: inside in Fit and full layout, outside at a preset size, never cut", async ({ page }) => {
      const ring = () => page.locator("#preview-frame").evaluate(f => {
        f.classList.add("frame-focused");
        const cs = getComputedStyle(f);
        const probe = (prop: string) => {
          const s = document.createElement("span");
          s.style.cssText = `position:absolute;${prop}`;
          document.querySelector(".stage-view")!.appendChild(s);
          const cs2 = getComputedStyle(s);
          const v = { color: cs2.color, width: s.getBoundingClientRect().width };
          s.remove();
          return v;
        };
        const focus = probe("color: var(--pd-focus)").color;
        const room = probe("inline-size: var(--pd-focus-room)").width;
        const offset = parseFloat(cs.outlineOffset), width = parseFloat(cs.outlineWidth);
        const grow = offset < 0 ? 0 : room; // inside: the frame's own box; outside: the full reach with the glow
        const r = f.getBoundingClientRect();
        const ringBox = { l: r.left - grow, t: r.top - grow, r: r.right + grow, b: r.bottom + grow };
        // Cut means outside what an ancestor can show. A box that clips shows its client box; a scroll container shows
        // all it can scroll to (its scroll extent), and what it scrolls can't be cut by the boxes around it, so the
        // walk stops there. (#182: measured against the visible box, a frame wider than the stage always counted as cut.)
        const clips: string[] = [];
        let scroller: { right: number; name: string } | null = null;
        for (let a = f.parentElement; a; a = a.parentElement) {
          const acs = getComputedStyle(a);
          if (acs.overflowX === "visible" && acs.overflowY === "visible") continue;
          const ar = a.getBoundingClientRect();
          const scrolls = /auto|scroll/.test(acs.overflowX + acs.overflowY);
          const l = ar.left + a.clientLeft - (scrolls ? a.scrollLeft : 0), t = ar.top + a.clientTop - (scrolls ? a.scrollTop : 0);
          const box = scrolls
            ? { l, t, r: l + a.scrollWidth, b: t + a.scrollHeight }
            : { l, t, r: l + a.clientWidth, b: t + a.clientHeight };
          if (ringBox.l < box.l - 0.5 || ringBox.r > box.r + 0.5 || ringBox.t < box.t - 0.5 || ringBox.b > box.b + 0.5) clips.push(String(a.className || a.tagName));
          if (scrolls) { scroller = { right: ar.left + a.clientLeft + a.clientWidth, name: String(a.className || a.tagName) }; break; }
        }
        return { style: cs.outlineStyle, color: cs.outlineColor, focus, offset, width, shadow: cs.boxShadow, clips, ringRight: ringBox.r, scroller };
      });
      const readout = () => page.locator(".vp-readout").textContent();
      /** The readout once it has settled: the preview measures itself after load, so read until two reads agree. */
      const settled = async () => {
        let last = await readout();
        for (let i = 0; i < 20; i++) {
          await page.waitForTimeout(150);
          const now = await readout();
          if (now === last) return now;
          last = now;
        }
        return last;
      };

      // Fit (the default): inside, two tones, the readout unchanged by focus.
      await gotoComponent(page, "atoms/button");
      await expect(page.locator("#preview-frame")).toHaveClass(/vp-fit/);
      const before = await settled();
      const fit = await ring();
      expect(fit.style).toBe("solid");
      expect(fit.color).toBe(fit.focus);
      expect(fit.offset).toBeCloseTo(-fit.width, 1);
      expect(fit.shadow).toContain("inset");
      expect(fit.clips).toEqual([]);
      expect(await settled()).toBe(before);

      // Full layout: the same inside ring.
      await gotoComponent(page, "layouts/article-shell");
      await expect(page.locator(".stage-view")).toHaveAttribute("data-layout", "full");
      const full = await ring();
      expect(full.color).toBe(full.focus);
      expect(full.offset).toBeCloseTo(-full.width, 1);
      expect(full.shadow).toContain("inset");
      expect(full.clips).toEqual([]);

      // A preset size: the outside ring with its glow, room around the frame.
      await gotoComponent(page, "atoms/button");
      await page.click('[data-vp="tablet"]');
      await expect(page.locator("#preview-frame")).not.toHaveClass(/vp-fit/);
      const preset = await ring();
      expect(preset.color).toBe(preset.focus);
      expect(preset.offset).toBeGreaterThan(0);
      expect(preset.shadow).not.toContain("inset");
      expect(preset.shadow).not.toBe("none");
      expect(preset.clips).toEqual([]);

      // Wider than the stage (tablet's 800px in a 640px stage), the preview scrolls: at its right end the ring's right
      // edge, glow included, is in view.
      await page.locator(".single-preview").evaluate(el => { el.scrollLeft = el.scrollWidth; });
      const scrolled = await ring();
      expect(scrolled.scroller?.name).toContain("single-preview");
      expect(scrolled.ringRight).toBeLessThanOrEqual(scrolled.scroller!.right + 0.5);
      expect(scrolled.clips).toEqual([]);
    });
  });
}
