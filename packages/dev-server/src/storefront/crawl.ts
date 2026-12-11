// What `pd build` writes for the storefront, found by crawling the headless server the same way a
// browser would load the site: the page list, every page, every preview a page embeds, and every
// stylesheet, script, font or image those reference (in markup, and in `url()` inside CSS).
//
// The whole crawl runs before anything is written. A page with problems, a missing preview, a reference
// that does not resolve — every one is collected, and any one stops the build before its first write,
// so a failed build leaves both output roots as they were.

import { request } from "node:http";
import { PD_ROUTES, type StorefrontPagesResponse } from "@pattern-dump/contracts";
import { isPageImageUrl } from "./page-images.js";

/** fetch() for the storefront host: node:http with the Host header set (fetch() ignores an overridden Host). It
 *  asks for a site path ("/guides/setup/"); a site published under a path (`basePath`) is asked under it. */
export function hostTransport(port: number, host: string, basePath = "/"): (liveUrl: string) => Promise<Response> {
  return liveUrl => new Promise((resolve, reject) => {
    const sitePath = basePath === "/" || !liveUrl.startsWith("/") ? liveUrl : `${basePath}${liveUrl.slice(1)}`;
    // As a browser sends it: a space or a character outside ASCII percent-encoded (an old route may have them,
    // `/old page/`), which node:http refuses unescaped. What is already escaped (%20) stays as it is.
    const path = sitePath.replace(/[^\x21-\x7e]/gu, c => encodeURIComponent(c));
    const req = request({ host: "127.0.0.1", port, path, headers: { host: `${host}:${port}` } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (typeof v === "string") headers.set(k, v);
        resolve(new Response(Buffer.concat(chunks), { status: res.statusCode ?? 0, headers }));
      });
    });
    req.on("error", reject);
    req.end();
  });
}

const unescapeHtml = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, `"`).replace(/&amp;/g, "&");

/** A served reference as a site path: the site's base path taken off. Null for one outside it (the link check
 *  reports those). */
const toSite = (ref: string, base: string): string | null =>
  base === "/" ? ref : ref.startsWith(base) ? `/${ref.slice(base.length)}` : null;

