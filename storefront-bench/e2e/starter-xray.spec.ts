// X-ray on the real starter (site.xray): what `pd init --with-site` writes, with X-ray on and a page that has the hard
// cases, built and opened in Chromium. Small parts side by side, a placed part right under a part the layout includes,
// and parts on a photo. The skin's switch shows only with scripting; pressing it frames and names every part, with no
// label over another, at 900px and 390px, in light and in dark; pressing it again takes the overlay away. A page
// without the skin's switch gets the core's. With the browser's text size at 200%, at 390px and 1280px, no label
// covers another, none is cut off and the page doesn't scroll sideways; every label link is reached by keyboard and
// shows its focus. Parts side by side with the same id share one label; no label covers a small part's lines; on
// and off, the switch looks clearly different. Escape turns it off and the focus goes back to the switch, after an open
// dialog or popover has had it; it stays on from page to page in the session, and works where storage is refused.
//
// The text size is the browser's own font-size setting, as in starter-search.spec.ts: a fresh profile whose Preferences
// hold `webkit.webprefs.default_font_size`, opened in the full Chromium build; the headless shell ignores it.
import { test, expect, chromium, type Browser, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "@pattern-dump/core";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { save } from "../../test-support/save.js";

test.setTimeout(180_000);
const repo = fileURLToPath(new URL("../../", import.meta.url));
const cli = join(repo, "packages", "cli", "dist", "index.js");

/** The page with the hard cases: its layout includes four chips side by side, a note and a banner with two badges on a
 *  photo (badge says xray: true, so it is marked inside the banner); the page places a note right under the layout's. */
const FIXTURE: Record<string, string> = {
  "src/patterns/components/chip/chip.hbs": `<span class="chip">{{text}}</span>\n`,
  "src/patterns/components/chip/chip.json": `{ "text": "Tag" }\n`,
  "src/styles/components/chip.scss": `.chip { display: inline-block; padding: 0 0.25rem; border: 1px solid currentColor; }\n`,
  "src/patterns/components/banner/banner.hbs": `<div class="banner">{{> components-badge text="On a photo" }} {{> components-badge text="Here too" }}</div>\n`,
  "src/styles/components/banner.scss": `.banner { display: flex; flex-wrap: wrap; gap: 3rem; padding: 4rem 2rem; background: url("/assets/cable-cars.jpg") center / cover; }\n`,
  "src/patterns/components/badge/badge.hbs": `<span class="badge">{{text}}</span>\n`,
  "src/patterns/components/badge/badge.md": `---\ntitle: Badge\nxray: true\n---\n\nA word on a picture.\n`,
  "src/styles/components/badge.scss": `.badge { padding: 1.5rem 2rem; color: #fff; font-weight: 700; }\n`,
  "src/patterns/layouts/xray-check/xray-check.hbs": `{{#> partials-document }}
<article class="page">
  <h1 class="page-title">{{title}}</h1>
  <p>{{> components-chip text="A" }} {{> components-chip text="B" }} {{> components-chip text="C" }} {{> components-chip text="D" }}</p>
  {{> components-note heading="Included by the layout" text="<p>The layout includes this note.</p>" }}
  <div class="page-body">{{{body}}}</div>
  {{> components-banner }}
</article>
{{/partials-document}}
`,
  "src/patterns/layouts/xray-check/xray-check.json": `{ "title": "X-ray check" }\n`,
  "src/patterns/layouts/xray-check/xray-check.schema.json": JSON.stringify({ type: "object", required: ["title"],
    properties: { title: { type: "string", description: "The page's heading" } } }),
  "pages/xray.md": `---\ntitle: X-ray check\nlayout: xray-check\n---\n\n<pd-components-note heading="Placed by the page">\n`
    + `Right under the note the layout includes.\n</pd-components-note>\n\nSome text after it.\n`,
};
/** The marked parts of the page: four chips, two notes, the banner and its two badges. */
const PARTS = ["components/chip", "components/chip", "components/chip", "components/chip", "components/note", "components/note",
  "components/banner", "components/badge", "components/badge"];
/** Their labels, as a screen reader reads them: parts side by side with the same id share one. */
const LABELS = ["components/chip, 4 times", "components/note", "components/note", "components/banner", "components/badge, 2 times"];
/** The small parts, whose four sides no label may cover. */
const SMALL = '[data-pd-xray="components/chip"], [data-pd-xray="components/badge"]';

let tmp = "";
let site = "";
test.beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-starter-xray-"));
  const root = join(tmp, "site");
  execFileSync(process.execPath, [cli, "init", root, "--with-site", "-y", "--no-install", "--no-git", "--pd-source", "0.0.0",
    "--name", "xray-check", "--brand", "Xray Check"], { encoding: "utf8" });
  // The config imports the distributable, which isn't installed here: the repository's config package instead.
  const configFile = join(root, "pattern-dump.config.ts");
  const configPkg = fileURLToPath(import.meta.resolve("@pattern-dump/config"));
  await save(configFile, (await readFile(configFile, "utf8")).replace(`from "pattern-dump"`, `from ${JSON.stringify(configPkg)}`)
    .replace(`lang: "en",`, `lang: "en",\n    xray: true,`));
  for (const [rel, body] of Object.entries(FIXTURE)) await save(join(root, rel), body);
  await copyFile(join(repo, "storefront-bench", "src", "assets", "images", "cable-cars.jpg"), join(root, "assets", "cable-cars.jpg"));
  const config = await loadConfig(root);
  await buildStaticSite(config, root, { outDir: join(root, "dist"), pdVersion: "0.0.0-test" });
  site = resolve(root, config.site!.outDir);
});
test.afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5 }); });

