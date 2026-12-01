// The starter's search page on a phone at a large text size (#167): what `pd init --with-site` writes, built, and its
// search form measured at 390px with the browser's text size at 100% and 200%, in light and in dark. The form and
// everything in it end inside the screen, and the page has no sideways scroll.
//
// The text size is the browser's own font-size setting, as a reader sets it: a fresh profile whose Preferences hold
// `webkit.webprefs.default_font_size`, opened in the full Chromium build (`channel: "chromium"`), as in the dev-ui's
// text-size spec. Playwright's headless shell ignores that preference.
import { test, expect, chromium, type BrowserContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "@pattern-dump/core";
import { buildStaticSite, loadProjectPagefind } from "@pattern-dump/dev-server";
import { save } from "../../test-support/save.js";

test.setTimeout(180_000);
const repo = fileURLToPath(new URL("../../", import.meta.url));
const cli = join(repo, "packages", "cli", "dist", "index.js");
const WIDTH = 390;

let tmp = "";
let site = "";
test.beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-starter-search-"));
  const root = join(tmp, "site");
  execFileSync(process.execPath, [cli, "init", root, "--with-site", "-y", "--no-install", "--no-git", "--pd-source", "0.0.0",
    "--name", "starter-check", "--brand", "Starter Check"], { encoding: "utf8" });
  // The config imports the distributable, which isn't installed here: the repository's config package instead.
  const configFile = join(root, "pattern-dump.config.ts");
  const configPkg = fileURLToPath(import.meta.resolve("@pattern-dump/config"));
  await save(configFile, (await readFile(configFile, "utf8")).replace(`from "pattern-dump"`, `from ${JSON.stringify(configPkg)}`));
  const config = await loadConfig(root);
  await buildStaticSite(config, root, {
    outDir: join(root, "dist"), pdVersion: "0.0.0-test", loadPagefind: () => loadProjectPagefind(repo),
  });
  // Where the starter's config writes the website (site.outDir).
  site = resolve(root, config.site!.outDir);
  expect(existsSync(join(site, "search", "index.html"))).toBe(true);
});
test.afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

/** A fresh Chromium profile with the reader's text size, serving the built site at http://site.localhost/. */
async function open(fontSize: number, colorScheme: "light" | "dark"): Promise<BrowserContext> {
  const profile = await mkdtemp(join(tmp, "profile-"));
  await save(join(profile, "Default", "Preferences"), JSON.stringify({ webkit: { webprefs: { default_font_size: fontSize } } }));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", viewport: { width: WIDTH, height: 844 }, colorScheme, reducedMotion: "reduce",
  });
  await context.route("http://site.localhost/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const file = join(site, path.endsWith("/") ? `${path}index.html` : path);
    await (existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: "" }));
  });
  return context;
}

/** The search page's measures in one color scheme: the root font size, the page's ground, and the right edges. */
async function measure(fontSize: number, colorScheme: "light" | "dark") {
  const context = await open(fontSize, colorScheme);
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto("http://site.localhost/search/");
    // The section list, which the search script adds to the form once the index is loaded, is measured too.
    await page.locator("#search-section").waitFor();
    return await page.evaluate(() => {
      const right = (s: string) => document.querySelector(s)!.getBoundingClientRect().right;
      return {
        rootFont: getComputedStyle(document.documentElement).fontSize,
        background: getComputedStyle(document.body).backgroundColor,
        scrollWidth: document.documentElement.scrollWidth,
        form: right(".search-form"),
        parts: Object.fromEntries([".search-label", ".search-row", ".search-input", ".search-button", ".search-section"].map(s => [s, right(s)])),
      };
    });
  } finally {
    await context.close();
  }
}

test.describe("the starter's search form at 390px", () => {
  for (const fontSize of [16, 32]) {
    test(`fits the screen with the text at ${fontSize / 16 * 100}%, in light and in dark`, async () => {
      const light = await measure(fontSize, "light");
      const dark = await measure(fontSize, "dark");
      // The dark run painted the dark theme: the starter's system theme follows the scheme.
      expect(dark.background).not.toBe(light.background);
      for (const [scheme, m] of Object.entries({ light, dark })) {
        // The preference took: the root font size is the reader's setting.
        expect(m.rootFont, scheme).toBe(`${fontSize}px`);
        expect(m.scrollWidth, scheme).toBeLessThanOrEqual(WIDTH);
        expect(m.form, scheme).toBeLessThanOrEqual(WIDTH);
        for (const [part, right] of Object.entries(m.parts)) expect(right, `${scheme} ${part}`).toBeLessThanOrEqual(m.form + 0.5);
      }
    });
  }
});
