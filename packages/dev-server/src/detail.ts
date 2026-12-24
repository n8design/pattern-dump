// Component detail — the payload behind /api/component/:id.
//
// The widest fan-out in the package: it reaches layout-mode, markdown, requires and the project
// graph (its Relationships fields are the graph's, graph/queries.ts). That direction is one-way by design — NOTHING may import this module, or the
// graph cycles.
//
// Two behaviours worth knowing before editing:
//
//  - VARIANT DOC FALLBACK (one edge, no recursion): a variant with no own .md inherits the BASE
//    component's doc body. Metadata does not inherit — title/description/status stay the variant's.
//    The fallback also fires when the variant's own .md is empty or unreadable, which is
//    indistinguishable from "absent" at this layer, and deliberately so.
//  - The inherited body also lands in `source.md`, so the raw markdown a variant reports is the
//    base's. Pinned by test/docs.spec.ts.

import type { PatternDirs } from "./pattern-dirs.js";
import { readFile } from "node:fs/promises";
import type {
  ComponentDetail, ComponentSource, ComponentStatus, DiscoveryMap,
  RelationshipsAvailable, VariantRef,
} from "@pattern-dump/contracts";
import { highlight, wrapWithCopyButton } from "@pattern-dump/renderer";
import { resolveLayoutMode } from "./layout-mode.js";
import { renderDoc } from "./markdown.js";
import { hasInlineStyles } from "./css-closure.js";
import type { ProjectGraph } from "./graph/build.js";
import { relationshipsOf } from "./graph/queries.js";
import { aggregateRequires } from "./requires.js";
import { frontmatterBody, frontmatterString, readFrontmatter } from "./frontmatter.js";
import { explicitStatusOf, statusOf } from "./component-meta.js";
import { workbenchOnly } from "./workbench-only.js";

/** A component's title as the Inspector shows it: its .md `title:`, else `name` (the last segment of its id). */
export function titleFromMd(rawMd: string, name: string): string {
  return frontmatterString(readFrontmatter(rawMd), "title") ?? name;
}

/**
 * A preview document's title: the component's title, a variant's name after it, then the workbench's name, separated
 * by " · " ("Button · secondary · Acme DS"). `componentId` may name the variant itself (`atoms/button~secondary`).
 */
export async function previewTitle(componentId: string, variant: string | undefined, discoveryMap: DiscoveryMap, workbench: string): Promise<string> {
  const tilde = componentId.indexOf("~");
  const baseId = tilde > 0 ? componentId.slice(0, tilde) : componentId;
  const shownVariant = variant ?? (tilde > 0 ? componentId.slice(tilde + 1) : undefined);
  const mdPath = discoveryMap.get(baseId)?.mdPath;
  const rawMd = mdPath ? await readFile(mdPath, "utf-8").catch(() => "") : "";
  const title = titleFromMd(rawMd, baseId.split("/").at(-1)!);
  return [title, ...(shownVariant ? [shownVariant] : []), workbench].join(" · ");
}

