// Derived-artifact surfacing: findings that are about a SET of components, not one.
//
// Both follow the same shape — derive, warn on the console, then write a `*.generated.md` into the
// per-root scratch dir, degrading quietly if that write fails. They sit outside the diagnostics
// graph deliberately: that graph is per-component/per-rule and cannot hold a cluster or a
// collision pair.
//
// The reports are DERIVED, never authoritative — never parse one back, always re-derive.
//
// One asymmetry to preserve: `surfaceCollisions` takes the hotreloader because a collision is
// actionable live in the workbench (it becomes an HMR CollisionMessage on the Console); flattening
// is console-plus-artifact only.
//
// `surfaceDocumentBase` is lighter still: a startup check of the configured documentBase paths on the
// console, plus BASE-LAYER.generated.md listing every unlisted, unowned base-layer file.

import { readFile, writeFile } from "node:fs/promises";
import { nativePath, join, relative } from "@pattern-dump/contracts/path";
import type { CollisionEntry, CollisionMessage, DiscoveryMap, HmrMessage, OrphanVariantEntry, OrphanVariantMessage } from "@pattern-dump/contracts";
import type { HotReloader } from "@pattern-dump/hotreloader";
import { detectFlattening, renderFlatteningReport, type FlatteningInput } from "./flattening.js";
import type { CompositionRegistry } from "./composition.js";
import { ensureScratchDir, pdScratchDir } from "./scratch.js";
import { shadowedAssetRoots, type StyleRoot } from "./server-config.js";
import { missingDocumentBase } from "./style-index.js";
import { say } from "@pattern-dump/config/console";

/** The messages every new connection gets after `hello`, kept in parts that each owner replaces whole: the
 *  components' (collisions, orphan variants) and the stylesheets' (the ones that fail to compile now). The hotreloader
 *  holds one set, so each part's update sends all of them. */
export interface Standing {
  retain(part: "components" | "styles", messages: HmrMessage[]): void;
}

export function createStanding(hotreloader: Pick<HotReloader, "retain">): Standing {
  const parts = new Map<string, HmrMessage[]>([["components", []], ["styles", []]]);
  return {
    retain(part, messages) {
      parts.set(part, messages);
      hotreloader.retain([...parts.values()].flat());
    },
  };
}

/** Emit CollisionMessage and OrphanVariantMessage events to the hotreloader and write CONFLICTS.generated.md
 *  (collisions only: an orphan variant is no conflict, it is named in the terminal and on the Console).
 *  Called after every buildDiscoveryMap pass (startup + every tree-changed rebuild).
 *  The current set is also RETAINED, so a browser that connects later — including after a startup
 *  pass, when no browser is connected yet — still sees every live collision. A resolved collision
 *  drops out of the retained set on the next pass.
 *  CONFLICTS.generated.md is deterministic: "no conflicts" when empty. Never parse it — always re-derive. */
