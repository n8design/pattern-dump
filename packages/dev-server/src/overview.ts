// Folder overview — the gallery shown when a group node is selected in the Nav Rail, and the style guide's
// overview the workbench root shows without shell.start (buildRootOverview).
//
// Lists the PUBLIC components under a folder, taken from the folder's subtree in the component tree —
// so the overview and the Nav Rail cannot disagree about what is public, or about order.
//
// Explicit arguments; no server state.


import { join } from "@pattern-dump/contracts/path";
import { readFolderFile, type PatternDirs } from "./pattern-dirs.js";
import {
  isPrivateNode, type DiscoveryMap, type FolderOverview, type FolderOverviewFolder, type FolderOverviewItem, type LayoutMode,
} from "@pattern-dump/contracts";
import { stripOrderPrefixes } from "@pattern-dump/discovery";
import { FULL_CATEGORIES, previewModeOf } from "./layout-mode.js";
import { buildComponentTree, buildSubtree, hasPublicComponent, publicComponents } from "./component-tree.js";
import { renderDoc } from "./markdown.js";
import { frontmatterBody } from "./frontmatter.js";
import { workbenchOnly } from "./workbench-only.js";

type RenderFn = (input: { component: string; variant?: string }) => Promise<{ html: string }>;

export async function buildFolderOverview(
  folderPath: string,
  patternsDir: PatternDirs,
  renderFn: RenderFn,
  discoveryMap: DiscoveryMap
): Promise<FolderOverview> {
  const category  = folderPath.split("/")[0];
  const { doc, preview } = await folderDoc(folderPath, patternsDir, renderFn, discoveryMap);
  const folderLayout: LayoutMode = preview ?? (FULL_CATEGORIES.has(stripOrderPrefixes(category)) ? "full" : "centered");

  const components = await collectPublicLeaves(folderPath, patternsDir, discoveryMap);

  return { path: folderPath, doc, layout: folderLayout, components };
}

/**
 * The whole style guide's overview, which the workbench root shows when no shell.start is set: `patterns/index.md` as
 * its introduction, then the top folders in tree order, each with its own index.md text. A folder counts when the
 * Nav Rail shows it: not private (isPrivateNode, contracts) and with a public component beneath it.
 */
export async function buildRootOverview(
  patternsDir: PatternDirs,
  renderFn: RenderFn,
  discoveryMap: DiscoveryMap,
  overviewsEnabled: boolean
): Promise<FolderOverview> {
  const { doc } = await folderDoc("", patternsDir, renderFn, discoveryMap);
  const tree = await buildComponentTree(patternsDir, overviewsEnabled, discoveryMap);
  const folders: FolderOverviewFolder[] = [];
  for (const node of tree.roots) {
    if (node.kind !== "group" || isPrivateNode(node) || !hasPublicComponent(node)) continue;
    const { doc: text } = await folderDoc(node.path, patternsDir, renderFn, discoveryMap);
    folders.push({ path: node.path, title: node.title, hasOverview: node.hasOverview, ...(text ? { doc: text } : {}) });
  }
  return { path: "", ...(doc ? { doc } : {}), layout: "centered", components: [], folders };
}

/** A folder's index.md: its body rendered (absent when empty or missing), and the `preview:` layout it sets. */
async function folderDoc(
  folderPath: string,
  patternsDir: PatternDirs,
  renderFn: RenderFn,
  discoveryMap: DiscoveryMap
): Promise<{ doc?: string; preview?: LayoutMode }> {
  const rawIndex = await readFolderFile(patternsDir, join(folderPath, "index.md"));
  if (rawIndex === null) return {};
  const preview = previewModeOf(rawIndex);
  // The main reading of its front matter (frontmatter.ts), as everywhere else (#304).
  const stripped = workbenchOnly(frontmatterBody(rawIndex), "workbench").text.trim();
  if (!stripped) return { preview };
  try {
    const doc = await renderDoc(
      stripped,
      (id, variant) => renderFn({ component: id, variant }).then(r => r.html),
      discoveryMap
    );
    return { doc, preview };
  } catch { return { preview }; }
}

/** The public components at or under the folder, in TREE order — pre-order, so a component precedes
 *  its own sub-components, and siblings follow tree-order.ts. Derived from the tree rather than
 *  re-read, so the gallery lists exactly what the Nav Rail shows, in the same order. */
async function collectPublicLeaves(
  folderPath: string,
  patternsDir: PatternDirs,
  discoveryMap: DiscoveryMap
): Promise<FolderOverviewItem[]> {
  const root = await buildSubtree(folderPath, patternsDir, discoveryMap);
  return (root ? publicComponents(root) : []).map((node): FolderOverviewItem => ({
    id: node.path, title: node.title, status: node.status ?? "draft", statusSet: node.statusSet === true, layout: node.layout ?? "centered",
    ...(node.source ? { source: node.source } : {}),
  }));
}
