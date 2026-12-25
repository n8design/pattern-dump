// Runtime validation of a loaded config. The types above only check a .ts config in the author's
// editor: a .json config is never type-checked, and a .ts one is transpiled without a type check.
// Without this, a typo (`"style"` for `"styles"`) surfaces as "Cannot read properties of
// undefined" from whichever reader touches the key first.

import { relative, resolve, sep } from "@pattern-dump/contracts/path";
import { DATE_OPTIONS, GENERATOR_SETTINGS, SKIPPABLE_CHECKS, type PatternDumpConfig, type PatternDumpConfigInput } from "./index.js";

type Rule =
  | "string" | "strings" | "string-or-strings" | "boolean" | "tokens-file" | "theme-titles" | "global-scripts"
  | { values: readonly string[]; unsupported?: readonly string[] }
  | { keys: Shape; required?: readonly string[] }
  | "packages" | "logo" | "workbench-url" | "site-url" | "lang" | "asset-path" | "color-token" | "host" | "inset" | "plain-object" | "hbs-file"
  | "quality" | "effort" | "date-format" | "count" | "per-page" | "feed-path" | "feeds" | "categories" | "tags" | "term-pages" | "skip-checks" | "component-id" | "mounts" | "kiosk" | "kiosk-sections" | "site-pages" | "heading-offset" | "title-template"
  | "http-url" | "http-urls" | "authors" | "generator";
type Shape = Readonly<Record<string, Rule>>;

/** How responsive image variants are encoded: for the project, and overridden per site. */
const IMAGES: Rule = { keys: { quality: "quality", effort: "effort" } };

const SHAPE: Shape = {
  $schema: "string",
  sourceDir: "string",
  patternsDir: "string",
  outDir: "string",
  styles: {
    keys: {
      strategy: { values: ["parallel"], unsupported: ["co-located"] },
      dir: "string",
      entry: "string-or-strings",
      allowProperties: "strings",
      tokens: "tokens-file",
    },
    required: ["dir"],
  },
  themes: {
    keys: {
      dir: "string",
      default: "string",
      switch: { values: ["attribute", "stylesheet"] },
      order: "strings",
      titles: "theme-titles",
      swatch: { keys: { slots: "strings" }, required: ["slots"] },
    },
    required: ["default"],
  },
  assets: {
    keys: {
      strategy: { values: ["central"], unsupported: ["component-relative"] },
      dir: "string-or-strings",
      css: "strings",
      symbols: { keys: { currentColor: "color-token" } },
    },
  },
  scriptsDir: "string",
  globalScripts: "global-scripts",
  dataDir: "string",
  helpers: "string",
  compat: { values: ["pattern-lab-handlebars", "pattern-lab-mustache"] },
  documentBase: "strings",
  overviews: "boolean",
  shell: {
    keys: { brand: { keys: { title: "string", logo: "logo", logoAlt: "string", href: "string" } }, start: "string", inset: "inset", credit: "boolean" },
  },
  generator: "generator",
  packages: "packages",
  exclude: "strings",
  build: { keys: { outDir: "string", basePath: "string", audit: "boolean", skipChecks: "skip-checks", workbench: "boolean", graph: "boolean", index: "boolean", patternLabAddresses: "boolean" } },
  // pd dev: whether it clears the terminal's screen when it starts.
  dev: { keys: { clearScreen: "boolean" } },
  images: IMAGES,
  // The MCP server of pd dev (and pd mcp): the host name it answers on.
  mcp: { keys: { host: "host" } },
  // The website. Written `storefront` before 0.8.0; that name is a problem now (storefrontProblems).
  site: {
    keys: {
      pagesDir: "string", outDir: "string", host: "host", workbenchUrl: "workbench-url", globals: "plain-object",
      url: "site-url", lang: "lang", dates: "date-format", index: "boolean", requireDescription: "boolean", titleTemplate: "title-template", xray: "boolean", image: "asset-path", images: IMAGES, head: "hbs-file",
      categories: "categories", tags: "tags", tagPages: "term-pages", categoryPages: "term-pages", search: "boolean",
      llms: "boolean", socialImages: { keys: { component: "component-id" }, required: ["component"] },
      checks: { keys: { classes: { values: ["warning", "error", "off"] }, allowClasses: "strings", allowProperties: "strings" } },
      feeds: "feeds", mounts: "mounts", kiosk: "kiosk", pages: "site-pages",
      // Structured data (JSON-LD): the organisation behind the site, on the home page, and the authors pages name.
      organization: { keys: { name: "string", url: "http-url", logo: "asset-path", profiles: "http-urls" }, required: ["name"] },
      authors: "authors",
    },
    required: ["pagesDir", "outDir"],
  },
};

// sourceDir, patternsDir and styles are optional (withSourceDefaults): a site whose patterns and styles all come from
// pattern packages names none of them.
const REQUIRED = ["outDir"] as const;

/** A root-relative path of plain segments: "/workbench/", "/docs/workbench". Never "//…" (another host), and
 *  no "." or ".." segment (the path a browser resolves would not be the one written). */
const WORKBENCH_PATH = /^\/(?:(?!\.{1,2}(?:\/|$))[a-z0-9._~-]+\/?)+$/i;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): boolean => Array.isArray(v) && v.every(x => typeof x === "string");

/** Edit distance, for "did you mean". */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/** The closest of `known` to `key` when it is near enough to be a typo of it, else undefined. Used for
 *  "did you mean" in config problems, and by other checks that name an unknown key. */
