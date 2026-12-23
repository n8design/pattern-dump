// `pd build --browser` (step 6c): the storefront's site pages in Chromium, after the default gates and before anything
// is written, served straight from the build's own server (nothing on disk yet, no port of its own). Two viewports,
// 1000×720 at 1x and 390×844 at 2x. On each page:
//
//   - axe with the rules that need a rendered page (@pattern-dump/a11y's browser tier: contrast, one main landmark,
//     one h1 and the rest jsdom can't decide), severities as in the default gate: a critical or serious WCAG finding
//     is an error (contrast among them), the rest warnings;
//   - every image with variants (`img[srcset]`), brought into view so a lazy one loads, against its rendered box:
//     too large when a smaller variant would have covered the box × the pixel ratio, too small when it doesn't cover
//     it and a larger variant exists. Warnings: they depend on the layout.
//   - on a site published under a path: every request the page makes to the site's own host outside that path is an
//     error. The base-path pass puts the path in front of every reference in the markup and CSS, so such a request
//     comes from a script that builds its URL itself (it can read <meta name="pd-base-path">).
//   - with search (search.ts): the index, served from memory at _pd/search/. On the first page with a search field
//     (input[type=search]), at each viewport, a word of an indexed page's title is typed and submitted: the page must
//     load a result (a fragment of the index) within 5 s, and is checked with axe again showing it. Once per viewport:
//     the search component is the skin's, the same on every page. A request under _pd/search/ the index doesn't have
//     is an error.
//
// Playwright is the project's own (`npm install --save-dev playwright`); Pattern Dump does not depend on it. Without
// it, or without its Chromium, the build stops with a named error before anything is built.
import { createRequire } from "node:module";
import { cwd, join } from "@pattern-dump/contracts/path";
import { projectCommands } from "@pattern-dump/contracts/package-manager";
import { pathToFileURL } from "node:url";
import { axeScript, pageRuleTiers, severityOf } from "@pattern-dump/a11y";
import { SEARCH_PATH } from "./search.js";

/** A page's search field. */
const FIELD = `input[type="search"]`;
const typeOf = (path: string): string => path.endsWith(".js") ? "text/javascript" : path.endsWith(".json") ? "application/json"
  : "application/octet-stream";

/** The part of Playwright this uses. */
export interface PlaywrightModule {
  chromium: { launch(options?: { headless?: boolean; args?: string[] }): Promise<PwBrowser> };
}
/** The part of a Playwright browser this uses. Whoever launches it closes it. */
export interface PwBrowser {
  newContext(o: { viewport: { width: number; height: number }; deviceScaleFactor: number; reducedMotion?: "reduce" }): Promise<PwContext>;
  close(): Promise<void>;
}
export interface PwContext {
  route(url: string, handler: (route: PwRoute) => Promise<void>): Promise<void>;
  newPage(): Promise<PwPage>;
  close(): Promise<void>;
}
export interface PwRoute { request(): { url(): string }; fulfill(o: { status: number; headers?: Record<string, string>; body: Buffer }): Promise<void>; abort(): Promise<void> }
export interface PwPage {
  goto(url: string, o?: { waitUntil?: "load" }): Promise<unknown>;
  screenshot(o: { type: "png"; fullPage?: boolean; clip?: { x: number; y: number; width: number; height: number };
    animations?: "disabled"; caret?: "hide"; scale?: "css" }): Promise<Buffer>;
  fill(selector: string, value: string): Promise<void>;
  press(selector: string, key: string): Promise<void>;
  waitForTimeout(ms: number): Promise<void>;
  addScriptTag(o: { content: string }): Promise<unknown>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
}

/** Playwright couldn't be loaded, or its Chromium launched: what to install. */
export class BrowserUnavailableError extends Error {}

/** What to install for Playwright in the project in `root`, with its package manager. */
const install = (root: string): string => {
  const pm = projectCommands(root);
  return `${pm.addDev("playwright")}, then ${pm.exec("playwright install chromium")}`;
};

/** The project's Playwright: `playwright`, else `@playwright/test`, resolved from the project's root. `command` names
 *  who needs it, in the message when there is none. */
export async function loadProjectPlaywright(root: string, command = "pd build --browser"): Promise<PlaywrightModule> {
  const require = createRequire(join(root, "package.json"));
  for (const name of ["playwright", "@playwright/test"]) {
    let resolved: string;
    try { resolved = require.resolve(name); } catch { continue; }
    const mod = await import(pathToFileURL(resolved).href) as Partial<PlaywrightModule> & { default?: Partial<PlaywrightModule> };
    const chromium = mod.chromium ?? mod.default?.chromium;
    if (chromium) return { chromium };
  }
  throw new BrowserUnavailableError(`${command} needs Playwright in this project: ${install(root)}`);
}