/** A page of the built site at http://site.localhost/, with `edit` applied to each HTML file served. */
async function open(browser: Browser, opts: { width?: number; colorScheme?: "light" | "dark"; javaScriptEnabled?: boolean;
  edit?: (html: string) => string; init?: () => void } = {}): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: opts.width ?? 900, height: 900 }, colorScheme: opts.colorScheme ?? "light",
    javaScriptEnabled: opts.javaScriptEnabled ?? true });
  await context.route("http://site.localhost/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const file = join(site, path.endsWith("/") ? `${path}index.html` : path);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    if (!file.endsWith(".html") || !opts.edit) return route.fulfill({ path: file });
    return route.fulfill({ contentType: "text/html", body: opts.edit(await readFile(file, "utf8")) });
  });
  const page = await context.newPage();
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto("http://site.localhost/xray/");
  return page;
}

/** The page at the reader's text size (`fontSize` in px; 32 is 200%): a fresh Chromium profile with that setting. */
async function openAtTextSize(fontSize: number, width: number, colorScheme: "light" | "dark"): Promise<Page> {
  const profile = await mkdtemp(join(tmp, "profile-"));
  await save(join(profile, "Default", "Preferences"), JSON.stringify({ webkit: { webprefs: { default_font_size: fontSize } } }));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", viewport: { width, height: 900 }, colorScheme, reducedMotion: "reduce",
  });
  await context.route("http://site.localhost/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const file = join(site, path.endsWith("/") ? `${path}index.html` : path);
    await (existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: "" }));
  });
  const page = context.pages()[0] ?? await context.newPage();
  await page.goto("http://site.localhost/xray/");
  return page;
}

/** The labels the overlay drew: the id they name, their text as read (without what is aria-hidden), link and box. */
const labels = (page: Page) => page.locator("[data-pd-xray-layer] .pd-xray-label").evaluateAll(els => els.map(l => {
  const r = l.getBoundingClientRect();
  const heard = [...l.childNodes].filter(n => !(n instanceof Element && n.getAttribute("aria-hidden") === "true"))
    .map(n => n.textContent).join("");
  return { id: heard.replace(/,.*/, ""), text: heard, href: l.getAttribute("href"), x: r.left, y: r.top, right: r.right, bottom: r.bottom };
}));

