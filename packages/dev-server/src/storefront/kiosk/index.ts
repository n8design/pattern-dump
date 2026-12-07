// Component pages (site.kiosk): one read-only documentation page per curated component and an overview of them,
// generated from the style guide and written by `pd build` as pages of the site, through the skin's layouts
// `component` and `components` (FEAT-KIOSK, FEAT-KIOSK-1.0, FINDINGS-kiosk-1.0). pd dev serves none: they are the
// published result, not a view to edit in.
//
//   kioskModel    which pages there are (curate.ts), checked against everything else the site writes
//   kioskBody     a page's markup (content.ts, markup.ts), for the layout's body slot
//   kioskNav      the navigation the layout writes (page.components): groups, each page with its status

import type { ComponentTree, DiscoveryMap, HandleMap, ThemeSwitch } from "@pattern-dump/contracts";
import { frontmatterBody } from "../../frontmatter.js";
import type { ProjectGraph } from "../../graph/build.js";
import type { PatternDirs } from "../../pattern-dirs.js";
import type { KioskConfig } from "../../server-config.js";
import type { PageHeading } from "../derived.js";
import { designFiles } from "../design-files.js";
import type { PageModel } from "../pages.js";
import { claimsOf, collisionOf, describeClaim } from "../site-output.js";
import { componentContent, docParts, ownText } from "./content.js";
export { firstSentence } from "./content.js";
import { COMPONENT_LAYOUT, curate, DEFAULT_SECTION, OVERVIEW_LAYOUT, type CuratedComponent, type Curation } from "./curate.js";
import { componentDescription, cutDescription, overviewDescription } from "./describe.js";
import type { SeoOverrides } from "../seo.js";
import { siteText } from "../../workbench-only.js";
import { componentMarkup, overviewMarkup, type ExampleThemes, type RenderMarkdown } from "./markup.js";
export type { ExampleThemes } from "./markup.js";

export { COMPONENT_LAYOUT, OVERVIEW_LAYOUT } from "./curate.js";
export { componentPageScript, COMPONENT_FRAMES } from "./script.js";

export interface KioskPage {
  route: string;
  role: "component" | "overview";
  layout: string;
  title: string;
  description: string | null;
  component?: CuratedComponent;
  /** What its meta description is made from (seo.ts, metaDescription): an author's `seo:` and `description:` from the
   *  component's .md, and Pattern Dump's own text below them (describe.ts): the lead's first sentence, else the
   *  template (`template`). The overview's is always the template: no file can give it one. */
  meta: { seo?: SeoOverrides; description?: string; generated: string; template: boolean };
}

export interface KioskModel {
  curation: Curation;
  /** Every page, by route: the overview first, then each component's in navigation order. */
  pages: Map<string, KioskPage>;
}

/** The overview's title. */
const OVERVIEW_TITLE = "Components";

export async function kioskModel(input: {
  config: KioskConfig; tree: ComponentTree; discoveryMap: DiscoveryMap; patternDirs: PatternDirs;
  layouts: ReadonlySet<string>; model: PageModel;
}): Promise<{ kiosk: KioskModel; problems: string[] }> {
  const claims = claimsOf(input.model);
  const taken = (route: string): string | undefined => {
    const file = input.model.files.get(route);
    if (file) return `the page ${route} (${file.path})`;
    const c = collisionOf(claims, `${route}index.html`);
    return c ? describeClaim(c) : undefined;
  };
  const curation = await curate({ config: input.config, tree: input.tree, discoveryMap: input.discoveryMap, patternDirs: input.patternDirs, taken });
  const problems = [...curation.problems];
  for (const [layout, what] of [[COMPONENT_LAYOUT, "each component's page"], [OVERVIEW_LAYOUT, "the overview of the component pages"]] as const) {
    if (!input.layouts.has(layout)) {
      problems.push(`site.kiosk asks for component pages, but the skin has no layout "${layout}" (${what}): add layouts/${layout}, `
        + `or mark a page or template pattern with "x-pd-layout": "${layout}"`);
    }
  }
  const pages = new Map<string, KioskPage>();
  const { product, descriptionSuffix: suffix } = input.config;
  const count = curation.sections.reduce((n, s) => n + s.components.length, 0);
  // The sections' titles, but not the default group's: "Components" names no section of its own.
  const firsts = curation.flat ? (curation.sections[0]?.components ?? []).map(c => c.title)
    : curation.sections.filter(s => s.title !== DEFAULT_SECTION).map(s => s.title);
  pages.set(curation.path, { route: curation.path, role: "overview", layout: OVERVIEW_LAYOUT, title: OVERVIEW_TITLE, description: null,
    meta: { generated: overviewDescription({ count, product, firsts, suffix }), template: true } });
  for (const s of curation.sections) for (const c of s.components) {
    const sentence = c.authored === null ? c.description : null;
    const generated = sentence !== null ? cutDescription(sentence)
      : componentDescription({ title: c.title, count, product, section: curation.flat || s.title === DEFAULT_SECTION ? undefined : s.title, suffix });
    pages.set(c.route, { route: c.route, role: "component", layout: COMPONENT_LAYOUT, title: c.title, description: c.description, component: c,
      meta: { ...(c.seo ? { seo: c.seo } : {}), ...(c.authored !== null ? { description: c.authored } : {}), generated, template: sentence === null } });
  }
  return { kiosk: { curation, pages }, problems };
}