/** Chromium from `playwright`, headless; `command` names who asked, in the message when it won't start, with what to
 *  install in the project in `root`. */
export async function launchChromium(playwright: PlaywrightModule, command = "pd build --browser", args?: string[], root = cwd()): Promise<PwBrowser> {
  try {
    return await playwright.chromium.launch({ headless: true, ...(args ? { args } : {}) });
  } catch (e) {
    throw new BrowserUnavailableError(`${command} couldn't start Chromium (${(e instanceof Error ? e.message : String(e)).split("\n")[0]}): ${install(root)}`);
  }
}

export const VIEWPORTS = [
  { name: "1000×720", viewport: { width: 1000, height: 720 }, dpr: 1 },
  { name: "390×844", viewport: { width: 390, height: 844 }, dpr: 2 },
] as const;

export interface BrowserCheckResult {
  /** Stop the build: one line per finding, with the page and the viewports it was found at. */
  errors: string[];
  /** Accessibility warnings, one line per finding. */
  a11yWarnings: string[];
  /** Image size warnings, one line per image. */
  images: string[];
}

interface AxeViolation { id: string; impact?: string | null; tags: string[]; help: string; helpUrl: string; nodes: Array<{ target: unknown[] }> }
interface ImageSeen { src: string; sizes: string; box: number; chosen: number | null; candidates: number[] }

/** The browser checks over `pages` (site paths), each fetched through `get` (the build's server, as the crawl fetches
 *  it, by site path), in `browser` (launchChromium), which stays open: the caller closes it. `basePath`: the path the
 *  site is published under; pages are opened under it, as served. */
