// Site mounts (site.mounts): folders of another tool's finished files, each published at a route of the site,
// byte for byte. A mount is a list of where each file goes and where it comes from, checked against what the site
// writes (site-output.ts) and against the other mounts. Only the sitemap reads a file's content: a mounted page
// that keeps itself out of search engines is left out of it.
//
//   { from: "../docs/htwoo-core", to: "/htwoo-core/" }   ../docs/htwoo-core/index.html -> /htwoo-core/index.html
//   { from: "./root", to: "/" }                          ./root/favicon.ico            -> /favicon.ico
//
// A link inside a mount is published as the file it points to, when that is inside the mount; one that points
// outside it, or nowhere, is a problem. So nothing published is a link.

import { lstat, readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep, realpath } from "@pattern-dump/contracts/path";
import { PD_ROUTE_PREFIX } from "@pattern-dump/contracts";
import { assetFile } from "../asset-file.js";
import { containedFile } from "../contained-file.js";
import type { SiteMountConfig } from "../server-config.js";
import { collisionOf, describeClaim, forMounts, type Claim } from "./site-output.js";
import { attributesOf, startTags } from "./html-tags.js";

/** A file a mount publishes: its path in the site (/htwoo-core/index.html), the file it is read from (links
 *  followed), and its path in the mount's folder, with "/" (index.html). */
export interface MountedFile { path: string; file: string; rel: string; mount: SiteMountConfig }

const inside = (child: string, parent: string): boolean => {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(sep) && !/^[a-zA-Z]:/.test(rel));
};

/**
 * Every file of each mount, in the config's order, each mount's files sorted by path. A mount whose folder doesn't
 * exist is in `missing` and has no files; a link that leads out of its mount, or nowhere, is a problem and is left
 * out. `root` is the project's: a link's target is named from it.
 */
export async function readMounts(mounts: readonly SiteMountConfig[], root: string): Promise<{
  files: MountedFile[]; missing: SiteMountConfig[]; problems: string[];
}> {
  const files: MountedFile[] = [], missing: SiteMountConfig[] = [], problems: string[] = [];
  // A link's target, from the project's root, so no message names a folder of the machine.
  const realRoot = await realpath(root).catch(() => root);
  const shown = (p: string) => relative(realRoot, p).split(sep).join("/") || ".";
  for (const mount of mounts) {
    const top = await stat(mount.from).catch(() => null);
    if (top === null) { missing.push(mount); continue; }
    if (!top.isDirectory()) {
      problems.push(`site.mounts: ${mount.name} is a file, not a folder: a mount publishes a folder's files at ${mount.to}`);
      continue;
    }
    const real = await realpath(mount.from);
    const own: MountedFile[] = [];
    // `dir`: the folder as the mount names it (for rel); `at`: its real path. `seen`: the real folders on the way
    // down, so a link back up is a loop, not an endless walk.
    const walk = async (dir: string, seen: ReadonlySet<string>): Promise<void> => {
      for (const e of await readdir(join(mount.from, dir), { withFileTypes: true })) {
        const rel = dir ? `${dir}/${e.name}` : e.name;
        const path = join(mount.from, ...rel.split("/"));
        let isDir = e.isDirectory(), isFile = e.isFile();
        if ((await lstat(path)).isSymbolicLink()) {
          const target = await realpath(path).catch(() => null);
          const say = (why: string) => problems.push(`site.mounts: ${mount.name}/${rel} is a link ${why}: a mount publishes `
            + `files, and a link is published as the file it points to, inside the mount; copy the file in, or remove the link`);
          if (target === null) { say("to nothing"); continue; }
          if (!inside(target, real)) { say(`to ${shown(target)}, outside ${mount.name}`); continue; }
          const s = await stat(target);
          isDir = s.isDirectory(); isFile = s.isFile();
          if (isDir && seen.has(target)) { say("back to a folder above it"); continue; }
        }
        if (isDir) await walk(rel, new Set([...seen, await realpath(path)]));
        else if (isFile) own.push({ path: `${mount.to}${rel}`, file: path, rel, mount });
      }
    };
    await walk("", new Set([real]));
    files.push(...own.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0)));
  }
  return { files, missing, problems };
}

/**
 * Each mounted file that would take the place of a file the site writes (`claims`, site-output.ts) or of another
 * mount's file: one problem per file, naming both. The site's own files are checked first, then the mounts in the
 * config's order, so the later mount's file is the one named.
 */
export function mountCollisions(files: readonly MountedFile[], claims: readonly Claim[]): string[] {
  const problems: string[] = [];
  const taken: Claim[] = [...claims];
  for (const f of files) {
    const clash = collisionOf(taken, f.path);
    if (clash) {
      const what = clash.kind === "mount" ? `clashes with ${clash.source}, published at ${clash.path}` : `is ${describeClaim(clash)}`;
      problems.push(`site.mounts: ${f.mount.name}/${f.rel} would be published at ${f.path}, which ${what}: `
        + `remove the file from the mount, or publish the mount at another route`);
      continue;
    }
    taken.push({ kind: "mount", path: f.path, source: `${f.mount.name}/${f.rel}` });
  }
  return problems;
}