/** How many labels lie over a line of a small part (its box grown by the frame's outer line). */
const overSmallParts = (page: Page, drawn: { x: number; y: number; right: number; bottom: number }[]) =>
  page.locator(SMALL).evaluateAll((parts, boxes) => {
    const out = 1;
    let n = 0;
    for (const p of parts) {
      const r = p.getBoundingClientRect();
      for (const b of boxes) if (b.x < r.right + out && r.left - out < b.right && b.y < r.bottom + out && r.top - out < b.bottom) n++;
    }
    return n;
  }, drawn);

/** A switch's look: its text and ground as painted, as [r, g, b]. */
const look = (button: Locator) => button.evaluate(b => {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const rgb = (c: string): number[] => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
  const s = getComputedStyle(b);
  return { text: rgb(s.color), ground: rgb(s.backgroundColor) };
});
const ratio = (a: number[], b: number[]): number => {
  const lum = (c: number[]): number => { const [r, g, bl] = c.map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!; };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
};

/** Presses the switch and checks that on looks clearly unlike off: the ground changes by 3:1 or more, and the text
 *  stays 4.5:1 on it in both states. */
async function pressAndCompare(button: Locator): Promise<void> {
  await expect(button).toHaveAttribute("aria-pressed", "false");
  const off = await look(button);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await button.blur();
  const on = await look(button);
  expect(ratio(off.ground, on.ground), "the ground, off against on").toBeGreaterThanOrEqual(3);
  expect(ratio(off.text, off.ground), "off").toBeGreaterThanOrEqual(4.5);
  expect(ratio(on.text, on.ground), "on").toBeGreaterThanOrEqual(4.5);
}

/** WCAG contrast of the overlay's colours, read as the browser paints them: the label's text on its plate, and the
 *  frame's two lines against grounds from black to white and across the hues, where one of them must stand out 3:1. */
