// Which components get a component page, at which route, in which group (site.kiosk).
//
// - Curated: `kiosk: true` in a component's .md, or in a folder's index.md for everything beneath it (the nearest one
//   wins, so a component's `kiosk: false` opts it out of its folder's), or listed in site.kiosk.components.
// - Never a private component (isPrivateNode, contracts): listing one in site.kiosk.components is a problem.
// - The route is site.kiosk.path, then the slug: `slug:` in the component's .md, else site.kiosk.slugs, else its
//   name (the id's last segment, without an ordering prefix). Two components with one slug, or a slug that is a page of
//   the site, stop the build, naming both: the fix is a slug, never a rename.
// - Groups: site.kiosk.sections in their order, each with the components under its folders; a component in none goes
//   to its top-level folder's group (titled as the Nav Rail titles it), after the sections.
//
// From the discovery and the .md files alone, so the pages are known before anything renders (pages.ts).

import { join } from "node:path";
import { privateComponentIds, type ComponentStatus, type ComponentTree, type DiscoveryMap, type TreeNode } from "@pattern-dump/contracts";
import { KIOSK_SLUG, suggest } from "@pattern-dump/config";
import { stripOrderPrefixes } from "@pattern-dump/discovery";
import { readFolderFile, type PatternDirs } from "../../pattern-dirs.js";
import { frontmatterBody, frontmatterString, readFrontmatter, type FrontmatterValue } from "../../frontmatter.js";
import { docParts, firstSentence } from "./content.js";
import { statusOf } from "../../component-meta.js";
import type { KioskConfig } from "../../server-config.js";
import { designFiles } from "../design-files.js";
import { Slugger } from "../slug.js";

/** The layouts the pages render with: a component's page, and the overview. */
export const COMPONENT_LAYOUT = "component";
export const OVERVIEW_LAYOUT = "components";

/** A curated component, as its page and the navigation know it. */
export interface CuratedComponent {
  id: string;
  title: string;
  status: ComponentStatus;
  slug: string;
  route: string;
  /** Its group's title. */
  section: string;
  /** `description:` from its .md, else its lead's first sentence (decision 19): the overview's and the page's. */
  description: string | null;
  /** `deprecated-use:` from its .md. */
  deprecatedUse: string | null;
}

/** One group of the overview and the navigation. */
export interface CuratedSection {
  title: string;
  /** Its heading's anchor in the overview. */
  anchor: string;
  components: CuratedComponent[];
}

export interface Curation {
  path: string;
  sections: CuratedSection[];
  /** Every curated component, by id. */
  byId: Map<string, CuratedComponent>;
  problems: string[];
}

export interface CurateInput {
  config: KioskConfig;
  tree: ComponentTree;
  discoveryMap: DiscoveryMap;
  patternDirs: PatternDirs;
  /** What else the site writes at `route` (site-output.ts, describeClaim), or undefined when nothing does. */
  taken(route: string): string | undefined;
}

const flag = (fm: Record<string, FrontmatterValue>): boolean | undefined => {
  const v = frontmatterString(fm, "kiosk");
  return v === "true" ? true : v === "false" ? false : undefined;
};

/** A component's name as a URL segment: the id's last segment, without an ordering prefix, in lower case. */
export function slugOfName(id: string): string {
  const name = stripOrderPrefixes(id.split("/").at(-1) ?? id).toLowerCase();
  return name.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "component";
}

