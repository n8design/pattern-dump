// The one rule for a symbolic link met while walking the project's folders (pages, patterns, styles, assets, the
// watcher): it is followed only when the file system resolves it to a place inside the project, or inside the folder
// being walked (a pattern package's own folder, which may sit outside the project: a `file:` dependency). A link that
// leads anywhere else, or nowhere, is refused: the walker leaves it out and names it. Package resolution itself
// (node_modules, realpath of a package's folder) does not go through here and is unaffected.
//
// Node only: a separate entry (`@pattern-dump/contracts/links`), so the browser bundles that import the contracts'
// index never meet node:fs.

import { lstatSync, realpathSync } from "node:fs";
import { lstat, readdir, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** The part of Node's `path` that `slashRelative` uses: this system's, or `path.win32` in a test. */
export interface PathApi { relative(from: string, to: string): string; sep: string }

/**
 * The path from `from` to `to` with `/` between its segments on every system: how component ids, routes and messages
 * name a file. `path` is this system's; a test passes `path.win32`.
 */
export function slashRelative(from: string, to: string, path: PathApi = { relative, sep }): string {
  return path.relative(from, to).split(path.sep).join("/");
}

/** Whether `path` is `root` itself or lies inside it (both absolute and resolved). */
export function isInside(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/** Where a refused link leads: its real path, or null when it leads nowhere. `above`: a folder the link itself is
 *  in, so following it would walk the same files again without end. */
export interface RefusedLink { path: string; target: string | null; above?: true }

// The native realpath, as fs.promises.realpath is: on Windows the JavaScript one can name a subst or mapped drive
// where the native one names the real one, and the two must agree.
const realOr = (p: string): string => { try { return realpathSync.native(p); } catch { return resolve(p); } };

/** A refusal for a link whose real path is inside the bounds: one that leads to a folder it is itself in. */
const aboveOf = (path: string, target: string): RefusedLink | null =>
  isInside(realOr(dirname(path)), target) ? { path, target, above: true } : null;

/**
 * The folders a link may lead into, as the file system resolves them: `walked` (the folder being walked) and
 * `project` (the project's root), each real. Compute once per walk and pass to linkLeaves.
 */
export function linkBounds(walked: string, project?: string): string[] {
  return [...new Set([walked, ...(project ? [project] : [])].map(realOr))];
}

/**
 * Null when `path` is not a symbolic link, or is one whose real path is inside one of `bounds` (linkBounds).
 * Otherwise the refusal: where it leads, or that it leads nowhere. A link inside the bounds that leads to a folder
 * it is in itself is refused too, so a walker that follows linked folders (pd build's asset copy) never loops. Only
 * `path` itself is looked at: the roots a walker starts from are real or resolved by package resolution.
 */
export async function linkLeaves(path: string, bounds: readonly string[]): Promise<RefusedLink | null> {
  const st = await lstat(path).catch(() => null);
  if (!st?.isSymbolicLink()) return null;
  const target = await realpath(path).catch(() => null);
  if (target !== null && bounds.some(b => isInside(target, b))) return aboveOf(path, target);
  return { path, target };
}

/** linkLeaves, synchronously: for a caller that must answer at once (the watcher's `ignored`). */
export function linkLeavesSync(path: string, bounds: readonly string[]): RefusedLink | null {
  let st;
  try { st = lstatSync(path); } catch { return null; }
  if (!st.isSymbolicLink()) return null;
  let target: string | null;
  try { target = realpathSync.native(path); } catch { target = null; }
  if (target !== null && bounds.some(b => isInside(target!, b))) return aboveOf(path, target);
  return { path, target };
}

/**
 * The one sentence for a refused link. `shown` is the link as the message names it (relative to the project);
 * `from` is the project's root, so the target is named relative to it and no message names a folder of the machine
 * beyond what the link itself says. `within` names the bounds: "the project", or for assets "its asset folder".
 */
export function refusedLinkMessage(shown: string, link: RefusedLink, from: string, within = "the project",
  /** What to do instead. */
  fix = "copy the file in, or remove the link"): string {
  const named = (t: string): string => relative(realOr(from), t).split(sep).join("/") || ".";
  const where = link.target === null ? "to nothing"
    : link.above ? `to ${named(link.target)}, a folder it is in itself` : `to ${named(link.target)}, outside ${within}`;
  return `${shown} is a link ${where}: Pattern Dump reads only files inside ${within}, so it is left out; ${fix}`;
}

/** What to do instead of a link in an asset folder: name the other folder in the config. A package's folder can be
 *  named in node_modules, and a pattern package can declare its own (`patternDump.assets`), which needs neither. */
export const ASSET_LINK_FIX = `add the folder it leads into to assets.dir, such as "./node_modules/<package>/<folder>" `
  + `for a package's files, or remove the link`;

/**
 * Every file under `root` (and with `folders`, every folder), by the path it has under `root` (a link's own path, not its target's), sorted. A link,
 * to a file or a folder, is followed only when linkLeaves lets it through `bounds`, so the walk never leaves them and
 * never loops; Node's `readdir({ recursive: true })` follows every linked folder, loops included. Refused links are
 * left out silently: the walker that reads them names them.
 */
export async function filesWithin(root: string, bounds: readonly string[], o: {
  /** The folders under `root` too, each before what is in it. */
  folders?: boolean;
} = {}): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const path = join(dir, e.name);
      let isDir = e.isDirectory(), isFile = e.isFile();
      if (e.isSymbolicLink()) {
        if (await linkLeaves(path, bounds)) continue;
        const s = await stat(path).catch(() => null);
        isDir = s?.isDirectory() ?? false; isFile = s?.isFile() ?? false;
      }
      if (isDir) { if (o.folders) out.push(path); await walk(path); }
      else if (isFile) out.push(path);
    }
  };
  await walk(root);
  return out.sort();
}