export function suggest(key: string, known: string[]): string | undefined {
  let best: string | undefined;
  let bestD = Infinity;
  for (const k of known) {
    const d = distance(key, k);
    if (d < bestD) { best = k; bestD = d; }
  }
  if (best === undefined) return undefined;
  // Close enough to be a typo: two edits, or three when the start matches (entries → entry).
  const sameStart = key.slice(0, 3).toLowerCase() === best.slice(0, 3).toLowerCase();
  return bestD <= 2 || (bestD <= 3 && sameStart) ? best : undefined;
}

function checkObject(value: Record<string, unknown>, shape: Shape, required: readonly string[], at: string, problems: string[]): void {
  const known = Object.keys(shape);
  const unknown = Object.keys(value).filter(k => !(k in shape));
  for (const key of required) {
    if (value[key] !== undefined) continue;
    const near = unknown.find(u => suggest(u, [key]) === key);
    problems.push(near
      ? `missing required "${at}${key}" (found "${at}${near}": did you mean "${at}${key}"?)`
      : `missing required "${at}${key}"`);
  }
  for (const key of unknown) {
    const near = suggest(key, known);
    if (near && required.includes(near) && value[near] === undefined) continue; // reported above
    problems.push(`unknown key "${at}${key}"${near ? `: did you mean "${at}${near}"?` : ""}`);
  }
  for (const key of known) {
    if (value[key] !== undefined) checkValue(value[key], shape[key], `${at}${key}`, problems);
  }
}

/** Each key of `value` that isn't one of `known`: a problem, with the nearest known name. */
function unknownKeys(value: Record<string, unknown>, known: string[], at: string, problems: string[]): void {
  for (const key of Object.keys(value)) {
    if (known.includes(key)) continue;
    const near = suggest(key, known);
    problems.push(`unknown key "${at}${key}"${near ? `: did you mean "${at}${near}"?` : ""}`);
  }
}

