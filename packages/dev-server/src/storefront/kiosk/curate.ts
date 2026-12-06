// Which components get a component page, at which route, in which group (site.kiosk).
//
// - Curated: `kiosk: true` in a component's .md, or in a folder's index.md for everything beneath it (the nearest one
//   wins, so a component's `kiosk: false` opts it out of its folder's), or listed in site.kiosk.components.
// - Never a private component (isPrivateNode, contracts): listing one in site.kiosk.components is a problem.
// - The route is site.kiosk.path, then the slug: `slug:` in the component's .md, else site.kiosk.slugs, else its
//   name (the id's last segment, without an ordering prefix). Two components with one slug, or a slug that is a page of
//   the site, stop the build, naming both: the fix is a slug, never a rename.
// - Groups by purpose, never by folder (FEAT-KIOSK decision 21): a component's section is the one of site.kiosk.sections
//   that lists its id or a folder it is in, else `kiosk-section:` in its .md (a section of that title, after the
//   configured ones, A to Z); its own `kiosk: false` keeps it off every page, whatever the config lists. In two
//   configured sections stops the build, naming it. A page in no section is listed last, in a group "Components"
//   (with sections in the config, a warning names it); without any section that is the only group, and the pages
//   show no group level (`flat`). Every group lists its pages A to Z by title.
//
// From the discovery and the .md files alone, so the pages are known before anything renders (pages.ts).

import { join } from "node:path";
import { privateComponentIds, type ComponentStatus, type ComponentTree, type DiscoveryMap, type TreeNode } from "@pattern-dump/contracts";
import { KIOSK_SLUG, suggest } from "@pattern-dump/config";
import { stripOrderPrefixes } from "@pattern-dump/discovery";
import { readFolderFile, type PatternDirs } from "../../pattern-dirs.js";
import { frontmatterBody, frontmatterBodyOffset, frontmatterString, readFrontmatter, readFrontmatterStrict, type FrontmatterValue } from "../../frontmatter.js";
import { siteText, workbenchOnly } from "../../workbench-only.js";
import { readSeo, type SeoOverrides } from "../seo.js";
import { docParts, firstSentence } from "./content.js";
import { statusOf } from "../../component-meta.js";
import type { KioskConfig } from "../../server-config.js";
import { designFiles } from "../design-files.js";
import { Slugger } from "../slug.js";
import { slugLabel } from "../../label.js";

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
  /** `description:` from its .md alone, as written: what its meta description is, unless `seo:` overrides it. */
  authored: string | null;
  /** `seo:` from its .md (seo.ts), for search engines only; undefined without one. */
  seo?: SeoOverrides;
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
  /** The default group is the only one: the overview and the breadcrumb show no group level. */
  flat: boolean;
  problems: string[];
  /** What the build says once, without stopping (a `warning: ` prefix for a warning). */
  notes: string[];
}

export interface CurateInput {
  config: KioskConfig;
  tree: ComponentTree;
  discoveryMap: DiscoveryMap;
  patternDirs: PatternDirs;
  /** What else the site writes at `route` (site-output.ts, describeClaim), or undefined when nothing does. */
  taken(route: string): string | undefined;
}

/** The one group when nothing names a section. */
export const DEFAULT_SECTION = "Components";