/** The project's asset folders, as the server config has them: where /assets/ is served from (asset-file.ts). */
export interface AssetRoots { roots: readonly string[]; names: readonly string[] }

/**
 * The project assets served at any of `paths` (site paths, decoded), each with its file as shown from `root`: the
 * places under /assets/ a mounted file can't take (site-output.ts, forMounts). Found with pd dev's own lookup, so the
 * build and pd dev agree on every path, the single-root mirror included.
 */
export async function assetsAt(paths: Iterable<string>, assets: AssetRoots, root: string): Promise<{ path: string; file: string }[]> {
  const found: { path: string; file: string }[] = [];
  // The lookup answers with the real path (links followed), so it is shown from the root's real path too.
  const realRoot = await realpath(root).catch(() => root);
  for (const path of new Set(paths)) {
    if (!path.startsWith(PD_ROUTE_PREFIX.assets)) continue;
    const file = await assetFile(path.split("/").map(encodeURIComponent).join("/"), assets.roots, assets.names);
    if (file !== null) found.push({ path, file: relative(realRoot, file).split(sep).join("/") });
  }
  return found;
}

/** The mount problems that stop pd build: a missing folder, a link out of its mount, a collision. */
export async function mountProblems(mounts: readonly SiteMountConfig[], root: string, claims: readonly Claim[], assets: AssetRoots): Promise<{
  files: MountedFile[]; problems: string[];
}> {
  const read = await readMounts(mounts, root);
  return {
    files: read.files,
    problems: [
      ...read.missing.map(m => `site.mounts: ${m.name}, published at ${m.to}, doesn't exist: build it before the site `
        + `(the other tool's build runs first), or remove the mount`),
      ...read.problems,
      ...mountCollisions(read.files, forMounts(claims, await assetsAt(read.files.map(f => f.path), assets, root))),
    ],
  };
}

/** The sitemap's mounted pages: every .html file of each mount with `sitemap: true`, an index.html by its folder's
 *  URL, as a page's route is. A page whose robots meta tag says `noindex` or `none` is left out: search
 *  engines are told not to index it, so a sitemap that lists it contradicts it. */
export async function sitemapRoutes(files: readonly MountedFile[]): Promise<string[]> {
  const routes: string[] = [];
  for (const f of files) {
    if (!f.mount.sitemap || !f.path.endsWith(".html")) continue;
    if (keepsOutOfSearch(await readFile(f.file, "utf8"))) continue;
    routes.push(f.path.replace(/(^|\/)index\.html$/, "$1"));
  }
  return routes;
}

/** Whether a document carries a robots meta tag (`robots`, or Google's or Bing's own) whose content says `noindex` or
 *  `none` (any case, any order of its values or the tag's attributes). A tag inside a comment or a script doesn't count. */
const ROBOTS = new Set(["robots", "googlebot", "bingbot"]);
export function keepsOutOfSearch(html: string): boolean {
  return startTags(html).some(tag => {
    if (tag.name.toLowerCase() !== "meta") return false;
    const attrs = attributesOf(tag);
    if (!ROBOTS.has(attrs.find(a => a.name === "name")?.value?.trim().toLowerCase() ?? "")) return false;
    const content = attrs.find(a => a.name === "content")?.value ?? "";
    return content.toLowerCase().split(/[\s,]+/).some(v => v === "noindex" || v === "none");
  });
}

/** What a request for a site path finds in the mounts (pd dev): the file of the first mount that has it, in the
 *  config's order, with the later mounts that have it too; or a folder of a mount that wants its "/" (a static host
 *  forwards /tool to /tool/, so the folder's relative links resolve). Null when no mount has it. */
export type MountedAnswer =
  | { kind: "file"; file: string; mount: SiteMountConfig; rel: string; also: string[] }
  | { kind: "folder"; location: string }
  | null;

/**
 * Looks `path` (a decoded site path, the base path taken off) up in the mounts, on disk, every time: a mount
 * rebuilt while pd dev runs shows on the next request, and a folder that is missing simply has no files.
 * Containment is containedFile's: a file must be inside its mount's folder, links followed.
 */
export async function mountedFile(mounts: readonly SiteMountConfig[], path: string): Promise<MountedAnswer> {
  let found: Extract<MountedAnswer, { kind: "file" }> | undefined;
  for (const mount of mounts) {
    if (!path.startsWith(mount.to)) continue;
    const rest = path.slice(mount.to.length);
    const rel = rest === "" || rest.endsWith("/") ? `${rest}index.html` : rest;
    const file = await containedFile(mount.from, rel);
    if (file === null) continue;
    if (found) found.also.push(`${mount.name}/${rel}`);
    else found = { kind: "file", file, mount, rel, also: [] };
  }
  if (found) return found;
  if (!path.endsWith("/")) {
    for (const mount of mounts) {
      if (!`${path}/`.startsWith(mount.to)) continue;
      if (await containedFile(mount.from, `${path}/index.html`.slice(mount.to.length))) return { kind: "folder", location: `${path}/` };
    }
  }
  return null;
}