function checkValue(value: unknown, rule: Rule, at: string, problems: string[]): void {
  const fail = (expected: string) => problems.push(`"${at}" must be ${expected}`);
  if (rule === "string") { if (typeof value !== "string") fail("a string"); return; }
  if (rule === "boolean") { if (typeof value !== "boolean") fail("true or false"); return; }
  if (rule === "generator") {
    if (!(GENERATOR_SETTINGS as readonly unknown[]).includes(value)) fail(`"version" (Pattern Dump and its version), "name" (Pattern Dump alone) or false (none)`);
    return;
  }
  if (rule === "tokens-file") {
    if (value !== false && (typeof value !== "string" || value === "")) fail(`a path to the DTCG file, such as "src/styles/design.tokens.json", or false for none`);
    return;
  }
  if (rule === "strings") { if (!isStrings(value)) fail("a list of strings"); return; }
  if (rule === "theme-titles") {
    // A theme's name for people, by its file name: each a text that isn't empty.
    if (!isObject(value) || !Object.values(value).every(t => typeof t === "string" && t.trim() !== "")) {
      fail(`an object of each theme's title by its file name, such as { dark: "Dark mode" }`);
    }
    return;
  }
  if (rule === "global-scripts") {
    // Each a script id or URL, or { src, classic } for a classic script (#358).
    const ok = Array.isArray(value) && value.every(v => typeof v === "string"
      || (isObject(v) && typeof v.src === "string" && v.src.trim() !== "" && Object.keys(v).every(k => k === "src" || k === "classic")
        && (v.classic === undefined || typeof v.classic === "boolean")));
    if (!ok) fail(`a list of script ids or URLs, each one written as { src: "legacy-menu", classic: true } to load it as a classic script`);
    return;
  }
  if (rule === "skip-checks") {
    if (!isStrings(value) || !(value as string[]).every(v => (SKIPPABLE_CHECKS as readonly string[]).includes(v))) {
      fail(`a list of the checks pd build may skip: ${SKIPPABLE_CHECKS.map(c => `"${c}"`).join(", ")}`);
    }
    return;
  }
  if (rule === "string-or-strings") {
    if (typeof value !== "string" && !isStrings(value)) fail("a string or a list of strings");
    return;
  }
  if (rule === "packages") {
    const ok = Array.isArray(value) && value.every(p =>
      typeof p === "string" || (isObject(p) && typeof p.name === "string"
        && (p.exclude === undefined || isStrings(p.exclude))
        && (p.styles === undefined || typeof p.styles === "boolean")));
    if (!ok) { fail(`a list of package names or { name, exclude, styles } objects`); return; }
    // A key an object doesn't have, such as `excludes`, did nothing; named now, with the nearest (#243).
    (value as unknown[]).forEach((p, i) => { if (isObject(p)) unknownKeys(p, ["name", "exclude", "styles"], `${at}[${i}].`, problems); });
    return;
  }
  if (rule === "logo") {
    const ok = typeof value === "string" ||
      (isObject(value) && typeof value.light === "string" && typeof value.dark === "string");
    if (!ok) { fail(`a path or { light, dark }`); return; }
    if (isObject(value)) unknownKeys(value, ["light", "dark"], `${at}.`, problems); // #243
    return;
  }
  if (rule === "workbench-url") {
    // Written into every link a static build makes to the workbench: a full address for a workbench on a
    // host of its own, or a path for one on the storefront's own host. Links are built by appending a path
    // to it, so it carries no query or fragment. "//host/" is refused: a browser reads it as another host.
    let ok = false;
    if (typeof value === "string" && WORKBENCH_PATH.test(value)) ok = true;
    else if (typeof value === "string") {
      try {
        const url = new URL(value);
        ok = /^https?:$/.test(url.protocol) && url.search === "" && url.hash === "" && !/[?#]/.test(value);
      } catch { ok = false; }
    }
    if (!ok) fail(`an absolute http(s) URL for a workbench on its own host, such as "https://workbench.example.com/", or a path for one on the site's host, such as "/workbench/"`);
    return;
  }
  if (rule === "site-url") {
    // The site's address: canonical URLs, og:url and the sitemap are this value followed by a page's route. It may
    // have a path (a site published under one, such as a GitHub project page), which is then the site's base path;
    // no query or fragment, since routes are appended to it, and no empty segment in the path.
    let ok = false;
    if (typeof value === "string") {
      try {
        const url = new URL(value);
        ok = /^https?:$/.test(url.protocol) && url.search === "" && url.hash === "" && !/[?#]/.test(value)
          && !/\/\/./.test(url.pathname);
      } catch { ok = false; }
    }
    if (!ok) fail(`the site's absolute http(s) address, with no query or fragment, such as "https://example.com/", or "https://example.github.io/project/" for a site published under a path`);
    return;
  }
  if (rule === "title-template") {
    // A page's <title>: {title} and {site} and nothing else in braces, {title} required.
    if (typeof value !== "string" || !value.includes("{title}")) {
      fail(`a text with {title} in it (and {site} for the site's title, if wanted), such as "{title} | {site}"`);
      return;
    }
    for (const m of value.matchAll(/\{([^{}]*)\}/g)) {
      if (m[1] !== "title" && m[1] !== "site") problems.push(`"${at}": ${m[0]} is not a placeholder: a title template takes {title} and {site}`);
    }
    return;
  }
  if (rule === "lang") {
    // A BCP 47 tag's shape (language, then optional script, region and variants), as <html lang> takes it.
    if (typeof value !== "string" || !/^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?(?:-(?:[a-z\d]{5,8}|\d[a-z\d]{3}))*$/i.test(value)) {
      fail(`a language tag, such as "en", "de-AT" or "zh-Hant-TW"`);
    }
    return;
  }
  if (rule === "date-format") {
    // Options of Intl.DateTimeFormat for a day. A time or a time zone is refused by name (a page's date is a day,
    // written as the day it is), and so is dateStyle with a part; Intl itself refuses a value it doesn't take.
    if (!isObject(value)) { fail(`an object of Intl.DateTimeFormat options for a day, such as { dateStyle: "long" }`); return; }
    const before = problems.length;
    const timeKeys = Object.keys(value).filter(k => TIME_OPTIONS.includes(k));
    for (const k of timeKeys) {
      problems.push(`"${at}.${k}": a page's date is a day, so site.dates takes no ${k === "timeZone" ? "time zone (the day is written as it is, wherever the site is built)" : "time"}: leave it out`);
    }
    for (const k of Object.keys(value).filter(k => !timeKeys.includes(k) && !(DATE_OPTIONS as readonly string[]).includes(k))) {
      const near = suggest(k, [...DATE_OPTIONS]);
      problems.push(`unknown key "${at}.${k}": site.dates takes ${DATE_OPTIONS.join(", ")}${near ? `: did you mean "${at}.${near}"?` : ""}`);
    }
    const parts = ["weekday", "era", "year", "month", "day"].filter(k => Object.hasOwn(value, k));
    if (value.dateStyle !== undefined && parts.length) {
      problems.push(`"${at}": dateStyle is a whole style, so it can't be set with ${parts.join(", ")}: use dateStyle alone, or the parts alone, such as { day: "numeric", month: "long", year: "numeric" }`);
    }
    if (problems.length > before) return;
    try { new Intl.DateTimeFormat(undefined, value as Intl.DateTimeFormatOptions); } catch (e) {
      problems.push(`"${at}": ${e instanceof Error ? e.message : String(e)}`);
    }
    return;
  }
  if (rule === "feeds") {
    if (typeof value === "boolean") return;
    if (!isObject(value)) { fail(`true, false, or an object of the feeds' settings, such as { author: { name: "The team" } }`); return; }
    checkObject(value, FEEDS, [], `${at}.`, problems);
    return;
  }
  if (rule === "count") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1) fail("a whole number of 1 or more, such as 20");
    return;
  }
  if (rule === "per-page") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 1000) fail("a whole number from 1 to 1000, such as 20");
    return;
  }
  if (rule === "mounts") {
    if (!Array.isArray(value)) { fail(`a list of { from, to }, such as [{ from: "../docs/tool", to: "/tool/" }]`); return; }
    value.forEach((m, i) => {
      const here = `${at}[${i}]`;
      if (!isObject(m)) { problems.push(`"${here}" must be { from, to }, such as { from: "../docs/tool", to: "/tool/" }`); return; }
      checkObject(m, MOUNT, ["from", "to"], `${here}.`, problems);
      if (typeof m.from === "string" && (m.from.trim() === "" || /^(?:\/|[a-zA-Z]:|~)/.test(m.from))) {
        problems.push(`"${here}.from" must be a folder relative to the project's root, such as "../docs/tool"`);
      }
      if (typeof m.to === "string" && !MOUNT_ROUTE.test(m.to)) {
        problems.push(`"${here}.to" must be a route that starts and ends with "/", such as "/tool/", or "/" for the site's root`);
      }
    });
    return;
  }
  if (rule === "heading-offset") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) {
      fail("a whole number from 1 to 5: how many levels the file's headings move down (1: # becomes <h2>)");
    }
    return;
  }
  if (rule === "site-pages") {
    const example = `{ from: "../core/CHANGELOG.md", route: "/changelog/core/", title: "Changelog" }`;
    if (!Array.isArray(value)) { fail(`a list of { from, route, title, layout?, headingOffset? }, such as [${example}]`); return; }
    value.forEach((p, i) => {
      const here = `${at}[${i}]`;
      if (!isObject(p)) { problems.push(`"${here}" must be { from, route, title, layout?, headingOffset? }, such as ${example}`); return; }
      checkObject(p, SITE_PAGE, ["from", "route", "title"], `${here}.`, problems);
      if (typeof p.from === "string" && (!/\.md$/.test(p.from) || /^(?:\/|[a-zA-Z]:|~)/.test(p.from))) {
        problems.push(`"${here}.from" must be a markdown file relative to the project's root, such as "../core/CHANGELOG.md"`);
      }
      if (typeof p.route === "string" && !PAGE_ROUTE.test(p.route)) {
        problems.push(`"${here}.route" must be a route below the site's root that starts and ends with "/", each segment lowercase letters, digits and hyphens, such as "/changelog/core/"`);
      }
      if (typeof p.title === "string" && p.title.trim() === "") problems.push(`"${here}.title" must be the page's title, such as "Changelog"`);
    });
    return;
  }
  if (rule === "kiosk-sections") {
    if (!Array.isArray(value)) { fail(`a list of { title, folders?, components? }, such as [{ title: "Forms", folders: ["atoms/inputs"] }]`); return; }
    value.forEach((s, i) => {
      const here = `${at}[${i}]`;
      const example = `{ title: "Forms", folders: ["atoms/inputs"], components: ["molecules/field"] }`;
      if (!isObject(s)) { problems.push(`"${here}" must be { title, folders?, components? }, such as ${example}`); return; }
      checkObject(s, KIOSK_SECTION, ["title"], `${here}.`, problems);
      if (s.folders === undefined && s.components === undefined) problems.push(`"${here}" must list folders, components or both, such as ${example}`);
    });
    return;
  }
  if (rule === "kiosk") {
    if (!isObject(value)) { fail(`{ path }, such as { path: "/components/" }`); return; }
    checkObject(value, KIOSK, ["path"], `${at}.`, problems);
    if (typeof value.path === "string" && (!MOUNT_ROUTE.test(value.path) || value.path === "/")) {
      problems.push(`"${at}.path" must be a route below the site's root that starts and ends with "/", such as "/components/"`);
    }
    for (const key of ["product", "descriptionSuffix"] as const) {
      const text = value[key];
      if (typeof text === "string" && text.trim() === "") problems.push(`"${at}.${key}" must be a text, not empty`);
    }
    if (value.slugs !== undefined) {
      if (!isObject(value.slugs)) problems.push(`"${at}.slugs" must map a component id to its slug, such as { "atoms/button": "button" }`);
      else for (const [id, slug] of Object.entries(value.slugs)) {
        if (typeof slug !== "string" || !KIOSK_SLUG.test(slug)) {
          problems.push(`"${at}.slugs.${id}" must be one URL segment of lower-case letters, digits and dashes, such as "button"`);
        }
      }
    }
    return;
  }
  if (rule === "feed-path") {
    const file = (v: unknown) => typeof v === "string" && FEED_FILE.test(v);
    const ok = file(value) || (isObject(value) && Object.keys(value).every(k => k === "atom" || k === "rss") && file(value.atom) && file(value.rss));
    if (!ok) fail(`a file name ending in .xml, such as "index.xml", or { atom, rss } for a feed in both formats, such as { atom: "feed.xml", rss: "index.xml" }`);
    return;
  }
  if (rule === "hbs-file") {
    // A template file of the project's, relative to its root; that it exists is checked when a page is built.
    if (typeof value !== "string" || !/\.hbs$/.test(value) || /^(?:\/|[a-zA-Z]:)/.test(value)) {
      fail(`a Handlebars file relative to the project's root, such as "./head.hbs"`);
    }
    return;
  }
  if (rule === "color-token") {
    // A colour token of the document base layer; that the base layer declares it is checked when a symbol uses it.
    if (typeof value !== "string" || !/^--color-[A-Za-z0-9_-]+$/.test(value)) fail(`a colour token's name, such as "--color-text"`);
    return;
  }
  if (rule === "component-id") {
    // A component's id, as the workbench names it: folders and its name, no variant; that it exists is checked when
    // the site's pages are checked.
    if (typeof value !== "string" || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(value) || /(?:^|\/)\.\.?(?:\/|$)/.test(value)) {
      fail(`a component's id, such as "components/social-image"`);
    }
    return;
  }
  if (rule === "asset-path") {
    // A file the site serves from its assets; that it exists, and its format, are checked by the storefront.
    if (typeof value !== "string" || !/^\/assets\/[^?#]+[^/?#]$/.test(value)) {
      fail(`a path to a file in the assets, such as "/assets/images/share.png"`);
    }
    return;
  }
  if (rule === "inset") {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 8) fail("a number of rem from 0 to 8, such as 1 (0 for none)");
    return;
  }
  if (rule === "quality") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 100) fail("a whole number from 1 to 100 (WebP quality)");
    return;
  }
  if (rule === "effort") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 6) fail("a whole number from 0 to 6 (WebP effort: 0 fastest, 6 smallest)");
    return;
  }
  if (rule === "http-url" || rule === "http-urls") {
    const ok = (v: unknown) => { try { return typeof v === "string" && /^https?:$/.test(new URL(v).protocol); } catch { return false; } };
    if (rule === "http-url" ? !ok(value) : !(Array.isArray(value) && value.every(ok))) {
      fail(rule === "http-url" ? `an absolute http(s) URL, such as "https://example.com/"`
        : `a list of absolute http(s) URLs, such as ["https://www.linkedin.com/company/example"]`);
    }
    return;
  }
  if (rule === "authors") {
    checkAuthors(value, at, problems);
    return;
  }
  if (rule === "categories" || rule === "tags") {
    checkTerms(value, at, problems, rule === "tags" ? TAG_WORDS : CATEGORY_WORDS);
    return;
  }
  if (rule === "term-pages") {
    if (typeof value === "boolean") return;
    if (!isObject(value)) { fail(`true, false, or { path, title }, such as { path: "topics" }`); return; }
    if (typeof value.path === "string" && !SEGMENT.test(value.path)) {
      problems.push(`"${at}.path": the pages' first URL segment, so lowercase letters, digits and hyphens only, such as "topics"`);
    }
    checkObject(value, TERM_PAGES, [], `${at}.`, problems);
    return;
  }
  if (rule === "plain-object") {
    // Its keys are checked where the patterns are known: against what the site's layouts declare.
    if (!isObject(value)) fail(`an object of the site's values, such as { title: "My site" }`);
    return;
  }
  if (rule === "host") {
    // The IPv6 loopback, written either way, is the workbench's as localhost is: said as such, not as a bad name.
    if (typeof value === "string" && IPV6_LOOPBACK.includes(value.toLowerCase())) {
      const own = at === "mcp.host" ? ["the MCP server", "mcp.localhost"] : ["the site", "live.localhost"];
      problems.push(`"${at}": "${value}" is the workbench's: give ${own[0]} a name of its own, such as "${own[1]}"`);
      return;
    }
    // Compared with the request's Host header, so a bare name: no scheme, port or path.
    if (typeof value !== "string" || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i.test(value)) {
      fail(`a host name with no scheme, port or path, such as "live.localhost"`);
    }
    return;
  }
  if ("values" in rule) {
    if (typeof value === "string" && rule.unsupported?.includes(value)) {
      problems.push(`"${at}": "${value}" is not supported yet: use ${rule.values.map(v => `"${v}"`).join(" or ")}, or leave it out`);
    } else if (typeof value !== "string" || !rule.values.includes(value)) {
      fail(rule.values.map(v => `"${v}"`).join(" or "));
    }
    return;
  }
  if (!isObject(value)) { fail("an object"); return; }
  checkObject(value, rule.keys, rule.required ?? [], `${at}.`, problems);
}

