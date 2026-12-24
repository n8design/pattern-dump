// What relies on Pattern Lab compatibility (`compat`, #417), for `pd audit`: the list to work through
// before switching it off.
//
// Each component and variant is rendered with every behaviour on, then with one off at a time. A behaviour it relies
// on is one whose absence changes the markup (Mustache's name lookup, an include's data, `link.` paths, the list merge),
// or, for the body class, one that puts a class on the preview's <body>. The file named is the one to change: the
// template, the data file for the list merge, the data file that sets `bodyClass` for the body class. The list merge
// of the global data files with one another is made once, when they load, so only a component's own is listed. A component whose markup differs between two renders with everything
// on (a helper that makes a random id) can't be told apart this way: it is listed as unchecked.

import { readFile } from "node:fs/promises";
import type { DiscoveryMap, PatternLabAudit, PatternLabCompat, PatternLabEngine, PatternLabReliance, Render } from "@pattern-dump/contracts";
import { PATTERN_LAB_COMPAT } from "@pattern-dump/contracts";

/** The behaviours whose absence shows in the markup, each rendered off in turn (those the setting has on). */
const MARKUP_BEHAVIOURS = ["lookup", "includeData", "links", "mergeLists"] as const;

/** The markup a render gives, or its error's message, so a render that fails one way and not the other differs. */
async function outcome(render: Render, component: string, variant: string | undefined, patternLab: PatternLabCompat): Promise<{ html: string; bodyClass?: string }> {
  try {
    const result = await render({ component, variant, patternLab });
    return { html: result.html, ...(result.meta?.bodyClass ? { bodyClass: result.meta.bodyClass } : {}) };
  } catch (e) {
    return { html: `render error: ${e instanceof Error ? e.message : String(e)}` };
  }
}

async function setsBodyClass(path: string | undefined): Promise<boolean> {
  if (!path) return false;
  try {
    const data = JSON.parse(await readFile(path, "utf8")) as unknown;
    return typeof data === "object" && data !== null && typeof (data as Record<string, unknown>).bodyClass === "string";
  } catch {
    return false;
  }
}

/**
 * Each place among `ids` (components and variants, `<id>~<variant>`) that relies on Pattern Lab compatibility, in the
 * order of `ids`, then by behaviour, and those that couldn't be checked. `render` is the audit's renderer; a render's
 * own `patternLab` decides. `dataDirs` are the global data folders: where a `bodyClass` set by neither the component nor its variant comes from.
 */
export async function patternLabReliance(
  render: Render, compat: PatternLabEngine, ids: readonly string[], discoveryMap: DiscoveryMap, display: (absPath: string) => string,
  dataDirs: readonly string[],
): Promise<PatternLabAudit> {
  const setting = PATTERN_LAB_COMPAT[compat];
  const found: PatternLabReliance[] = [];
  const unchecked: string[] = [];
  let previews = 0;
  for (const id of ids) {
    const tilde = id.indexOf("~");
    const component = tilde > 0 ? id.slice(0, tilde) : id;
    const variant = tilde > 0 ? id.slice(tilde + 1) : undefined;
    const base = discoveryMap.get(component);
    const own = variant ? discoveryMap.get(id) : undefined;
    if (!base) continue;
    const template = own?.ownMarkup && own.hbsPath ? own.hbsPath : base.hbsPath;
    if (!template) continue;

    previews++;
    const all = await outcome(render, component, variant, setting);
    const again = await outcome(render, component, variant, setting);
    if (again.html !== all.html) unchecked.push(id);
    else for (const behaviour of MARKUP_BEHAVIOURS.filter(b => setting[b])) {
      const without = await outcome(render, component, variant, { ...setting, [behaviour]: false });
      // The list merge is the data's: the variant's data file, else the component's, is the one to change.
      const file = behaviour === "mergeLists" ? own?.jsonPath ?? base.jsonPath ?? template : template;
      if (without.html !== all.html) found.push({ component: id, behaviour, file: display(file) });
    }
    if (all.bodyClass) {
      const file = await setsBodyClass(own?.jsonPath) ? own!.jsonPath!
        : await setsBodyClass(base.jsonPath) ? base.jsonPath!
          : dataDirs[dataDirs.length - 1];
      found.push({ component: id, behaviour: "bodyClass", file: file ? display(file) : display(template) });
    }
  }
  return { compat, places: found, unchecked, previews };
}

/** The behaviours of each package that declares its own `compat` (PackageManifest.compat), by its npm name: the
 *  renderer's `patternLabBySource`. Left out when none does. */
export function patternLabBySource(packages: readonly { name: string; manifest: { compat?: PatternLabEngine } }[]):
  { patternLabBySource: Record<string, PatternLabCompat> } | Record<string, never> {
  const declared = packages.filter(p => p.manifest.compat);
  return declared.length
    ? { patternLabBySource: Object.fromEntries(declared.map(p => [p.name, PATTERN_LAB_COMPAT[p.manifest.compat!]])) }
    : {};
}

/** How a behaviour is named in the report. */
export const BEHAVIOUR_NAMES: Record<PatternLabReliance["behaviour"], string> = {
  lookup: "name lookup",
  includeData: "include data",
  bodyClass: "body class",
  links: "link. paths",
  mergeLists: "list merge",
};