/** One entry of the component navigation. */
export interface NavComponent { title: string; route: string; status: string | null; current: boolean }
export interface NavGroup { title: string; route: string; components: NavComponent[] }

/** The navigation a layout writes (page.components): each group, linked to its place in the overview (the overview itself when
 *  the default group is the only one), with its pages. */
export function kioskNav(kiosk: KioskModel, route: string): NavGroup[] {
  return kiosk.curation.sections.map(s => ({
    title: s.title, route: kiosk.curation.flat ? kiosk.curation.path : `${kiosk.curation.path}#${s.anchor}`,
    components: s.components.map(c => ({ title: c.title, route: c.route, status: c.status, current: c.route === route })),
  }));
}

export interface BodyDeps {
  discoveryMap: DiscoveryMap;
  handleMap: HandleMap;
  patternDirs: PatternDirs;
  graph: () => Promise<ProjectGraph>;
  workbenchUrl?: string;
  allowProperties: readonly string[];
  themes: (ExampleThemes & { switch: ThemeSwitch }) | undefined;
  titleOf(id: string): string;
  shown(path: string): string;
  markdown: RenderMarkdown;
  takenIds: readonly string[];
  /** Whether an example's render is closed dialogs only (closed-dialog.ts), by its id (a variant's with `~`). */
  closedDialog?(id: string): Promise<boolean>;
}

/** A page's markup and headings, and what the build says about it. */
export async function kioskBody(page: KioskPage, kiosk: KioskModel, deps: BodyDeps): Promise<{ html: string; headings: PageHeading[]; notes: string[] }> {
  const files = designFiles(deps.discoveryMap);
  if (page.role === "overview") {
    const cov = { components: 0, documented: 0, withText: 0, withSchema: 0, variants: 0, variantsWithText: 0 };
    // A text of its own, as a variant's page decides it (ownText): not a .md that only sets a title or status, nor one
    // whose text is all for the workbench.
    const hasText = async (path: string | undefined): Promise<boolean> =>
      !!path && ownText(await files.text(path).catch(() => "")) !== "";
    const undocumented: string[] = [], outside: string[] = [];
    for (const s of kiosk.curation.sections) for (const c of s.components) {
      const entry = deps.discoveryMap.get(c.id);
      cov.components++;
      if (await hasText(entry?.mdPath)) cov.withText++;
      if (entry?.schemaPath) cov.withSchema++;
      for (const [vid, ve] of deps.discoveryMap) {
        if (!vid.startsWith(`${c.id}~`)) continue;
        cov.variants++;
        if (await hasText(ve.mdPath)) cov.variantsWithText++;
      }
      const doc = docParts(siteText(frontmatterBody(entry?.mdPath ? await files.text(entry.mdPath).catch(() => "") : "")));
      // Documented: the documentation model's parts, as each page's "No documentation yet" notice counts them; the
      // overview's count and the build's note are the same test (#329).
      if (!doc.lead || doc.model["when to use"] === undefined || (doc.model["do"] === undefined && doc.model["don't"] === undefined)) undocumented.push(c.route);
      else cov.documented++;
      if (doc.other.length) outside.push(c.route);
    }
    // Missing docs never block (decision 12); the build says it once, with the pages (decision 19).
    const notes: string[] = [...kiosk.curation.notes];
    if (undocumented.length) notes.push(`warning: ${undocumented.length} component ${undocumented.length === 1 ? "page has" : "pages have"} no documentation yet (what it is, when to use it, do's and don'ts): ${undocumented.join(", ")}`);
    if (outside.length) notes.push(`${outside.length} component ${outside.length === 1 ? "page has" : "pages have"} headings outside the documentation model (When to use, When not to use, Do, Don't, Accessibility), shown after it: ${outside.join(", ")}`);
    const o = overviewMarkup(kiosk.curation, cov, c => c.description);
    return { ...o, notes };
  }
  const content = await componentContent(page.component!, {
    discoveryMap: deps.discoveryMap, handleMap: deps.handleMap, patternDirs: deps.patternDirs, graph: await deps.graph(),
    curation: kiosk.curation, ...(deps.workbenchUrl !== undefined ? { workbenchUrl: deps.workbenchUrl } : {}),
    allowProperties: deps.allowProperties, titleOf: deps.titleOf, shown: deps.shown,
  });
  const closedDialogs = new Set<string>();
  if (deps.closedDialog) {
    for (const id of [page.component!.id, ...content.variants.map(v => v.id)]) if (await deps.closedDialog(id)) closedDialogs.add(id);
  }
  const m = await componentMarkup(content, kiosk.curation, {
    markdown: deps.markdown, takenIds: deps.takenIds, closedDialogs,
    themes: deps.themes ? { names: deps.themes.names, default: deps.themes.default, ...(deps.themes.swatches ? { swatches: deps.themes.swatches } : {}),
      ...(deps.themes.built !== undefined ? { built: deps.themes.built } : {}) } : null,
  });
  return { html: m.html, headings: m.headings, notes: [] };
}