export async function surfaceCollisions(
  collisions: CollisionEntry[],
  cwd: string,
  hotreloader: Pick<HotReloader, "push" | "retain">,
  orphanVariants: OrphanVariantEntry[] = [],
  /** DiscoveryResult.refusedLinks: named in the terminal, each pass. */
  refusedLinks: readonly string[] = [],
): Promise<void> {
  for (const m of refusedLinks) say("components", m, "warn");
  const messages: CollisionMessage[] = collisions.map(col => (
    { type: "collision", handle: col.handle, incumbentPath: col.incumbentPath, quarantinedPath: col.quarantinedPath }
  ));
  const orphans: OrphanVariantMessage[] = orphanVariants.map(o => ({ type: "orphan-variant", variantPath: o.variantPath, basePath: o.basePath }));
  hotreloader.retain([...messages, ...orphans]);
  for (const [i, col] of collisions.entries()) {
    hotreloader.push(messages[i]);
    say("components", `HANDLE_COLLISION: "${col.handle}" · incumbent: ${nativePath(col.incumbentPath)} · quarantined: ${nativePath(col.quarantinedPath)}`, "warn");
  }
  for (const o of orphans) {
    hotreloader.push(o);
    say("components", `${nativePath(o.variantPath)}: a data variant needs ${nativePath(o.basePath)} to overlay, and there is none, so it is left out`, "warn");
  }
  if (collisions.length > 0) say("components", `collisions listed in ${nativePath(join(pdScratchDir(cwd), "CONFLICTS.generated.md"))}`, "warn");
  const md = collisions.length === 0
    ? "# Conflicts\n\nNo handle collisions detected.\n"
    : [
        "# Conflicts",
        "",
        `${collisions.length} handle collision${collisions.length > 1 ? "s" : ""} detected. ` +
          "Quarantined components are excluded from the tree until the collision is resolved.",
        "",
        ...collisions.flatMap(c => [
          `## \`${c.handle}\``,
          `- **incumbent**: \`${c.incumbentPath}\``,
          `- **quarantined**: \`${c.quarantinedPath}\``,
          "",
        ]),
      ].join("\n");
  // Never write into the project root (it may be read-only / not ours). Emit to a PD-owned
  // scratch dir outside the root; the collisions are also pushed to the Console above, so a
  // failed write degrades to "diagnostic on the Console only", never a crash.
  try {
    const dir = await ensureScratchDir(cwd);
    await writeFile(join(dir, "CONFLICTS.generated.md"), md, "utf-8");
  } catch (e) {
    say("components", "Could not write CONFLICTS.generated.md to scratch dir:", "warn", e);
  }
}

/**
 * Corpus-level flattening diagnostic ([SUBJECT-DEBT]) — a set-of-components finding surfaced as a
 * generated side artifact, exactly like surfaceCollisions/CONFLICTS.generated.md. NOT in the
 * diagnostics graph (its per-component/single-engine shape can't hold a cluster). Detects near-
 * duplicate templates flattened along a class-token; the composition graph sharpens it (a wrapper
 * that includes a base is excluded, not flagged). Pure detection lives in ./flattening.
 *
 * Variants (ids with `~`) are excluded: `~` is the RIGHT way to express variation, never flattening
 * debt — and data-overlay variants share the base's .hbs, so including them would self-cluster.
 */
export async function surfaceFlattening(
  discoveryMap: DiscoveryMap,
  registry: CompositionRegistry,
  cwd: string,
): Promise<void> {
  const inputs: FlatteningInput[] = [];
  for (const [id, entry] of discoveryMap) {
    if (id.includes("~")) continue;      // variants annotate; never flatten-flagged
    if (entry.source) continue;          // a pattern package's templates are library code, not this project's debt
    if (!entry.hbsPath) continue;        // synthesized base-less node — no markup of its own
    try {
      inputs.push({ id, hbs: await readFile(entry.hbsPath, "utf-8") });
    } catch { /* unreadable — skip, never crash the pass */ }
  }

  const hasEdge = (a: string, b: string): boolean =>
    (registry.uses.get(a)?.includes(b) ?? false) ||
    (registry.uses.get(b)?.includes(a) ?? false);

  const clusters = detectFlattening(inputs, { hasEdge });
  const md = renderFlatteningReport(clusters);

  if (clusters.length) {
    const members = clusters.reduce((n, c) => n + c.members.length, 0);
    say("components", `FLATTENED: ${clusters.length} cluster(s) across ${members} components: see ${nativePath(join(pdScratchDir(cwd), "FLATTENED.generated.md"))}`, "warn");
  }

  // Never write into the (possibly read-only) project root — emit to the PD-owned scratch dir. A
  // failed write degrades to "no artifact", never a crash (mirrors surfaceCollisions).
  try {
    const dir = await ensureScratchDir(cwd);
    await writeFile(join(dir, "FLATTENED.generated.md"), md, "utf-8");
  } catch (e) {
    say("components", "Could not write FLATTENED.generated.md to scratch dir:", "warn", e);
  }
}

