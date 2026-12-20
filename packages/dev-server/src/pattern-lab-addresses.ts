// Pattern Lab's addresses for a library migrated from it (`build.patternLabAddresses`), so links to the old style guide
// keep working: each old address forwards to the workbench's page for the same pattern.
//
//  - `?p=<name>` on the style guide's start page, where <name> is a pattern's full id (`atoms-buttons-button`), its
//    short name (`atoms-button`, a Pattern Dump handle), `viewall-<folder>` or a folder's id, or `all`. A name with
//    order prefixes (`00-atoms-01-buttons`) also answers without them (`atoms-buttons`). The workbench
//    reads the map at /api/pattern-lab (PatternLabAddresses) and goes there.
//  - `patterns/<id>/<id>.rendered.html` and `.markup-only.html`, a pattern's own page in Pattern Lab: a page that
//    forwards to its preview.
//  - `patterns/<folder id>/index.html`, a folder's "view all" page: a page that forwards to the folder.
//
// A full id is Pattern Lab's: the template's top folder, the folder under it and its name, deeper folders left out, each
// part as written on disk (order prefixes kept); a variant adds `-<variant>`. Only the project's own patterns: a
// package's old addresses are its own style guide's. A full id two templates share is left out, and said.

import { relative } from "@pattern-dump/contracts/path";
import { previewUrl, type PatternLabAddresses } from "@pattern-dump/contracts";
import type { DiscoveryMap, HandleMap } from "@pattern-dump/contracts";
import { stripOrderPrefixes } from "@pattern-dump/discovery";
import { escapeAttr, escapeHtml } from "./http-utils.js";

/** One forwarding page: its path (from the workbench's root, no leading slash), where it forwards to (relative to the
 *  page), and the title it names. */
export interface PatternLabPage { path: string; href: string; title: string }

export interface PatternLabAddressTable {
  /** `?p=` names → workbench routes. */
  answer: PatternLabAddresses;
  /** The forwarding pages, by path. */
  pages: Map<string, PatternLabPage>;
  /** Names left out: one line each. */
  warnings: string[];
}

/** Whether a project forwards Pattern Lab's addresses: `build.patternLabAddresses`, else whether it sets `compat`. */
export function patternLabAddressesOn(config: { build?: { patternLabAddresses?: boolean }; compat?: string }): boolean {
  return config.build?.patternLabAddresses ?? config.compat !== undefined;
}

/** Pattern Lab's full id of a template path (relative to the patterns folder, without `.hbs` and `~variant`). */
export function patternLabId(templatePath: string): string {
  const parts = templatePath.split("/");
  const name = parts[parts.length - 1]!;
  return (parts.length > 2 ? [parts[0], parts[1], name] : parts).join("-");
}

/**
 * The addresses of the project's own patterns. `patternsDir` is the project's patterns folder; `discoveryMap` and
 * `handleMap` are the discovery's.
 */
export function patternLabAddresses(patternsDir: string, discoveryMap: DiscoveryMap, handleMap: HandleMap): PatternLabAddressTable {
  const names: Record<string, string> = {};
  const pages = new Map<string, PatternLabPage>();
  const warnings: string[] = [];
  const handleOf = new Map<string, string>();
  for (const [handle, id] of handleMap) handleOf.set(id, handle);

  const own = [...discoveryMap].filter(([, e]) => e.source === undefined).sort(([a], [b]) => a.localeCompare(b));
  const componentIds = new Set(own.map(([id]) => id).filter(id => !id.includes("~")));
  /** Every workbench route a folder can forward to: a folder of components, or a component collapsed into its folder. */
  const routes = new Set<string>(componentIds);
  for (const id of componentIds) {
    const parts = id.split("/");
    for (let i = 1; i < parts.length; i++) routes.add(parts.slice(0, i).join("/"));
  }

  // Patterns: each component and variant, by its template's path.
  const fullIds = new Map<string, string[]>();
  const pattern: Array<{ id: string; full: string; plain: string; route: string; preview: string; title: string }> = [];
  const folders = new Set<string>();
  for (const [id, entry] of own) {
    const tilde = id.indexOf("~");
    const baseId = tilde > 0 ? id.slice(0, tilde) : id;
    const variant = tilde > 0 ? id.slice(tilde + 1) : undefined;
    const base = discoveryMap.get(baseId);
    const file = base?.hbsPath || entry.hbsPath;
    // A template's path under the patterns folder, its variant left out; a base without markup of its own has its id.
    const templatePath = file ? relative(patternsDir, file).replace(/\\/g, "/").replace(/(~[^/]*)?\.hbs$/, "") : baseId;
    if (templatePath.startsWith("../")) continue;
    const dirs = templatePath.split("/").slice(0, -1);
    for (let i = 1; i <= Math.min(2, dirs.length); i++) folders.add(dirs.slice(0, i).join("/"));
    const suffix = variant ? `-${variant}` : "";
    const full = patternLabId(templatePath) + suffix;
    fullIds.set(full, [...(fullIds.get(full) ?? []), id]);
    pattern.push({
      id, full, plain: patternLabId(stripOrderPrefixes(templatePath)) + suffix, route: variant ? `/${baseId}#${variant}` : `/${baseId}`, preview: previewUrl(baseId, variant),
      title: variant ? `${baseId.split("/").pop()} (${variant})` : baseId.split("/").pop()!,
    });
  }
  for (const p of pattern) {
    const sharing = fullIds.get(p.full)!;
    if (sharing.length > 1) {
      if (sharing[0] === p.id) warnings.push(`Pattern Lab's address "${p.full}" is left out: ${sharing.join(" and ")} share it`);
      continue;
    }
    names[p.full] = p.route;
    for (const suffix of ["rendered", "markup-only"]) {
      pages.set(`patterns/${p.full}/${p.full}.${suffix}.html`, { path: `patterns/${p.full}/${p.full}.${suffix}.html`, href: `../..${p.preview}`, title: p.title });
    }
  }
  // Short names: Pattern Dump's handles, which are Pattern Lab's (`atoms-button`, a variant's `atoms-button-ghost`).
  for (const p of pattern) {
    const handle = handleOf.get(p.id);
    if (!handle) continue;
    const short = handle.replace("~", "-");
    names[short] ??= p.route;
    // A full id with order prefixes also answers without them, as Pattern Lab's links in a page may name it.
    if (fullIds.get(p.full)!.length === 1) names[p.plain] ??= p.route;
  }
  // Folders: the top two levels, as Pattern Lab listed them.
  for (const folder of [...folders].sort()) {
    if (!routes.has(folder)) continue;
    const id = folder.split("/").join("-");
    // As written on disk, and without order prefixes, as Pattern Lab's group names have them.
    for (const name of new Set([id, stripOrderPrefixes(folder).split("/").join("-")])) {
      names[`viewall-${name}`] ??= `/${folder}`;
      names[name] ??= `/${folder}`;
    }
    pages.set(`patterns/${id}/index.html`, { path: `patterns/${id}/index.html`, href: `../../${folder}/`, title: folder.split("/").pop()! });
  }
  names["all"] = "/";
  return { answer: { names }, pages, warnings };
}

/** A forwarding page: at once (meta refresh), never indexed, with a link for a browser that doesn't forward. */
export function patternLabPage(page: PatternLabPage): string {
  const href = escapeAttr(page.href);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Moved to ${escapeHtml(page.title)}</title>
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${href}">
</head>
<body>
<p>This pattern has moved to <a href="${href}">${escapeHtml(page.title)}</a>.</p>
</body>
</html>
`;
}