export async function buildComponentDetail(
  componentId: string,
  patternsDir: PatternDirs,
  renderFn: (input: { component: string; variant?: string }) => Promise<{ html: string }>,
  tracker: { css: string },
  defaultTheme?: string,
  flatNameToPath?: Map<string, string>,
  graph?: ProjectGraph,
  discoveryMap?: DiscoveryMap,
): Promise<ComponentDetail> {
  const parts    = componentId.split("/");
  const name     = parts[parts.length - 1];
  const category = parts[0];
  const entry    = discoveryMap?.get(componentId);

  let title = name;
  let description = "";
  let status: ComponentStatus = "draft";
  let statusSet = false;
  let deprecatedUse: string | undefined;
  let rawMd = "";

  if (entry?.mdPath) {
    try {
      rawMd = await readFile(entry.mdPath, "utf-8");
      const fm = readFrontmatter(rawMd);
      title = frontmatterString(fm, "title") ?? name;
      description = frontmatterString(fm, "description") ?? "";
      status = statusOf(fm);
      statusSet = explicitStatusOf(fm) !== null;
      deprecatedUse = frontmatterString(fm, "deprecated-use");
    } catch { /* no .md */ }
  }

  // Variant doc fallback: if this is a variant with no own doc, inherit the base component's doc.
  if (!rawMd && componentId.includes("~")) {
    const baseId = componentId.split("~")[0];
    const baseEntry = discoveryMap?.get(baseId);
    if (baseEntry?.mdPath) {
      try {
        rawMd = await readFile(baseEntry.mdPath, "utf-8");
      } catch { /* base .md unreadable — keep rawMd empty */ }
    }
  }

  const layout = await resolveLayoutMode(componentId, patternsDir, discoveryMap);

  // Derive variants from the discovery map: all ids matching <componentId>~*.
  const variantPrefix = `${componentId}~`;
  const variants: VariantRef[] = discoveryMap
    ? [...discoveryMap.keys()]
        .filter(id => id.startsWith(variantPrefix))
        .map(id => {
          const variantToken = id.slice(variantPrefix.length);
          return { name: variantToken };
        })
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  const hbsPath = entry?.hbsPath ?? "";
  let hbs = "";
  try { hbs = hbsPath ? await readFile(hbsPath, "utf-8") : ""; } catch { /* missing */ }
  const hbsHighlighted = wrapWithCopyButton(highlight(hbs, "handlebars"), hbs);

  let jsonStr: string | undefined;
  let jsonHighlighted: string | undefined;
  if (entry?.jsonPath) {
    try {
      jsonStr = await readFile(entry.jsonPath, "utf-8");
      jsonHighlighted = wrapWithCopyButton(highlight(jsonStr, "json"), jsonStr);
    } catch { /* no .json */ }
  }

  // schemaPath is set by discovery — no fallback to path reconstruction.
  let schemaStr: string | undefined;
  let schemaHighlighted: string | undefined;
  if (entry?.schemaPath) {
    try {
      schemaStr = await readFile(entry.schemaPath, "utf-8");
      schemaHighlighted = wrapWithCopyButton(highlight(schemaStr, "json"), schemaStr);
    } catch { /* no .schema.json */ }
  }

  const source: ComponentSource = {
    hbs,
    hbsHighlighted,
    ...(jsonStr !== undefined ? { json: jsonStr, jsonHighlighted } : {}),
    ...(schemaStr !== undefined ? { schema: schemaStr, schemaHighlighted } : {}),
    ...(rawMd ? { md: rawMd } : {}),
  };

  // What only the workbench shows (#286) stays here, its markers taken out; a marker without its pair is a diagnostic
  // (routes.ts, md-problems.ts).
  // The main reading of its front matter (frontmatter.ts), as everywhere else (#304).
  const stripFrontmatter = workbenchOnly(frontmatterBody(rawMd), "workbench").text.trim();
  const doc = stripFrontmatter
    ? await renderDoc(
        stripFrontmatter,
        (id, variant) => renderFn({ component: id, variant }).then(r => r.html),
        discoveryMap ?? new Map()
      )
    : undefined;

  // Aggregate requireScript / requireAssets from this component and its composed descendants.
  let requireScripts: string[] | undefined;
  let requireAssets: string[] | undefined;
  if (flatNameToPath && discoveryMap) {
    const requires = await aggregateRequires(componentId, patternsDir, flatNameToPath, discoveryMap);
    if (requires.scripts.length) requireScripts = requires.scripts;
    if (requires.assets.length)  requireAssets  = requires.assets;
  }

  // From the graph, in the fields' order; without one (a unit test of the rest), none.
  const fromGraph = graph
    ? relationshipsOf(graph, componentId)
    : { uses: [], usedBy: [], styleUses: [], styleUsesModules: [], styleModules: [], unattributedClasses: [], stylesheets: [], stylesClassesOf: [], classesStyledBy: [] };

  const relationships: RelationshipsAvailable = {
    available: true,
    uses:               fromGraph.uses,
    usedBy:             fromGraph.usedBy,
    styleUses:          fromGraph.styleUses,
    styleUsesModules:   fromGraph.styleUsesModules,
    styleModules:       fromGraph.styleModules,
    inlineStyles:       hasInlineStyles(hbs),
    // No utility framework is registered: always false.
    utilityClasses:     false,
    unattributedClasses: fromGraph.unattributedClasses,
    stylesheets:        fromGraph.stylesheets,
    stylesClassesOf:    fromGraph.stylesClassesOf,
    classesStyledBy:    fromGraph.classesStyledBy,
  };

  return {
    id: componentId,
    title,
    description,
    category,
    status,
    statusSet,
    layout,
    ...(deprecatedUse ? { deprecatedUse } : {}),
    variants,
    source,
    doc,
    ...(requireScripts ? { requireScripts } : {}),
    ...(requireAssets  ? { requireAssets  } : {}),
    relationships,
    diagnostics: [],  // populated by the HTTP handler after render()
  };
}
