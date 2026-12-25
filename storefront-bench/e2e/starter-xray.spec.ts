// X-ray on the real starter (site.xray): what `pd init --with-site` writes, with X-ray on and a page that has the hard
// cases, built and opened in Chromium. Small parts side by side, a placed part right under a part the layout includes,
// and parts on a photo. The skin's switch shows only with scripting; pressing it frames and names every part, with no
// label over another, at 900px and 390px, in light and in dark; pressing it again takes the overlay away. A page
// without the skin's switch gets the core's.
import { test, expect, type Browser, type Page } from "@playwright/test";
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
  "src/styles/components/banner.scss": `.banner { display: flex; gap: 3rem; padding: 4rem 2rem; background: url("/assets/cable-cars.jpg") center / cover; }\n`,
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
test.afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

/** A page of the built site at http://site.localhost/, with `edit` applied to each HTML file served. */
async function open(browser: Browser, opts: { width?: number; colorScheme?: "light" | "dark"; javaScriptEnabled?: boolean;
  edit?: (html: string) => string } = {}): Promise<Page> {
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
  await page.goto("http://site.localhost/xray/");
  return page;
}

/** The labels the overlay drew: their text, link and box. */
const labels = (page: Page) => page.locator("[data-pd-xray-layer] .pd-xray-label").evaluateAll(els => els.map(l => {
  const r = l.getBoundingClientRect();
  return { text: l.textContent, href: l.getAttribute("href"), x: r.left, y: r.top, right: r.right, bottom: r.bottom };
}));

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
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
      const drawn = await labels(page);
      expect(drawn.map(l => l.text).sort()).toEqual([...PARTS].sort());
      expect(overlapping(drawn)).toBe(0);
      for (const l of drawn) {
        expect(l.href).toBe(`/workbench/${l.text}/`);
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

  test("a page without the skin's switch gets the core's, in the window's corner", async ({ browser }) => {
    const page = await open(browser, { edit: html => html.replace(/<button[^>]*data-pd-xray-switch[^>]*>X-ray<\/button>/, "") });
    const button = page.locator("[data-pd-xray-core]");
    await expect(button).toBeVisible();
    expect(await button.evaluate(b => getComputedStyle(b).position)).toBe("fixed");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".pd-xray-frame")).toHaveCount(PARTS.length);
    await page.context().close();
  });
});