/** Options of Intl.DateTimeFormat that write a time or pick a time zone: site.dates refuses them by name. */
const TIME_OPTIONS: readonly string[] = ["timeZone", "timeStyle", "hour", "minute", "second", "dayPeriod",
  "fractionalSecondDigits", "hour12", "hourCycle", "timeZoneName"];

/** A feed's file name: one path segment, ending in .xml, not hidden. */
const FEED_FILE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*\.xml$/;
/** One of site.mounts. */
const MOUNT: Shape = { from: "string", to: "string", sitemap: "boolean" };
/** A mount's route: "/", or plain segments, each followed by "/", none of them "." or "..". */
const MOUNT_ROUTE = /^\/(?:(?!\.{1,2}\/)[A-Za-z0-9._~-]+\/)*$/;

/** One of site.pages: a markdown file outside the pages folder, published as a page at `route`. */
const SITE_PAGE: Shape = { from: "string", route: "string", title: "string", layout: "string", headingOffset: "heading-offset" };
/** A page's route below the root: segments a page's file and folder names could have (lowercase letters, digits and
 *  hyphens), each followed by "/". */
const PAGE_ROUTE = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)+$/;

/** site.kiosk; sections, slugs and the path's form are checked by the "kiosk" rule. */
const KIOSK: Shape = { path: "string", sections: "kiosk-sections", components: "strings", slugs: "plain-object", product: "string", descriptionSuffix: "string" };
/** One of site.kiosk.sections. */
const KIOSK_SECTION: Shape = { title: "string", folders: "strings", components: "strings" };
/** A component page's URL segment (site.kiosk.slugs, `slug:` in a component's .md). */
export const KIOSK_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** site.feeds as an object. */
const FEEDS: Shape = {
  format: { values: ["atom", "rss", "both"] }, content: { values: ["summary"], unsupported: ["full"] }, limit: "count",
  collections: "strings", site: "boolean", path: "feed-path", author: { keys: { name: "string", url: "string" }, required: ["name"] },
};

