// HTTP + HTML leaf helpers for the dev server.
//
// This module is a LEAF: it imports nothing from the rest of dev-server, and everything here takes
// explicit arguments. That is deliberate — `escapeHtml` is shared by the Markdown renderer, the
// preview-document composer and the shell builder, so it has to live somewhere none of them import
// each other through. Leaving it in index.ts while those modules import it would create an import
// cycle the moment any of them is extracted.
//
// Nothing here touches server state, so these are safe to call from a route handler, a watcher
// callback, or a test.

import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PD_ROUTE_PREFIX, PD_ROUTES, type ShellBrandConfig, type ShellRuntime } from "@pattern-dump/contracts";
import { contentHash } from "./content-hash.js";

/** Content-Type for a file extension; unknown extensions fall back to a download-safe default. */
export function mimeType(ext: string): string {
  const map: Record<string, string> = {
    ".css":   "text/css",
    ".js":    "application/javascript",
    ".json":  "application/json",
    ".html":  "text/html",
    ".svg":   "image/svg+xml",
    ".png":   "image/png",
    ".jpg":   "image/jpeg",
    ".jpeg":  "image/jpeg",
    ".gif":   "image/gif",
    ".webp":  "image/webp",
    ".ico":   "image/x-icon",
    ".woff":  "font/woff",
    ".woff2": "font/woff2",
    ".ttf":   "font/ttf",
    ".otf":   "font/otf",
    ".mp4":   "video/mp4",
    ".webm":  "video/webm",
    // What another tool's output (site.mounts) and a site's root files carry.
    ".mjs":   "application/javascript",
    ".map":   "application/json",
    ".xml":   "application/xml",
    ".txt":   "text/plain",
    ".webmanifest": "application/manifest+json",
    ".pdf":   "application/pdf",
    ".avif":  "image/avif",
  };
  return map[ext.toLowerCase()] ?? "application/octet-stream";
}

/** Escape for HTML *text* content. Not sufficient for attribute values — use `escapeAttr`. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Escape for an HTML *attribute* value — additionally handles the quote character, which is what
 * stops an injected value breaking out of the attribute. Applied at every attribute bake site in
 * the preview document.
 */
export function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Write a JSON response with the given status. */
export function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

/**
 * One of the workbench's own files (its shell page, script, stylesheets, axe-core, rule tiers), which keep one address
 * for every version of Pattern Dump. `no-cache` makes a browser ask again on each load, so it never runs a script kept
 * from an earlier version with the stylesheet of this one; the ETag, the content hash, answers that question with a
 * 304 and no body while the file is unchanged. Not `no-store`: an unchanged file is not sent again.
 */
export function sendWorkbenchFile(req: IncomingMessage, res: ServerResponse, body: string | Buffer, contentType: string): void {
  const etag = `"${contentHash(body)}"`;
  const headers = { "Content-Type": contentType, "Cache-Control": "no-cache", ETag: etag };
  const asked = req.headers["if-none-match"];
  if (asked !== undefined && asked.split(",").some(t => t.trim().replace(/^W\//, "") === etag)) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  res.writeHead(200, headers);
  res.end(body);
}

/** Stream a file, or 404 if it cannot be read. Any read failure is a 404, not a 500 — a missing
 * asset is a routing outcome, not a server fault. */
/** A file's bytes: 404 when there is no such file, 500 when it exists but can't be read. */
export async function serveFile(res: ServerResponse, filePath: string, contentType: string): Promise<void> {
  try {
    const content = await readFile(filePath);
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    const missing = code === "ENOENT" || code === "ENOTDIR" || code === "EISDIR";
    res.writeHead(missing ? 404 : 500, { "Content-Type": "text/plain" });
    res.end(missing ? "Not found" : `Could not read the file (${code ?? "unknown error"})`);
  }
}

/** Prefixes owned by the server's own routes. An unmatched path under one is never a workbench route. */
const RESERVED_PREFIXES = ["/_pd/", "/api/", PD_ROUTE_PREFIX.preview, PD_ROUTE_PREFIX.source, PD_ROUTE_PREFIX.assets];

/**
 * Whether an unmatched path gets the SPA shell (a workbench route) or a 404. The shell is for page
 * loads: a path outside the reserved prefixes whose last segment has no file extension, or any such
 * path a browser navigates to (`Accept: text/html`, which also covers a component id with a dot in
 * it). A missing image, font, stylesheet or script is a 404, not a 200 carrying the workbench.
 */
export function servesShell(pathname: string, accept: string | undefined): boolean {
  if (RESERVED_PREFIXES.some(p => pathname.startsWith(p))) return false;
  const last = pathname.slice(pathname.lastIndexOf("/") + 1);
  return !/\.[a-z0-9]+$/i.test(last) || (accept ?? "").includes("text/html");
}

/** The workbench's name, as the rail's wordmark shows it: `shell.brand.title`, else "Pattern Dump". The browser tab
 *  starts with it; the shell puts the component in front on a component route (dev-ui core/title.ts). */
export function workbenchTitle(brand: ShellBrandConfig | undefined): string {
  return brand?.title ?? "Pattern Dump";
}

/**
 * The SPA shell document. Served for unmatched workbench routes (see `servesShell`) so client-side
 * routing owns the URL space.
 * `window.__pd` (ShellRuntime) is the only value the shell needs inline — how it was served: live,
 * with the live-reload port, or from a static build. Everything else it fetches. Its title is the
 * workbench's name (`brand`, the config's shell.brand), the same in `pd dev` and in a static build.
 * `generator`: the `<meta name="generator">` tag (generator.ts), "" for none.
 * `stamps` maps a file it links to its content hash: a static build links `?v=<hash>`, as the site's pages do, so a
 * browser fetches the file again exactly when it changed. `pd dev` sends none and serves them with no-cache instead.
 */
export function buildShellHtml(runtime: ShellRuntime, brand?: ShellBrandConfig, stamps: ReadonlyMap<string, string> = new Map(), generator = ""): string {
  const at = (path: string): string => { const v = stamps.get(path); return v === undefined ? path : `${path}?v=${v}`; };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(workbenchTitle(brand))}</title>
${generator ? `${generator}\n` : ""}<link rel="stylesheet" href="${at(PD_ROUTES.codeCss)}">
<link rel="stylesheet" href="${at(PD_ROUTES.mainCss)}">
<link rel="stylesheet" href="${at(PD_ROUTES.shikiCss)}">
</head>
<body>
<div id="app"></div>
<script>window.__pd=${JSON.stringify(runtime).replace(/</g, "\\u003c")};</script>
<script type="module" src="${at(PD_ROUTES.mainJs)}"></script>
</body>
</html>`;
}