/** The unlisted, unowned base-layer rules as a report: every file with its rule count, most first. */
export function renderBaseLayerReport(outsideList: ReadonlyMap<string, number>, cwd: string): string {
  const files = [...outsideList].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const rules = files.reduce((n, [, count]) => n + count, 0);
  const lines = [
    "# Base layer: rules outside documentBase",
    "",
    "Rules that no component owns and that no `documentBase` entry lists. They are still linked beneath",
    "every preview. List a file in `documentBase` if it is meant to be global, or move its rules into the",
    "component they style. Derived on every start: never edit this file.",
    "",
  ];
  if (files.length === 0) return [...lines, "None.", ""].join("\n");
  lines.push(`${rules} rule(s) in ${files.length} file(s).`, "", "| Rules | File |", "|---:|---|");
  for (const [path, count] of files) lines.push(`| ${count} | \`${relative(cwd, path)}\` |`);
  return [...lines, ""].join("\n");
}

/**
 * Check each styles root's documentBase at startup. A listed path that names no file is a warning:
 * it is almost always a typo, and it would otherwise leave those rules out of the base layer
 * silently. Rules that no component owns and no documentBase lists still form the base layer; they
 * are summarised in one line, and listed file by file in BASE-LAYER.generated.md in the scratch dir.
 */
export async function surfaceDocumentBase(roots: readonly StyleRoot[], outsideList: ReadonlyMap<string, number>, cwd: string): Promise<void> {
  for (const root of roots) {
    for (const entry of missingDocumentBase(root.dir, root.base)) {
      say("sass", `documentBase "${entry}" matches no stylesheet in ${relative(cwd, root.dir) || "."}${root.source ? ` (${root.source})` : ""}`, "warn");
    }
  }
  const report = join(pdScratchDir(cwd), "BASE-LAYER.generated.md");
  try {
    await ensureScratchDir(cwd);
    await writeFile(report, renderBaseLayerReport(outsideList, cwd), "utf-8");
  } catch (e) {
    say("sass", "Could not write BASE-LAYER.generated.md to scratch dir:", "warn", e);
  }
  if (outsideList.size === 0) return;
  const files = [...outsideList].sort((a, b) => b[1] - a[1]);
  const rules = files.reduce((n, [, count]) => n + count, 0);
  const examples = files.slice(0, 3).map(([path]) => relative(cwd, path)).join(", ");
  say("sass", `base layer: ${rules} rule(s) from ${files.length} file(s) that no component owns and documentBase does not list, e.g. ${examples} (all listed in ${nativePath(report)})`);
}

/** Warn about asset roots that an earlier root with the same folder name hides (see
 *  shadowedAssetRoots): their files are never served, which otherwise goes unnoticed. */
export function surfaceAssetRoots(assetRoots: readonly string[], cwd: string): void {
  for (const { root, by } of shadowedAssetRoots(assetRoots)) {
    say("images", `assets: ${relative(cwd, root)} is hidden by ${relative(cwd, by) || "."}, which has the same folder name; its files are not served`, "warn");
  }
}

/** Warn when the configured default theme is none of the themes found in the project's or the
 *  packages' theme folders: previews would otherwise carry a data-theme nothing styles. */
/** The theme notes at start: each name themes.order lists that no theme has (the rest of the order still holds), and
 *  each pattern package whose theme switch the project's setting overrides. Warnings, never errors. */
export function surfaceThemeNotes(unknownOrder: readonly string[], switchNotes: readonly string[], unknownTitles: readonly string[] = []): void {
  for (const name of unknownOrder) {
    say("sass", `themes.order names "${name}", and no theme has that name: it is left out of the order`, "warn");
  }
  for (const name of unknownTitles) {
    say("sass", `themes.titles names "${name}", and no theme has that name: the title is not used`, "warn");
  }
  for (const note of switchNotes) say("sass", note, "warn");
}

export function surfaceDefaultTheme(defaultTheme: string | undefined, themeNames: readonly string[]): void {
  if (!defaultTheme || themeNames.includes(defaultTheme)) return;
  const available = themeNames.length ? `available: ${[...themeNames].sort().join(", ")}` : "no theme folder is configured or provided by a package";
  say("sass", `themes.default "${defaultTheme}" matches no theme; ${available}`, "warn");
}