/** A category's or tag's key, and each old key of one: a URL segment (each gets a page of its own). */
const SEGMENT = /^[a-z0-9-]+$/;
const TERM: Shape = { label: "string", description: "string", aliases: "strings" };
/** storefront.tagPages and storefront.categoryPages as an object. */
const TERM_PAGES: Shape = { path: "string", title: "string", perPage: "per-page" };

/** How the messages name a kind of term. */
interface TermWords { one: string; example: string }
const CATEGORY_WORDS: TermWords = { one: "category", example: `{ guides: { label: "Guides" } }` };
const TAG_WORDS: TermWords = { one: "tag", example: `{ css: { label: "CSS" } }` };

/**
 * storefront.categories and storefront.tags: `{ <key>: { label, description?, aliases? } }`. An alias is an old key:
 * pages that still name it build, resolved to the term (with a note), and its old page forwards to the new one. So an
 * alias is never a key of its own, and one alias leads to one term.
 */
function checkTerms(value: unknown, at: string, problems: string[], w: TermWords): void {
  const plural = w.one === "category" ? "categories" : `${w.one}s`;
  if (!isObject(value)) {
    problems.push(`"${at}" must be an object of ${plural} by key, such as ${w.example}`);
    return;
  }
  const claimed = new Map<string, string>();
  for (const [key, category] of Object.entries(value)) {
    if (!SEGMENT.test(key)) {
      problems.push(`"${at}.${key}": a ${w.one}'s key is part of a URL, so it is lowercase letters, digits and hyphens only`);
      continue;
    }
    if (!isObject(category)) { problems.push(`"${at}.${key}" must be an object, such as { label: "${w.one === "tag" ? "CSS" : "Guides"}" }`); continue; }
    checkObject(category, TERM, ["label"], `${at}.${key}.`, problems);
    if (!isStrings(category.aliases)) continue;
    for (const alias of category.aliases as string[]) {
      if (!SEGMENT.test(alias)) {
        problems.push(`"${at}.${key}.aliases": "${alias}" is not a key: an old key is lowercase letters, digits and hyphens, as a key is`);
      } else if (Object.hasOwn(value, alias)) {
        problems.push(`"${at}.${key}.aliases": "${alias}" is a ${w.one} of its own, so it can't be an old key of "${key}"`);
      } else if (claimed.has(alias)) {
        problems.push(`"${at}.${key}.aliases": "${alias}" is an old key of "${claimed.get(alias)}" already: one old key leads to one ${w.one}`);
      } else claimed.set(alias, key);
    }
  }
}

