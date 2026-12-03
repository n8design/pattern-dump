// A page's old routes (frontmatter `redirectFrom`): each forwards to the page. On a static host a redirect is
// a page of its own at the old route, so that is what both pd dev and pd build answer there: a page that
// forwards at once (meta refresh, which search engines take as a permanent redirect), names its target as
// canonical, is never indexed, and links to the target for a reader whose browser does not forward.

import { PD_ROUTE_PREFIX, PD_ROUTES } from "@pattern-dump/contracts";
import { escapeAttr, escapeHtml } from "../http-utils.js";
import type { PageFile } from "./pages.js";
import { outputKey } from "../snapshot-writer.js";

export { outputKey };

/** The old routes a page file lists, as written (the shape is checked with the page's frontmatter). */
export function redirectsOf(f: PageFile): string[] {
  const v = f.frontmatter.values["redirectFrom"];
  return Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
}

/** Old routes that can't be one: those the server answers itself. */
const RESERVED = [PD_ROUTE_PREFIX.preview, "/_pd/", PD_ROUTE_PREFIX.assets, "/api/", PD_ROUTE_PREFIX.source, "/_pagefind/"];
/** An old route that is a file (/old/page.html), not a folder: the forwarding page is written at that path itself,
 *  as staticPathFor names it. ".html" is the one extension: a static host serves any other file by its extension,
 *  never as a page, so it could not forward. */
export const isFileRoute = (route: string): boolean => /\/[^/]+\.html$/.test(route);

/** The file a route is written to, from the site's root: /guide/ -> /guide/index.html; a file route is itself. */
export const fileOfRoute = (route: string): string => isFileRoute(route) ? route
  : `/${route.replace(/^\/+|\/+$/g, "")}/index.html`.replace(/^\/\//, "/");

/**
 * The problems of the site's redirects as a whole, one line each with the file and line it is set on. Each old
 * route is compared by the file it is written to (outputKey), never as written, against: the site's 404.html, the
 * folders Pattern Dump writes or answers itself, every page's file (and a page's own index.html), the path of a
 * workbench published on the same host
 * (`workbenchPath`, from sameHostWorkbenchPath), and every other page's old routes. (A chain can't arise: every
 * target is a page, and no old route may be one.) A file next to a page's folder (/guide.html beside /guide/) is
 * another file, so it is free.
 */
export function redirectProblems(files: ReadonlyMap<string, PageFile>, workbenchPath?: string): string[] {
  const problems: string[] = [];
  const pageAt = new Map<string, PageFile>();
  for (const [route, f] of files) pageAt.set(outputKey(fileOfRoute(route)), f);
  const notFound = outputKey(PD_ROUTES.notFound);
  const claimed = new Map<string, { f: PageFile; old: string }>();
  for (const f of files.values()) {
    const at = `${f.path}${f.frontmatter.lines["redirectFrom"] !== undefined ? `:${f.frontmatter.lines["redirectFrom"]}` : ""}`;
    for (const old of redirectsOf(f)) {
      const file = typeof old === "string" && old.startsWith("/") && isFileRoute(old);
      if (typeof old !== "string" || !old.startsWith("/") || !(old.endsWith("/") || file)) continue; // a shape problem of the page's own
      const key = outputKey(fileOfRoute(old));
      if (key === notFound) { problems.push(`${at}: redirectFrom "${old}" is the site's 404 page, which Pattern Dump writes`); continue; }
      const reserved = RESERVED.find(r => key.startsWith(outputKey(r)));
      if (reserved) { problems.push(`${at}: redirectFrom "${old}" is under ${reserved}, which Pattern Dump serves itself`); continue; }
      if (workbenchPath !== undefined && key.startsWith(outputKey(workbenchPath))) {
        problems.push(`${at}: redirectFrom "${old}" is ${workbenchPlace(old, workbenchPath)}`);
        continue;
      }
      const page = pageAt.get(key);
      if (file && key.endsWith("/index.html")) {
        const folder = old.slice(0, old.lastIndexOf("/") + 1);
        problems.push(`${at}: redirectFrom "${old}" is the file of the route ${folder}: list "${folder}" instead`);
        continue;
      }
      if (page) { problems.push(`${at}: redirectFrom "${old}" is the page ${page.path}: a route can't both be a page and forward to one`); continue; }
      const other = claimed.get(key);
      if (other && other.f !== f) {
        problems.push(`${at}: redirectFrom "${old}" is also claimed by ${other.f.path}${other.old !== old ? ` (as "${other.old}")` : ""}: one old route forwards to one page`);
        continue;
      }
      claimed.set(key, { f, old });
    }
  }
  return problems;
}

/** Where a route stands to the same-host workbench's path, which it is at or under (both end in "/"). */
export function workbenchPlace(route: string, workbenchPath: string): string {
  return `${route === workbenchPath ? "at" : "under"} ${workbenchPath}, where the workbench is published on this host `
    + `(site.workbenchUrl), so the workbench would overwrite it there`;
}

/** The page at an old route: forwards to `route` at once. */
export function redirectStub(p: { route: string; title: string; siteUrl: string | undefined; lang: string }): string {
  const target = escapeAttr(p.route);
  const canonical = p.siteUrl !== undefined ? `\n<link rel="canonical" href="${escapeAttr(new URL(p.route.slice(1), p.siteUrl).href)}">` : "";
  return `<!DOCTYPE html>
<html lang="${escapeAttr(p.lang)}">
<head>
<meta charset="UTF-8">
<title>Moved to ${escapeHtml(p.title)}</title>${canonical}
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${target}">
</head>
<body>
<p>This page has moved to <a href="${target}">${escapeHtml(p.title)}</a>.</p>
</body>
</html>
`;
}