export async function runBrowserChecks(o: {
  pages: readonly string[];
  get: (url: string) => Promise<Response>;
  browser: PwBrowser;
  basePath?: string;
  /** The site's search index, by path under _pd/search/, and a word to search for that finds a page. */
  search?: { files: ReadonlyMap<string, Uint8Array>; word: string };
}): Promise<BrowserCheckResult> {
  const base = o.basePath ?? "/";
  const { browser } = o;
  const origin = "http://site.invalid";
  const axe = axeScript();
  // Keyed by what was found, with the viewports it was found at.
  const found = new Map<string, { kind: "error" | "a11y" | "image"; text: string; at: string[] }>();
  const note = (kind: "error" | "a11y" | "image", key: string, text: string, at: string) => {
    const f = found.get(key) ?? { kind, text, at: [] };
    f.at.push(at);
    found.set(key, f);
  };
  /** The page being checked: the requests it makes are named by it. */
  let current = "";
  /** The results the pages loaded from the search index (its fragments). */
  let fragments = 0;
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.dpr });
    // The site from the build's server; anything else (another host) is not fetched.
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) { await route.abort(); return; }
      const searchAt = `${base}${SEARCH_PATH.slice(1)}`;
      if (o.search && url.pathname.startsWith(searchAt)) {
        const file = o.search.files.get(url.pathname.slice(searchAt.length));
        if (file === undefined) {
          const text = `${current}: a request to ${url.pathname} is under ${searchAt}, and the search index has no such file`;
          note("error", text, text, vp.name);
          await route.fulfill({ status: 404, body: Buffer.from("") });
          return;
        }
        if (url.pathname.startsWith(`${searchAt}fragment/`)) fragments++;
        await route.fulfill({ status: 200, headers: { "content-type": typeOf(url.pathname) }, body: Buffer.from(file) });
        return;
      }
      if (!url.pathname.startsWith(base)) {
        // The browser's own favicon request is not the page's.
        if (url.pathname !== "/favicon.ico") {
          const text = `${current}: a request to ${url.pathname}${url.search} is outside ${base}, the path the site is published under `
            + `(site.url): a script that builds this URL needs the site's path, which <meta name="pd-base-path"> names`;
          note("error", `outside ${text}`, text, vp.name);
        }
        await route.fulfill({ status: 404, body: Buffer.from("") });
        return;
      }
      const res = await o.get(`/${url.pathname.slice(base.length)}${url.search}`);
      const headers: Record<string, string> = {};
      const type = res.headers.get("content-type");
      if (type) headers["content-type"] = type;
      await route.fulfill({ status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) });
    });
    const page = await context.newPage();
    let searched = false;
    for (const path of o.pages) {
      current = path;
      await page.goto(`${origin}${base}${path.slice(1)}`, { waitUntil: "load" });
      await page.addScriptTag({ content: axe });
      const runAxe = async (state: string) => {
        const violations = await page.evaluate(async (rules: string[]) => {
          const r = await (window as unknown as { axe: { run(c: unknown, o: unknown): Promise<{ violations: unknown[] }> } }).axe
            .run(document, { runOnly: { type: "rule", values: rules }, resultTypes: ["violations"], iframes: false });
          return r.violations;
        }, pageRuleTiers.browser) as AxeViolation[];
        for (const v of violations) {
          const where = v.nodes.map(n => n.target.map(String).join(" ")).join(", ");
          const text = `${path}${state}: ${v.id} (${v.impact ?? "minor"}): ${v.help}, on ${where} (${v.helpUrl})`;
          note(severityOf(v.impact, v.tags) === "error" ? "error" : "a11y", `a11y ${text}`, text, vp.name);
        }
      };
      await runAxe("");
      // Each image with variants, in view (a lazy one loads), then its chosen candidate against its box.
      const images = await page.evaluate(async () => {
        const seen: ImageSeen[] = [];
        for (const img of Array.from(document.querySelectorAll<HTMLImageElement>("img[srcset]"))) {
          img.scrollIntoView({ block: "center", inline: "center" });
          if (!img.complete || img.naturalWidth === 0) {
            await new Promise<void>(resolve => {
              const done = () => resolve();
              img.addEventListener("load", done, { once: true });
              img.addEventListener("error", done, { once: true });
              setTimeout(done, 5000);
            });
          }
          const candidates = img.srcset.split(",").map(c => c.trim().split(/\s+/)).map(([u, d]) => ({ url: new URL(u!, location.href).href, w: parseInt(d ?? "", 10) }));
          const chosen = candidates.find(c => c.url === img.currentSrc);
          seen.push({ src: img.getAttribute("src") ?? "", sizes: img.sizes, box: img.getBoundingClientRect().width,
            chosen: chosen && !Number.isNaN(chosen.w) ? chosen.w : null, candidates: candidates.map(c => c.w).filter(w => !Number.isNaN(w)) });
        }
        return seen;
      }, undefined) as ImageSeen[];
      // The search field, used (its images are read already): a word that finds a page, submitted, must load a result.
      if (o.search && !searched && await page.evaluate((field: string) => document.querySelector(field) !== null, FIELD)) {
        searched = true;
        const before = fragments;
        await page.fill(FIELD, o.search.word);
        await page.press(FIELD, "Enter");
        for (let waited = 0; fragments === before && waited < 5000; waited += 100) await page.waitForTimeout(100);
        if (fragments === before) {
          const text = `${path}: searching for "${o.search.word}" in its search field (${FIELD}) showed no result within 5 s, `
            + `though the index has a page with it: the search component loads ${SEARCH_PATH}pagefind.js under the site's path `
            + `(<meta name="pd-base-path">) and shows each result's data()`;
          note("error", text, text, vp.name);
        } else {
          await page.addScriptTag({ content: axe });
          await runAxe(` (showing the results for "${o.search.word}")`);
        }
      }
      for (const img of images) {
        if (img.chosen === null || img.box === 0) continue;
        const need = Math.round(img.box * vp.dpr);
        const covering = img.candidates.filter(w => w >= need).sort((a, b) => a - b)[0];
        const written = img.src.replace(/\?v=[0-9a-f]+$/, "");
        // Named by its site path.
        const src = base !== "/" && written.startsWith(base) ? `/${written.slice(base.length)}` : written;
        // An image with variants is named by its asset (/_pd/images/images/harbour.<key>.<width>.webp → images/harbour).
        const asset = /^\/_pd\/images\/(.+)\.[0-9a-f]{10}\.\d+\.webp$/.exec(src)?.[1];
        const what = asset ? `the image ${asset}` : `<img src="${src}">`;
        const box = `is laid out ${Math.round(img.box)} px wide (${need} px at ${vp.dpr}x)`;
        if (covering !== undefined && img.chosen > covering) {
          note("image", `image ${path} ${src} large`, `${path}: ${what} ${box} but takes the ${img.chosen}w variant `
            + `where ${covering}w would do: its sizes, "${img.sizes}", says it is wider than it is`, vp.name);
        } else if (img.chosen < need && img.candidates.some(w => w > img.chosen!)) {
          note("image", `image ${path} ${src} small`, `${path}: ${what} ${box} but takes the ${img.chosen}w variant, `
            + `which is too small: its sizes, "${img.sizes}", says it is narrower than it is`, vp.name);
        }
      }
    }
    await context.close();
  }
  const lines = (kind: string) => [...found.values()].filter(f => f.kind === kind).map(f => `${f.text} (at ${f.at.join(" and ")})`);
  return { errors: lines("error"), a11yWarnings: lines("a11y"), images: lines("image") };
}