/**
 * site.authors: `{ <key>: { name, url? } }`, the people a page names with `author: <key>`. A key is lowercase letters,
 * digits and hyphens, as a category's is.
 */
function checkAuthors(value: unknown, at: string, problems: string[]): void {
  if (!isObject(value)) {
    problems.push(`"${at}" must be an object of authors by key, such as { julie: { name: "Julie Turner" } }`);
    return;
  }
  for (const [key, author] of Object.entries(value)) {
    if (!SEGMENT.test(key)) { problems.push(`"${at}.${key}": an author's key is lowercase letters, digits and hyphens only`); continue; }
    if (!isObject(author)) { problems.push(`"${at}.${key}" must be an object, such as { name: "Julie Turner" }`); continue; }
    checkObject(author, { name: "string", url: "http-url" }, ["name"], `${at}.${key}.`, problems);
  }
}

/** A config that cannot be used, with a message written for the person editing it. The CLI prints
 *  its message alone, without a stack trace. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Checks across keys, run once every key has the right type. */
/** The host names pd dev answers to of its own: the MCP host must be none of them, nor the site's. */
const RESERVED_HOSTS = ["localhost", "127.0.0.1", "pd.localhost"]; // and the IPv6 loopback: the host rule refuses it
/** The IPv6 loopback, as a host name or in brackets: refused before the host-name rule, which neither form passes. */
const IPV6_LOOPBACK = ["::1", "[::1]"];