export async function curate(input: CurateInput): Promise<Curation> {
  const { config, tree, discoveryMap, patternDirs } = input;
  const problems: string[] = [];
  const privateIds = privateComponentIds(tree.roots);
  const files = designFiles(discoveryMap);
  const textOf = async (id: string): Promise<string> => {
    const md = discoveryMap.get(id)?.mdPath;
    return md ? await files.text(md).catch(() => "") : "";
  };

  // Every component in tree order, with its top-level group and whether it is curated.
  const listed = new Set(config.components);
  const found: Array<{ node: TreeNode; root: TreeNode; fm: Record<string, FrontmatterValue>; text: string }> = [];
  const walk = async (nodes: readonly TreeNode[], root: TreeNode | undefined, inherited: boolean): Promise<void> => {
    for (const n of nodes) {
      const top = root ?? n;
      let on = inherited;
      if (n.kind === "group") {
        const index = await readFolderFile(patternDirs, join(n.path, "index.md"));
        on = (index !== null ? flag(readFrontmatter(index)) : undefined) ?? inherited;
      }
      if (n.kind === "component") {
        const text = await textOf(n.path);
        const fm = readFrontmatter(text);
        const own = flag(fm) ?? on;
        if ((own || listed.has(n.path)) && !privateIds.has(n.path)) found.push({ node: n, root: top, fm, text });
      }
      // A folder's flag reaches everything beneath it; a component's is its own (its sub-components have theirs).
      await walk(n.children ?? [], top, on);
    }
  };
  await walk(tree.roots, undefined, false);

  const ids = [...discoveryMap.keys()].filter(id => !id.includes("~"));
  for (const id of config.components) {
    if (privateIds.has(id)) problems.push(`site.kiosk.components lists "${id}", which is private: a private component gets no page`);
    else if (!discoveryMap.has(id) || id.includes("~")) {
      const near = suggest(id, ids);
      problems.push(`site.kiosk.components lists "${id}", which is no component${near ? `: did you mean "${near}"?` : ""}`);
    }
  }
  for (const id of Object.keys(config.slugs)) {
    if (!found.some(f => f.node.path === id)) problems.push(`site.kiosk.slugs names "${id}", which has no page (it isn't curated)`);
  }

  // Slugs and routes.
  const path = config.path;
  const bySlug = new Map<string, string>();
  const byId = new Map<string, CuratedComponent>();
  const sectionOf = (id: string): string | undefined =>
    config.sections.find(s => s.folders.map(f => f.replace(/\/+$/, "")).some(f => id === f || id.startsWith(`${f}/`)))?.title;
  for (const { node, root, fm, text } of found) {
    const id = node.path;
    const own = frontmatterString(fm, "slug");
    if (own !== undefined && !KIOSK_SLUG.test(own)) {
      problems.push(`${id}: slug "${own}" must be one URL segment of lower-case letters, digits and dashes, such as "button"`);
      continue;
    }
    const slug = own ?? config.slugs[id] ?? slugOfName(id);
    const other = bySlug.get(slug);
    if (other !== undefined) {
      problems.push(`${other} and ${id} would both have the component page ${path}${slug}/: give one of them a slug (slug: in `
        + `its .md, or site.kiosk.slugs for a pattern package's component)`);
      continue;
    }
    bySlug.set(slug, id);
    byId.set(id, {
      id, title: node.title, status: statusOf(fm), slug, route: `${path}${slug}/`, section: sectionOf(id) ?? root.title,
      description: frontmatterString(fm, "description") ?? firstSentence(docParts(frontmatterBody(text)).lead), deprecatedUse: frontmatterString(fm, "deprecated-use") ?? null,
    });
  }

  // A route the site already has.
  const routes = [[path, "the overview of the component pages"] as const, ...[...byId.values()].map(c => [c.route, `the component page of ${c.id}`] as const)];
  for (const [route, what] of routes) {
    const there = input.taken(route);
    if (there !== undefined) problems.push(`${what} would be at ${route}, which is ${there}: move that, or give the component pages another path (site.kiosk.path)`);
  }

  // Groups: the sections in their order, then the top-level folders in tree order.
  const titles = [...config.sections.map(s => s.title), ...tree.roots.map(r => r.title)];
  const slugger = new Slugger();
  const sections = [...new Set(titles)].map(title => ({ title, components: [...byId.values()].filter(c => c.section === title) }))
    .filter(s => s.components.length > 0).map(s => ({ ...s, anchor: slugger.slug(s.title) }));
  return { path, sections, byId, problems };
}
