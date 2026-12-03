// The one rule for a symbolic link met while walking the project's folders (pages, patterns, styles, assets, the
// watcher): it is followed only when the file system resolves it to a place inside the project, or inside the folder
// being walked (a pattern package's own folder, which may sit outside the project: a `file:` dependency). A link that
// leads anywhere else, or nowhere, is refused: the walker leaves it out and names it. Package resolution itself
// (node_modules, realpath of a package's folder) does not go through here and is unaffected.
//
// Node only: a separate entry (`@pattern-dump/contracts/links`), so the browser bundles that import the contracts'
// index never meet node:fs.

import { lstatSync, realpathSync } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

/** Whether `path` is `root` itself or lies inside it (both absolute and resolved). */
export function isInside(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/** Where a refused link leads: its real path, or null when it leads nowhere. */
export interface RefusedLink { path: string; target: string | null }

const realOr = (p: string): string => { try { return realpathSync(p); } catch { return resolve(p); } };

/**
 * The folders a link may lead into, as the file system resolves them: `walked` (the folder being walked) and
 * `project` (the project's root), each real. Compute once per walk and pass to linkLeaves.
 */
export function linkBounds(walked: string, project?: string): string[] {
  return [...new Set([walked, ...(project ? [project] : [])].map(realOr))];
}

/**
 * Null when `path` is not a symbolic link, or is one whose real path is inside one of `bounds` (linkBounds).
 * Otherwise the refusal: where it leads, or that it leads nowhere. Only `path` itself is looked at: a walker
 * that never descends into a linked folder needs nothing more, and the roots it starts from are real or
 * resolved by package resolution.
 */
export async function linkLeaves(path: string, bounds: readonly string[]): Promise<RefusedLink | null> {
  const st = await lstat(path).catch(() => null);
  if (!st?.isSymbolicLink()) return null;
  const target = await realpath(path).catch(() => null);
  if (target !== null && bounds.some(b => isInside(target, b))) return null;
  return { path, target };
}

/** linkLeaves, synchronously: for a caller that must answer at once (the watcher's `ignored`). */
export function linkLeavesSync(path: string, bounds: readonly string[]): RefusedLink | null {
  let st;
  try { st = lstatSync(path); } catch { return null; }
  if (!st.isSymbolicLink()) return null;
  let target: string | null;
  try { target = realpathSync(path); } catch { target = null; }
  if (target !== null && bounds.some(b => isInside(target!, b))) return null;
  return { path, target };
}

/**
 * The one sentence for a refused link. `shown` is the link as the message names it (relative to the project);
 * `from` is the project's root, so the target is named relative to it and no message names a folder of the machine
 * beyond what the link itself says.
 */
export function refusedLinkMessage(shown: string, link: RefusedLink, from: string): string {
  const where = link.target === null ? "to nothing" : `to ${relative(realOr(from), link.target).split(sep).join("/")}, outside the project`;
  return `${shown} is a link ${where}: Pattern Dump reads only files inside the project, so it is left out; copy the file in, or remove the link`;
}