function checkRelations(raw: Record<string, unknown>, problems: string[]): void {
  const sf = raw.site;
  // The MCP host: a name of its own, so its requests are told apart from the workbench's and the site's.
  const mcpHost = isObject(raw.mcp) && typeof raw.mcp.host === "string" ? raw.mcp.host.toLowerCase() : undefined;
  const siteHost = isObject(sf) && typeof sf.host === "string" ? sf.host.toLowerCase() : isObject(sf) ? "live.localhost" : undefined;
  if (mcpHost !== undefined) {
    if (RESERVED_HOSTS.includes(mcpHost)) problems.push(`"mcp.host": "${mcpHost}" is the workbench's: give the MCP server a name of its own, such as "mcp.localhost"`);
    else if (mcpHost === siteHost) problems.push(`"mcp.host": "${mcpHost}" is the site's host as well: give the MCP server a name of its own, such as "mcp.localhost"`);
  }
  // The site's own host: never the workbench's names, nor the MCP server's, set or by default (#243). Checked
  // whether or not mcp is configured: the default MCP host is mcp.localhost.
  if (isObject(sf) && typeof sf.host === "string") {
    const mcp = mcpHost ?? "mcp.localhost";
    if (RESERVED_HOSTS.includes(siteHost!)) problems.push(`"site.host": "${siteHost}" is the workbench's: give the site a name of its own, such as "live.localhost"`);
    else if (siteHost === mcp && mcpHost === undefined) problems.push(`"site.host": "${siteHost}" is the MCP server's: give the site a name of its own, such as "live.localhost"`);
  }
  if (!isObject(sf)) return;
  // site.workbenchUrl reaches templates as site.workbenchUrl: a global of that name would be silently replaced.
  if (isObject(sf.globals) && Object.hasOwn(sf.globals, "workbenchUrl")) {
    problems.push(`"site.globals.workbenchUrl": templates get site.workbenchUrl from Pattern Dump (site.workbenchUrl, or pd dev's own workbench): remove this global and use site.workbenchUrl`);
  }
  checkFeeds(sf.feeds, problems);
  // Two mounts at one route: their files are checked against each other when the site is built, but one route is
  // one folder.
  if (Array.isArray(sf.mounts)) {
    const at = new Map<string, number>();
    sf.mounts.forEach((m, i) => {
      if (!isObject(m) || typeof m.to !== "string") return;
      const first = at.get(m.to);
      if (first === undefined) at.set(m.to, i);
      else problems.push(`"site.mounts[${i}].to": "${m.to}" is site.mounts[${first}]'s route too: publish each folder at a route of its own`);
    });
    // The workbench on the site's own host has its path: a mount there, or under it, would publish another
    // folder where the site's links expect the workbench.
    let wb: string | undefined;
    try {
      wb = sameHostWorkbenchPath({
        ...(typeof sf.workbenchUrl === "string" ? { workbenchUrl: sf.workbenchUrl } : {}),
        ...(typeof sf.url === "string" ? { url: sf.url } : {}),
      });
    } catch { wb = undefined; }
    if (wb !== undefined) {
      const path = wb.endsWith("/") ? wb : `${wb}/`;
      sf.mounts.forEach((m, i) => {
        if (!isObject(m) || typeof m.to !== "string" || !m.to.startsWith(path)) return;
        problems.push(`"site.mounts[${i}].to": "${m.to}" is ${m.to === path ? "" : "inside "}the workbench's path, site.workbenchUrl "${String(sf.workbenchUrl)}": `
          + `publish the mount at another route, or give the workbench another address`);
      });
    }
  }
  // Two of site.pages at one route: one route is one page.
  if (Array.isArray(sf.pages)) {
    const at = new Map<string, number>();
    sf.pages.forEach((p, i) => {
      if (!isObject(p) || typeof p.route !== "string") return;
      const first = at.get(p.route);
      if (first === undefined) at.set(p.route, i);
      else problems.push(`"site.pages[${i}].route": "${p.route}" is site.pages[${first}]'s route too: each page needs a route of its own`);
    });
  }
  // Tag pages and category pages each under a path of their own (when both are on).
  const pathOf = (v: unknown, fallback: string): string | undefined =>
    v === false ? undefined : isObject(v) && typeof v.path === "string" ? v.path : fallback;
  const tagPath = pathOf(sf.tagPages, "tags"), categoryPath = pathOf(sf.categoryPages, "categories");
  if (tagPath !== undefined && tagPath === categoryPath) {
    problems.push(`"site.tagPages.path" and "site.categoryPages.path" are both "${tagPath}": tag pages and category pages need a path each`);
  }
  // Three folders that must not share files, so they are pairwise disjoint: not the same folder, and
  // neither inside the other. Pages are markdown that is not component docs (under patternsDir the
  // watcher could not tell which an edit belongs to, and the reverse puts component docs among the
  // pages); the storefront output is emptied and written by `pd build`, so it must hold neither.
  const folders: Array<[name: string, value: unknown]> = [
    ["site.pagesDir", sf.pagesDir],
    ["patternsDir", raw.patternsDir],
    ["site.outDir", sf.outDir],
  ];
  // All are relative to the project root, so they are compared resolved against the same (any) root.
  const root = resolve(sep, "pd-root");
  const inside = (child: string, parent: string): boolean => {
    const rel = relative(parent, child);
    return rel !== "" && !rel.startsWith("..") && !rel.startsWith(sep) && !/^[a-zA-Z]:/.test(rel);
  };
  for (let i = 0; i < folders.length; i++) {
    for (let j = i + 1; j < folders.length; j++) {
      const [a, va] = folders[i], [b, vb] = folders[j];
      if (typeof va !== "string" || typeof vb !== "string") continue;
      const pa = resolve(root, va), pb = resolve(root, vb);
      const label = (name: string, value: string) => `"${name}" ("${value}")`;
      if (pa === pb) problems.push(`${label(a, va)} and ${label(b, vb)} are the same folder: each needs a folder of its own`);
      else if (inside(pa, pb)) problems.push(`${label(a, va)} is inside ${label(b, vb)}: each needs a folder of its own, outside the other`);
      else if (inside(pb, pa)) problems.push(`${label(b, vb)} is inside ${label(a, va)}: each needs a folder of its own, outside the other`);
    }
  }
}

/** site.feeds across its keys: an Atom feed's author, a path for each format, and no name another file has. */
function checkFeeds(feeds: unknown, problems: string[]): void {
  if (feeds === undefined || feeds === false) return;
  const o = isObject(feeds) ? feeds : {};
  const format = typeof o.format === "string" ? o.format : "atom";
  const author = isObject(o.author) ? o.author : undefined;
  if (format !== "rss" && (author === undefined || typeof author.name !== "string" || !author.name.trim())) {
    problems.push(`"site.feeds.author.name": an Atom feed needs an author: set site.feeds.author to { name: "<who writes the site>" }, or format: "rss"`);
  }
  if (author && typeof author.url === "string") {
    let ok: boolean;
    try { ok = /^https?:$/.test(new URL(author.url).protocol); } catch { ok = false; }
    if (!ok) problems.push(`"site.feeds.author.url" must be an absolute http(s) URL, such as "https://example.com/about/"`);
  }
  const path = o.path;
  if (typeof path === "string" && format === "both") {
    problems.push(`"site.feeds.path": the feed is written in both formats, so it needs a file name for each: { atom: "feed.xml", rss: "${path}" }`);
  } else if (isObject(path) && format !== "both") {
    problems.push(`"site.feeds.path": { atom, rss } is for a feed in both formats; with format "${format}", give one file name, such as "${String(path[format] ?? "feed.xml")}"`);
  } else if (isObject(path) && path.atom === path.rss && typeof path.atom === "string") {
    problems.push(`"site.feeds.path": the Atom and the RSS feed are both "${path.atom}": give each a name of its own`);
  }
  // The site's own files at its root, which a feed there can't be.
  for (const name of [typeof path === "string" ? path : undefined, ...(isObject(path) ? [path.atom, path.rss] : [])]) {
    if (name === "sitemap.xml") problems.push(`"site.feeds.path": "sitemap.xml" is the site's sitemap: give the feed another name`);
  }
}