const contrasts = (page: Page) => page.evaluate(() => {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const rgb = (c: string): number[] => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
  const lum = (c: number[]): number => { const [r, g, b] = c.map(v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  const ratio = (a: number[], b: number[]): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
  const label = getComputedStyle(document.querySelector(".pd-xray-label")!);
  const frame = getComputedStyle(document.querySelector(".pd-xray-frame")!);
  const edge = rgb(frame.borderTopColor), companion = rgb(frame.outlineColor);
  const grounds: number[][] = [];
  for (let v = 0; v <= 255; v += 5) grounds.push([v, v, v]);
  for (let h = 0; h < 360; h += 10) for (const l of [25, 50, 75]) { ctx.fillStyle = `hsl(${h} 100% ${l}%)`; grounds.push(rgb(ctx.fillStyle)); }
  return { text: ratio(rgb(label.color), rgb(label.backgroundColor)), frame: Math.min(...grounds.map(g => Math.max(ratio(edge, g), ratio(companion, g)))) };
});

const overlapping = (boxes: { x: number; y: number; right: number; bottom: number }[]): number => {
  let n = 0;
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) if (a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom) n++;
  return n;
};

test.describe("X-ray on the starter", () => {
  test("the build writes the overlay, and the skin's switch shows only with scripting", async ({ browser }) => {
    expect(existsSync(join(site, "_pd", "xray.js"))).toBe(true);
    const off = await open(browser, { javaScriptEnabled: false });
    await expect(off.locator("[data-pd-xray-switch]")).toBeHidden();
    await off.context().close();
    const on = await open(browser);
    const button = on.getByRole("button", { name: "X-ray" });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    // Nothing of the overlay is loaded before the first press.
    expect(await on.evaluate(() => performance.getEntriesByType("resource").some(e => e.name.includes("/_pd/xray.js")))).toBe(false);
    await on.context().close();
  });

  for (const colorScheme of ["light", "dark"] as const) for (const width of [900, 390]) {
    test(`frames and names every part, no label over another, at ${width}px in ${colorScheme}`, async ({ browser }) => {
      const page = await open(browser, { width, colorScheme });
      const button = page.getByRole("button", { name: "X-ray" });
      await pressAndCompare(button);
      await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
      const drawn = await labels(page);
      expect(drawn.map(l => l.text).sort()).toEqual([...LABELS].sort());
      expect(overlapping(drawn)).toBe(0);
      expect(await overSmallParts(page, drawn), "labels over a small part's lines").toBe(0);
      await expect(page.getByRole("link", { name: "components/chip, 4 times", exact: true })).toHaveCount(1);
      for (const l of drawn) {
        expect(l.href).toBe(`/workbench/${l.id}/`);
        expect(l.x).toBeGreaterThanOrEqual(0);
        expect(l.right).toBeLessThanOrEqual(width);
      }
      const c = await contrasts(page);
      expect(c.text).toBeGreaterThanOrEqual(4.5);
      expect(c.frame).toBeGreaterThanOrEqual(3);
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator("[data-pd-xray-layer]")).toHaveCount(0);
      await page.context().close();
    });
  }

  for (const width of [390, 1280]) {
    test(`at 200% text size and ${width}px, no label covers another, none is cut off, nothing scrolls sideways`, async () => {
      for (const colorScheme of ["light", "dark"] as const) {
        const page = await openAtTextSize(32, width, colorScheme);
        try {
          expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");
          const before = await page.evaluate(() => document.documentElement.scrollWidth);
          expect(before, `${colorScheme}: sideways scroll without X-ray`).toBeLessThanOrEqual(width);
          await page.getByRole("button", { name: "X-ray" }).click();
          await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
          // The overlay redraws on the next frame after a resize or the fonts; let it settle.
          await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          const drawn = await labels(page);
          expect(drawn.map(l => l.text).sort(), colorScheme).toEqual([...LABELS].sort());
          expect(overlapping(drawn), colorScheme).toBe(0);
          expect(await overSmallParts(page, drawn), `${colorScheme}: labels over a small part's lines`).toBe(0);
          const page_ = await page.evaluate(() => ({
            view: document.documentElement.clientWidth,
            scroll: document.documentElement.scrollWidth,
            // A label's text that its own box cuts off.
            clipped: [...document.querySelectorAll<HTMLElement>(".pd-xray-label")].filter(l => l.scrollWidth > l.clientWidth).length,
          }));
          expect(page_.scroll, `${colorScheme}: sideways scroll`).toBeLessThanOrEqual(page_.view);
          expect(page_.clipped, colorScheme).toBe(0);
          for (const l of drawn) {
            expect(l.x, `${colorScheme} ${l.text}`).toBeGreaterThanOrEqual(0);
            expect(l.right, `${colorScheme} ${l.text}`).toBeLessThanOrEqual(page_.view);
            expect(l.y + await page.evaluate(() => scrollY), `${colorScheme} ${l.text}`).toBeGreaterThanOrEqual(0);
          }
        } finally {
          await page.context().close();
        }
      }
    });
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`every label link is reached by keyboard and shows its focus, in ${colorScheme}`, async ({ browser }) => {
      const page = await open(browser, { colorScheme });
      const button = page.getByRole("button", { name: "X-ray" });
      await button.focus();
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
      const reached: string[] = [];
      for (let i = 0; i < 60 && reached.length < LABELS.length; i++) {
        await page.keyboard.press("Tab");
        const focus = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el?.matches("[data-pd-xray-layer] a.pd-xray-label")) return null;
          const s = getComputedStyle(el);
          const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
          const rgb = (c: string): number[] => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
          const lum = (c: number[]): number => { const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
          const ratio = (a: number[], b: number[]): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
          const ground = getComputedStyle(document.body).backgroundColor;
          const heard = [...el.childNodes].filter(n => !(n instanceof Element && n.getAttribute("aria-hidden") === "true"))
            .map(n => n.textContent).join("").replace(/,.*/, "");
          return { text: heard, visible: el.matches(":focus-visible"), style: s.outlineStyle,
            width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset),
            contrast: ratio(rgb(s.outlineColor), rgb(ground === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.documentElement).backgroundColor : ground)) };
        });
        if (!focus) { expect(reached, "the labels come one after another").toHaveLength(0); continue; }
        expect(focus.visible, focus.text).toBe(true);
        expect(focus.style, focus.text).toBe("solid");
        expect(focus.width, focus.text).toBeGreaterThanOrEqual(2);
        expect(focus.offset, focus.text).toBeGreaterThan(0);
        expect(focus.contrast, focus.text).toBeGreaterThanOrEqual(3);
        reached.push(focus.text);
      }
      expect(reached.sort()).toEqual(LABELS.map(l => l.replace(/,.*/, "")).sort());
      await page.context().close();
    });
  }

  test("Escape turns it off and puts the focus back on the switch; an open dialog or popover gets Escape first", async ({ browser }) => {
    const page = await open(browser);
    const button = page.getByRole("button", { name: "X-ray" });
    await button.click();
    await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
    // A dialog and a popover of the page's own, each closed by its Escape while X-ray stays on.
    await page.evaluate(() => {
      const dialog = document.createElement("dialog");
      dialog.innerHTML = `<button type="button">In the dialog</button>`;
      const popover = document.createElement("div");
      popover.setAttribute("popover", "");
      popover.innerHTML = `<button type="button">In the popover</button>`;
      document.body.append(dialog, popover);
    });
    await page.evaluate(() => document.querySelector("dialog")!.showModal());
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).not.toHaveAttribute("open");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => document.querySelector<HTMLElement>("[popover]")!.showPopover());
    await page.getByRole("button", { name: "In the popover" }).focus();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.querySelector("[popover]")!.matches(":popover-open"))).toBe(false);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
    // Now X-ray's: from a label, Escape takes the overlay away and the focus goes to the switch.
    await page.locator("[data-pd-xray-layer] a.pd-xray-label").first().focus();
    await page.keyboard.press("Escape");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-pd-xray-layer]")).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.context().close();
  });

  test("it stays on for the session: the next page opens with it on, and loads the overlay right away", async ({ browser }) => {
    const page = await open(browser);
    const button = page.getByRole("button", { name: "X-ray" });
    await button.click();
    await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
    // Another page, then back: on both, X-ray is on without a press.
    await page.goto("http://site.localhost/");
    await expect(page.getByRole("button", { name: "X-ray" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType("resource").some(e => e.name.includes("/_pd/xray.js")))).toBe(true);
    await expect(page.locator("[data-pd-xray-layer]")).toHaveCount(1);
    await page.goto("http://site.localhost/xray/");
    await expect(page.getByRole("button", { name: "X-ray" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
    // Off again, and it stays off: the next page loads none of the overlay.
    await page.getByRole("button", { name: "X-ray" }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "X-ray" })).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-pd-xray-layer]")).toHaveCount(0);
    expect(await page.evaluate(() => performance.getEntriesByType("resource").some(e => e.name.includes("/_pd/xray.js")))).toBe(false);
    await page.context().close();
  });

  test("where the page may not use sessionStorage, the switch still works, for that page", async ({ browser }) => {
    const page = await open(browser, { init: () => {
      Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("The operation is insecure.", "SecurityError"); } });
    } });
    const button = page.getByRole("button", { name: "X-ray" });
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
    await page.keyboard.press("Escape");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await expect(page.getByRole("button", { name: "X-ray" })).toHaveAttribute("aria-pressed", "false");
    await page.context().close();
  });

  test("a page without the skin's switch gets the core's, in the window's corner", async ({ browser }) => {
    for (const colorScheme of ["light", "dark"] as const) {
      const page = await open(browser, { colorScheme, edit: html => html.replace(/<button[^>]*data-pd-xray-switch[^>]*>X-ray<\/button>/, "") });
      const button = page.locator("[data-pd-xray-core]");
      await expect(button).toBeVisible();
      expect(await button.evaluate(b => getComputedStyle(b).position)).toBe("fixed");
      await pressAndCompare(button);
      await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
      await page.context().close();
    }
  });
});