/** An image beside the pages (page-images.ts), stamped or not: only the ones a page references are written. */
const isPageImageRef = (u: string): boolean => isPageImageUrl(decodeURIComponentSafe(u.replace(/\?v=[^#&]*$/, "")));
const decodeURIComponentSafe = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** Root-relative references a document makes to files PD serves (images beside the pages included), and the page's link-preview image (an
 *  absolute URL on the site's own address, so its path is taken), as site paths. Page routes are crawled from the
 *  page list. */
const markupRefs = (html: string, base: string): string[] => [
  ...[...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map(m => unescapeHtml(m[1]!)),
  // Each candidate of a srcset: its URL, before the width or density that describes it.
  ...[...html.matchAll(/srcset="([^"]+)"/g)].flatMap(m => unescapeHtml(m[1]!).split(",").map(c => c.trim().split(/\s+/)[0] ?? "")),
  ...[...html.matchAll(/<meta property="og:image" content="https?:\/\/[^/"]+(\/[^"]+)">/g)].map(m => unescapeHtml(m[1]!)),
].map(u => toSite(u, base)).filter((u): u is string => u !== null && (/^\/(?:_pd|assets|preview)\//.test(u) || isPageImageRef(u)));
const cssRefs = (css: string, base: string): string[] =>
  [...css.matchAll(/url\(\s*(['"]?)(\/[^'")\s]+)\1\s*\)/g)].map(m => toSite(m[2]!, base))
    .filter((u): u is string => u !== null && /^\/(?:_pd|assets)\//.test(u));

export interface StorefrontCrawl {
  /** Every URL to write, pages first, each once. */
  urls: string[];
  /** Every problem found; non-empty means nothing may be written. */
  problems: string[];
  /** The HTML of every document crawled, by its URL: the link check reads it (links.ts). */
  documents: Map<string, string>;
  /** Every stylesheet crawled, by its URL: the style checks read it (class-check.ts, property-check.ts). */
  stylesheets: Map<string, string>;
}

/** `files`: the root files to write besides the pages and what they reference (robots.txt, sitemap.xml). `get`
 *  asks for site paths; `basePath`: the path the site is published under, which every reference it finds carries.
 *  `mounted`: the site paths of the mounts' files, which are never asked for. URLs and documents are by site path.
 *  `themes`: every theme stylesheet of a set switched by stylesheet (themes.switch "stylesheet"). A preview links only
 *  its built theme and a page's script points that link at another theme's file, which no markup names: so once a
 *  crawled document has such a link, every theme's stylesheet is crawled with it. */
export async function crawlStorefront(get: (liveUrl: string) => Promise<Response>, files: readonly string[] = [], basePath = "/",
  mounted: ReadonlySet<string> = new Set(), themes: readonly string[] = []): Promise<StorefrontCrawl> {
  const problems: string[] = [];
  // The template errors met so far (renderProblem's lines), each with the pages it was rendering.
  const templateProblems = new Map<string, string[]>();
  const siteProblems = new Set<string>();
  const list = await get(PD_ROUTES.pages);
  if (list.status !== 200) {
    const body = await list.text();
    let error = body;
    try { error = (JSON.parse(body) as { error?: string }).error ?? body; } catch { /* not JSON */ }
    return { urls: [], problems: error.split("\n").filter(Boolean), documents: new Map(), stylesheets: new Map() };
  }
  const { pages, feeds } = await list.json() as StorefrontPagesResponse;

  const urls: string[] = [];
  const documents = new Map<string, string>();
  const stylesheets = new Map<string, string>();
  const seen = new Set<string>();
  const queue: string[] = [];
  // A mounted file (mounts.ts) is copied as it is, never asked for: a page may reference one like any file.
  const isMounted = (url: string): boolean => mounted.size > 0 && mounted.has(decodeURIComponentSafe(url.split(/[?#]/)[0]!));
  const add = (url: string): void => { if (!seen.has(url) && !isMounted(url)) { seen.add(url); queue.push(url); } };
  for (const p of pages) add(p.route);
  // Each old route a page lists: the page that forwards from it.
  for (const p of pages) for (const old of p.redirectFrom ?? []) add(old);
  for (const f of files) add(f);
  // The site's feeds (feeds.ts), which no page links to by path.
  for (const f of feeds ?? []) add(f.address);

  while (queue.length) {
    const url = queue.shift()!;
    // A request that fails outright is a problem at its address, never a build that stops without naming one.
    let res: Response;
    try { res = await get(url); } catch (e) { problems.push(`${url}: the request failed: ${e instanceof Error ? e.message : String(e)}`); continue; }
    const type = res.headers.get("content-type") ?? "";
    // The 404 page answers with 404 when it is sound; anything else answers 200.
    if (res.status !== (url === PD_ROUTES.notFound ? 404 : 200)) {
      const body = await res.text();
      // A problem of the whole site (data-pd-site) is on every page: listed once, without a page's URL.
      const items = [...body.matchAll(/<li( data-pd-site)?>([\s\S]*?)<\/li>/g)].map(m => ({ site: !!m[1], text: unescapeHtml(m[2]) }));
      for (const i of items) {
        // A template that doesn't compile (renderProblem, pages-cache.ts) is the same error on every page that renders
        // it: listed once, at the template, with the pages after it (#327).
        // The page's name can hold parentheses of its own ("404.md (built in)"): split at the last " (rendering ".
        const cut = i.text.lastIndexOf(" (rendering ");
        if (!i.site && cut > 0 && i.text.endsWith(")")) {
          const at = i.text.slice(0, cut);
          if (!templateProblems.has(at)) { templateProblems.set(at, []); problems.push(at); }
          const pages = templateProblems.get(at)!;
          const name = i.text.slice(cut + " (rendering ".length, -1);
          if (!pages.includes(name)) pages.push(name);
          continue;
        }
        if (!i.site) problems.push(`${url}: ${i.text}`);
        else if (!siteProblems.has(i.text)) { siteProblems.add(i.text); problems.push(i.text); }
      }
      if (!items.length) problems.push(`${url}: ${res.status} ${body.split("\n")[0]?.slice(0, 160) ?? ""}`.trimEnd());
      continue;
    }
    urls.push(url);
    if (/text\/html/.test(type)) {
      const html = await res.text();
      documents.set(url, html);
      for (const ref of markupRefs(html, basePath)) add(ref);
      if (themes.length && html.includes(" data-pd-theme=")) for (const t of themes) add(t);
    }
    else if (/text\/css/.test(type)) {
      const css = await res.text();
      stylesheets.set(url, css);
      for (const ref of cssRefs(css, basePath)) add(ref);
    }
  }
  // Each template's line, with the pages that rendered it: one named, more counted with the first few.
  const named = problems.map(p => {
    const pages = templateProblems.get(p);
    if (!pages) return p;
    if (pages.length === 1) return `${p} (rendering ${pages[0]})`;
    const shown = pages.slice(0, 3).join(", ");
    return `${p} (rendering ${pages.length} pages: ${shown}${pages.length > 3 ? ` and ${pages.length - 3} more` : ""})`;
  });
  return { urls, problems: named, documents, stylesheets };
}