/**
 * The problems of a config that still names the website `storefront`, its name before 0.8.0 (loaded with a warning
 * until 1.0): the key, then each key under it with its name under `site` (`storefront.site` is `site.globals`), or, for
 * a key `site` doesn't take, where such a value goes.
 */
function storefrontProblems(raw: Record<string, unknown>): string[] {
  if (raw["storefront"] === undefined) return [];
  const keys = isObject(raw["storefront"]) ? Object.keys(raw["storefront"]) : [];
  return ["storefront is now site: rename the key", ...keys.map(k => k === "site" ? "storefront.site is now site.globals"
    : SITE_KEYS.has(k) ? `storefront.${k} is now site.${k}`
      : `storefront.${k} is no key of site: a value every page shares goes under site.globals`)];
}

/** The keys `site` takes (SHAPE). */
const SITE_KEYS = new Set(Object.keys((SHAPE["site"] as { keys: Shape }).keys));

/** The problems with a loaded config, one line each; empty when it is valid. */
export function configProblems(raw: unknown): string[] {
  if (!isObject(raw)) return ["the config must be an object (a .ts config must `export default defineConfig({ … })`)"];
  const renamed = storefrontProblems(raw);
  if (renamed.length) return renamed;
  const problems: string[] = [];
  checkObject(raw, SHAPE, REQUIRED, "", problems);
  if (problems.length === 0) checkRelations(raw, problems);
  return problems;
}

/** A URL that other paths are appended to: exactly one trailing slash. */
const withOneTrailingSlash = (url: string): string => `${url.replace(/\/+$/, "")}/`;

/** Check a loaded config and return it typed, or throw one error listing every problem. */
/**
 * A config with its source folders filled in where it names none: `sourceDir` is "./src", and `patternsDir` and
 * `styles.dir` are its `patterns` and `styles` folders. None of them has to exist: a site whose patterns and styles
 * all come from pattern packages has none of its own. What the config names is kept as it is.
 */
export function withSourceDefaults(config: PatternDumpConfigInput): PatternDumpConfig {
  if (config.sourceDir !== undefined && config.patternsDir !== undefined && config.styles !== undefined) return config as PatternDumpConfig;
  const sourceDir = config.sourceDir ?? "./src";
  const base = sourceDir.replace(/\/+$/, "");
  return {
    ...config, sourceDir,
    patternsDir: config.patternsDir ?? `${base}/patterns`,
    styles: config.styles ?? { strategy: "parallel", dir: `${base}/styles` },
  };
}

export function validateConfig(raw: unknown, source: string): PatternDumpConfig {
  const problems = configProblems(raw);
  if (problems.length > 0) {
    throw new ConfigError(`${source}: invalid config\n${problems.map(p => `  - ${p}`).join("\n")}`);
  }
  const config = withSourceDefaults(raw as PatternDumpConfigInput);
  // Normalized here, once, so every reader gets the same form: links are `<workbenchUrl><path>`.
  // The input is never changed: a config that needs no normalizing is returned as it is, one that does
  // is returned as a copy.
  const sf = config.site;
  if (!sf) return config;
  const workbenchUrl = sf.workbenchUrl !== undefined ? withOneTrailingSlash(sf.workbenchUrl) : undefined;
  // The site URL's one form is its origin and path with one trailing slash: "https://example.com" →
  // "https://example.com/", "https://example.github.io/project" → "https://example.github.io/project/".
  const url = sf.url !== undefined ? siteUrlForm(sf.url) : undefined;
  if (workbenchUrl === sf.workbenchUrl && url === sf.url) return config;
  return { ...config, site: {
    ...sf, ...(workbenchUrl !== undefined ? { workbenchUrl } : {}), ...(url !== undefined ? { url } : {}),
  } };
}

/** A site URL in its one form: origin, then the path with exactly one trailing slash. */
function siteUrlForm(value: string): string {
  const u = new URL(value);
  return `${u.origin}${withOneTrailingSlash(u.pathname)}`;
}

/**
 * The storefront's base path: the path of `storefront.url` ("/" at the root of a host, "/project/" under a path), or
 * "/" for a site with no address. Reads a validated config, so the URL is already in its one form.
 */
export function storefrontBasePath(storefront: { url?: string } | undefined): string {
  return storefront?.url === undefined ? "/" : new URL(storefront.url).pathname;
}

/**
 * The path of a workbench published on the storefront's own host, or undefined when it has a host of its own.
 * Same-host means a root-relative `workbenchUrl` ("/workbench/"), or an absolute one on the origin of
 * `storefront.url` (whatever the site's own path). The path is the workbench's full path on the host. Reads a validated config, so both are already normalised (one trailing slash).
 */
export function sameHostWorkbenchPath(storefront: { workbenchUrl?: string; url?: string } | undefined): string | undefined {
  const w = storefront?.workbenchUrl;
  if (w === undefined) return undefined;
  if (w.startsWith("/")) return w;
  if (storefront?.url === undefined) return undefined;
  const u = new URL(w);
  return u.origin === new URL(storefront.url).origin ? u.pathname : undefined;
}