/** Titles A to Z, the same on every machine; ids break a tie. */
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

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

  // Every curated component, in tree order.
  const listed = new Set(config.components);
  const found: Array<{ node: TreeNode; fm: Record<string, FrontmatterValue>; text: string }> = [];
  const walk = async (nodes: readonly TreeNode[], inherited: boolean): Promise<void> => {
    for (const n of nodes) {
      let on = inherited;
      if (n.kind === "group") {
        const index = await readFolderFile(patternDirs, join(n.path, "index.md"));
        on = (index !== null ? flag(readFrontmatter(index)) : undefined) ?? inherited;
      }
      if (n.kind === "component") {
        const text = await textOf(n.path);
        const fm = readFrontmatter(text);
        const own = flag(fm);
        // Its own `kiosk: false` wins over the folder's flag and the config's list.
        if (own !== false && ((own ?? on) || listed.has(n.path)) && !privateIds.has(n.path)) found.push({ node: n, fm, text });
      }
      // A folder's flag reaches everything beneath it; a component's is its own (its sub-components have theirs).
      await walk(n.children ?? [], on);
    }
  };
  await walk(tree.roots, false);

  const ids = [...discoveryMap.keys()].filter(id => !id.includes("~"));
  const noComponent = (at: string, id: string): void => {
    const near = suggest(id, ids);
    problems.push(`${at} lists "${id}", which is no component${near ? `: did you mean "${near}"?` : ""}`);
  };
  for (const id of config.components) {
    if (privateIds.has(id)) problems.push(`site.kiosk.components lists "${id}", which is private: a private component gets no page`);
    else if (!discoveryMap.has(id) || id.includes("~")) noComponent("site.kiosk.components", id);
  }
  config.sections.forEach((s, i) => {
    for (const id of s.components) if (!discoveryMap.has(id) || id.includes("~")) noComponent(`site.kiosk.sections[${i}].components`, id);
  });
  for (const id of Object.keys(config.slugs)) {
    if (!found.some(f => f.node.path === id)) problems.push(`site.kiosk.slugs names "${id}", which has no page (it isn't curated)`);
  }

  // Slugs and routes.
  const path = config.path;
  const bySlug = new Map<string, string>();
  const byId = new Map<string, CuratedComponent>();
  // The configured sections that hold an id: by the id itself, or a folder it is in.
  const configuredOf = (id: string): string[] => [...new Set(config.sections.filter(s => s.components.includes(id)
    || s.folders.map(f => f.replace(/\/+$/, "")).some(f => id === f || id.startsWith(`${f}/`))).map(s => s.title))];
  const ownSections = new Set<string>();
  const unsectioned: string[] = [];
  for (const { node, fm, text } of found) {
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
    const configured = configuredOf(id);
    const named = frontmatterString(fm, "kiosk-section");
    if (configured.length > 1) {
      const titles = configured.map(t => `"${t}"`);
      problems.push(`${id} is in more than one section, ${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}: list it in one (site.kiosk.sections)`);
      continue;
    }
    if (config.sections.length > 0 && !configured.length && named === undefined) unsectioned.push(id);
    const section = configured[0] ?? named ?? DEFAULT_SECTION;
    if (!configured.length && named !== undefined) ownSections.add(named);
    // seo: as a page's (frontmatter-contract.ts): only the site reads it, so a wrong one stops pd build, never the workbench.
    const maps = readFrontmatterStrict(text).maps;
    let seo: SeoOverrides | undefined;
    if (fm["seo"] !== undefined || maps["seo"] !== undefined) {
      const r = readSeo(maps["seo"]);
      problems.push(...r.problems.map(p => `${id}: ${p.message}`));
      seo = r.value;
    }
    // A workbench-only part's marker without its pair, in its .md or a variant's (#286): its file and line. pd build stops
    // on it, as on any page's problem; the part never reaches the page.
    for (const mdId of [id, ...[...discoveryMap.keys()].filter(k => k.startsWith(`${id}~`)).sort()]) {
      const mdPath = discoveryMap.get(mdId)?.mdPath;
      if (!mdPath) continue;
      const mdText = mdId === id ? text : await textOf(mdId);
      const offset = frontmatterBodyOffset(mdText);
      const file = mdPath.split(/[\\/]/).at(-1)!;
      problems.push(...workbenchOnly(frontmatterBody(mdText), "site").problems.map(p => `${mdId}: ${file}:${p.line + offset}: ${p.message}`));
    }
    const authored = frontmatterString(fm, "description") ?? null;
    byId.set(id, {
      id, title: frontmatterString(fm, "title") ?? slugLabel(id.split("/").pop()!), status: statusOf(fm), slug, route: `${path}${slug}/`, section,
      description: authored ?? firstSentence(docParts(siteText(frontmatterBody(text))).lead), authored, ...(seo ? { seo } : {}),
      deprecatedUse: frontmatterString(fm, "deprecated-use") ?? null,
    });
  }

  // A route the site already has.
  const routes = [[path, "the overview of the component pages"] as const, ...[...byId.values()].map(c => [c.route, `the component page of ${c.id}`] as const)];
  for (const [route, what] of routes) {
    const there = input.taken(route);
    if (there !== undefined) problems.push(`${what} would be at ${route}, which is ${there}: move that, or give the component pages another path (site.kiosk.path)`);
  }

  // Groups: the configured sections in their order, then those only a .md names, A to Z, then the default one.
  const configuredTitles = config.sections.map(s => s.title);
  const titles = [...configuredTitles, ...[...ownSections].filter(t => !configuredTitles.includes(t)).sort(collator.compare), DEFAULT_SECTION];
  const byTitle = (a: CuratedComponent, b: CuratedComponent): number => collator.compare(a.title, b.title) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const slugger = new Slugger();
  const sections = [...new Set(titles)].map(title => ({ title, components: [...byId.values()].filter(c => c.section === title).sort(byTitle) }))
    .filter(s => s.components.length > 0).map(s => ({ ...s, anchor: slugger.slug(s.title) }));
  const notes = unsectioned.length ? [`warning: ${unsectioned.length === 1 ? "1 component page is" : `${unsectioned.length} component pages are`} `
    + `in no section of site.kiosk.sections, so ${unsectioned.length === 1 ? "it is" : "they are"} listed last, under "${DEFAULT_SECTION}": ${unsectioned.join(", ")}`] : [];
  const flat = sections.length === 1 && sections[0]!.title === DEFAULT_SECTION;
  return { path, sections, byId, flat, problems, notes };
}
