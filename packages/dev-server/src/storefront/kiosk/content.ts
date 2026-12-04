// What a component page shows, gathered from the style guide: the component's .md (its hand-written part), its
// variants, its anatomy, its styles and custom properties (the graph), what it accepts (its schema, else its sample
// data), and what it uses and what uses it. markup.ts writes it; nothing here writes HTML of the page's own.
//
// The hand-written part (FEAT-KIOSK decision 8, FINDINGS-kiosk-1.0 item 8): the lead paragraph (what it is), then the
// sections `## When to use`, `## When not to use`, `## Do`, `## Don't` and `## Accessibility`, each optional. Any other
// heading at that level is a section of its own after them, and is counted for the build's summary line.

import type { ComponentStatus, DiscoveryMap, HandleMap, LayoutMode } from "@pattern-dump/contracts";
import { readExampleHeight } from "@pattern-dump/renderer";
import { frontmatterBody, frontmatterString, readFrontmatter } from "../../frontmatter.js";
import { statusOf } from "../../component-meta.js";
import type { ProjectGraph } from "../../graph/build.js";
import { propertiesOf, relationshipsOf } from "../../graph/queries.js";
import { resolveLayoutMode } from "../../layout-mode.js";
import type { PatternDirs } from "../../pattern-dirs.js";
import { nameMatcher } from "../css-vocabulary.js";
import { designFiles } from "../design-files.js";
import { anatomyOf, type Anatomy, type AnatomyNode } from "./anatomy.js";
import { dataOf, type ComponentData } from "./data-table.js";
import type { CuratedComponent, Curation } from "./curate.js";
import { partLink, type PartLink } from "./part-link.js";

/** The base components of `ids`, once each, in their order, without `self`. */
const baseIds = (ids: readonly string[], self: string): string[] => [...new Set(ids.map(i => i.split("~")[0]!))].filter(i => i !== self);

const includedIds = (nodes: readonly AnatomyNode[]): string[] =>
  nodes.flatMap(n => n.kind === "include" ? (n.id ? [n.id] : []) : includedIds(n.children));

/** The model's sections, by the heading an author writes (compared without case). */
export const MODEL_SECTIONS = ["when to use", "when not to use", "do", "don't", "accessibility"] as const;
export type ModelSection = typeof MODEL_SECTIONS[number];
const ALIASES: Readonly<Record<string, ModelSection>> = { "dont": "don't", "don’t": "don't", "do's": "do" };

/** A part of the .md: its heading as written (none for the lead) and its markdown. */
export interface DocPart { heading: string; markdown: string }

export interface DocParts {
  /** The text before the first `##` heading: what it is. Empty when there is none. */
  lead: string;
  model: Partial<Record<ModelSection, string>>;
  /** Sections under headings outside the model, in their order. */
  other: DocPart[];
}

/** Split a .md body at its `##` headings (outside fenced code) into the lead, the model's sections and the rest. */
export function docParts(body: string): DocParts {
  const parts: DocPart[] = [{ heading: "", markdown: "" }];
  let fence: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) fence = fence === null ? f[1]![0]! : fence === f[1]![0] ? null : fence;
    const h = fence === null ? /^##\s+(.+?)\s*#*\s*$/.exec(line) : null;
    if (h) parts.push({ heading: h[1]!, markdown: "" });
    else parts.at(-1)!.markdown += `${line}\n`;
  }
  const out: DocParts = { lead: parts[0]!.markdown.replace(/^\s*#\s+.*\n/, "").trim(), model: {}, other: [] };
  for (const p of parts.slice(1)) {
    const key = p.heading.toLowerCase();
    const model = (MODEL_SECTIONS as readonly string[]).includes(key) ? key as ModelSection : ALIASES[key];
    if (model && out.model[model] === undefined) out.model[model] = p.markdown.trim();
    else out.other.push({ heading: p.heading, markdown: p.markdown.trim() });
  }
  return out;
}

/** Markdown inline syntax taken off a line of text: images go, links and autolinks keep their text, code spans,
 *  emphasis, strikethrough and HTML tags their content, escapes their character. */
function plainInline(line: string): string {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<((?:https?|mailto):[^>\s]+)>/g, "$1")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(^|[^\w*])[*_](?=\S)(.+?)(?<=\S)[*_](?![\w*])/g, "$1$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, "$1");
}

/** A source path in a lead: a package path (`@n8d/htwoo-core/components/base`), a relative one (`./x.scss`), or a path to
 *  a style, template or data file (`atoms/button.scss`). A reader's description never shows one. Prose with slashes
 *  ("small/medium/large", "React/Vue.js", a web address) is no source path (review finding 1). */
const SOURCE_PATH = /^(?:@[\w.-]+\/\S+|\.{1,2}\/\S*|[\w.-]+(?:\/[\w.-]+)+\.(?:s?css|sass|less|hbs|json|md))$/;
function withoutSourcePaths(text: string): string {
  const words: string[] = [];
  for (const word of text.split(" ")) {
    // A path in brackets or quotes is a path too (#177): `(./x.scss)`, `"@scope/pkg/x"`.
    const [, open, bare, end] = /^([(["'“‘]*)(.*?)([)\]"'”’.,;:!?]*)$/.exec(word)!;
    if (bare!.includes("://") || !SOURCE_PATH.test(bare!)) words.push(word);
    // The path goes, with what wraps it on this word; a closer whose opener is on a word before stays, as does a
    // sentence's end, on the word before: "(from ./x.scss)." is "(from).".
    else {
      let wraps = open!.length;
      let rest = "";
      for (const c of end!) {
        if (wraps > 0 && /[)\]"'”’]/.test(c)) wraps--;
        else rest += c;
      }
      if (rest && words.length) words[words.length - 1] += rest;
    }
  }
  return words.join(" ");
}

/** A paragraph's lines as plain text, its source paths taken off; empty when nothing is left. A backslash at the very
 *  end of a line with another line after it is a hard break (CommonMark), not text; at the paragraph's last line, or
 *  before trailing spaces, it is text (#177). An escaped backslash, `\\`, stays. */
const paragraphText = (lines: readonly string[]): string =>
  withoutSourcePaths(plainInline(lines.map((l, i) => (i < lines.length - 1 ? l.replace(/(?<!\\)((?:\\\\)*)\\$/, "$1") : l)).join(" "))
    .replace(/\s+/g, " ").trim()).trim();

/**
 * The first sentence of a lead, as plain text: the overview's description of a component without one (decision 19).
 * Headings (ATX and setext), fenced code, tables and thematic breaks are skipped, never read as the description;
 * the first paragraph with text left is taken, with list and quote markers, hard breaks, inline Markdown and source
 * paths taken off (hTWOo's `**Main Component**\` over a package path).
 */
export function firstSentence(markdown: string): string | null {
  // A file saved with CRLF keeps no \r on a line: a hard break's backslash must end the line it is on.
  const lines = markdown.split(/\r?\n/);
  let fence: string | null = null;
  let paragraph: string[] = [];
  let text = "";
  for (let i = 0; i < lines.length && !text; i++) {
    const line = lines[i]!;
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      // A code block ends the paragraph, as a heading does.
      if (fence === null && paragraph.length) { text = paragraphText(paragraph); paragraph = []; if (text) break; }
      fence = fence === null ? f[1]![0]! : fence === f[1]![0] ? null : fence;
      continue;
    }
    if (fence !== null) continue;
    const blank = !line.trim();
    const skipped = /^\s{0,3}#{1,6}(\s|$)/.test(line) || /^\s{0,3}(=+|-+|\*{3,}|_{3,})\s*$/.test(line) || /^\s*\|/.test(line)
      // A setext heading's text: the line before its underline.
      || (i + 1 < lines.length && /^\s{0,3}(=+|-+)\s*$/.test(lines[i + 1]!) && !blank);
    if (blank || skipped) {
      // A paragraph that is only a path (review finding 2) gives way to the next one.
      if (paragraph.length) { text = paragraphText(paragraph); paragraph = []; }
      continue;
    }
    paragraph.push(line.replace(/^\s*(?:>\s?)+/, "").replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ""));
  }
  if (!text && paragraph.length) text = paragraphText(paragraph);
  if (!text) return null;
  const m = /^(.+?[.!?])(\s|$)/.exec(text);
  return m ? m[1]! : text;
}

export interface VariantContent {
  /** The variant token. */
  name: string;
  id: string;
  title: string;
  /** Its own status, when its .md sets one. */
  status: ComponentStatus | null;
  /** Its own .md body, else null: the base's documentation applies (the locked fallback), and coverage counts it as
   *  not documented. */
  markdown: string | null;
}

export interface PropertyLine {
  name: string;
  /** The var() fallback, as written, when its uses give one. */
  fallback: string | null;
  /** Where it is declared: the themes' files, for a theme property. */
  from: string[];
}

export interface ComponentContent {
  curated: CuratedComponent;
  hasMd: boolean;
  doc: DocParts;
  layout: LayoutMode;
  exampleHeight: number | null;
  variants: VariantContent[];
  anatomy: Anatomy | null;
  /** Each component the anatomy includes, by id, as its link. */
  includes: Record<string, PartLink>;
  /** The template the anatomy is derived from, as named on the page (its file name). */
  template: string | null;
  stylesheets: string[];
  /** Custom properties the component reads that a theme declares: the tokens it uses. */
  themeProperties: PropertyLine[];
  /** Custom properties a user sets to adjust it: no theme or stylesheet declares them (a template's style attribute
   *  may set them), or styles.allowProperties lists them. "Adjust with", decision 20. */
  apiProperties: PropertyLine[];
  /** The rest: properties its own stylesheets declare and read. */
  otherProperties: PropertyLine[];
  data: ComponentData;
  uses: PartLink[];
  usedBy: PartLink[];
  /** The replacement `deprecated-use` names, linked when it has a page. */
  replacement: PartLink | { title: string; href: null; id: null; where: "none" } | null;
  /** The style guide's page for it, when the site publishes one. */
  workbenchHref: string | null;
}

export interface ContentDeps {
  discoveryMap: DiscoveryMap;
  handleMap: HandleMap;
  patternDirs: PatternDirs;
  graph: ProjectGraph;
  curation: Curation;
  /** Where the style guide is published, ending with "/"; absent when the site publishes none. */
  workbenchUrl?: string;
  allowProperties: readonly string[];
  /** A component's title, by id (the tree's). */
  titleOf(id: string): string;
  /** A file as the page names it: from the project's root, or a package's name, never a machine path. */
  shown(path: string): string;
}

export async function componentContent(curated: CuratedComponent, deps: ContentDeps): Promise<ComponentContent> {
  const { discoveryMap, graph } = deps;
  const files = designFiles(discoveryMap);
  const id = curated.id;
  const entry = discoveryMap.get(id);
  const mdText = entry?.mdPath ? await files.text(entry.mdPath).catch(() => "") : "";
  const schema = entry?.schemaPath ? (await files.schema<Record<string, unknown>>(entry.schemaPath)).schema : undefined;

  const variants: VariantContent[] = [];
  for (const vid of [...discoveryMap.keys()].filter(k => k.startsWith(`${id}~`)).sort()) {
    const ve = discoveryMap.get(vid)!;
    const vmd = ve.mdPath ? await files.text(ve.mdPath).catch(() => null) : null;
    const fm = vmd !== null ? readFrontmatter(vmd) : {};
    variants.push({
      name: vid.slice(id.length + 1), id: vid,
      title: frontmatterString(fm, "title") ?? vid.slice(id.length + 1),
      status: vmd !== null && frontmatterString(fm, "status") !== undefined ? statusOf(fm) : null,
      markdown: vmd !== null ? frontmatterBody(vmd).trim() : null,
    });
  }

  // Custom properties: a theme's, the user's to set (API), or the component's own.
  const allowed = nameMatcher(deps.allowProperties);
  const themeProperties: PropertyLine[] = [], apiProperties: PropertyLine[] = [], otherProperties: PropertyLine[] = [];
  for (const p of propertiesOf(graph, id)) {
    const uses = [...p.own, ...p.context];
    const fallbacks = [...new Set(uses.flatMap(u => u.fallback !== undefined ? [u.fallback] : []))];
    const line = (from: string[]): PropertyLine => ({ name: p.name, fallback: fallbacks.length === 1 ? fallbacks[0]! : null, from });
    const themes = p.declaredBy.filter(d => d.source === "theme");
    if (themes.length) themeProperties.push(line([...new Set(themes.map(d => deps.shown(d.file)))]));
    // Set in a template's style attribute, or left to the user: no stylesheet declares it.
    else if (p.declaredBy.every(d => d.source === "inline") || allowed(p.name)) apiProperties.push(line([]));
    else otherProperties.push(line([...new Set(p.declaredBy.map(d => deps.shown(d.file)))]));
  }

  const rel = relationshipsOf(graph, id);
  const deprecatedUse = curated.deprecatedUse;
  let replacement: ComponentContent["replacement"] = null;
  if (deprecatedUse !== null) {
    replacement = discoveryMap.has(deprecatedUse) ? partLink(deprecatedUse, deps) : { title: deprecatedUse, href: null, id: null, where: "none" };
  }
  const height = readExampleHeight(schema).height;
  const anatomy = await anatomyOf(id, discoveryMap, deps.handleMap);
  return {
    curated,
    hasMd: Boolean(entry?.mdPath),
    doc: docParts(frontmatterBody(mdText)),
    layout: await resolveLayoutMode(id, deps.patternDirs, discoveryMap),
    exampleHeight: height ?? null,
    variants,
    anatomy,
    includes: Object.fromEntries(includedIds(anatomy?.nodes ?? []).map(i => [i, partLink(i, deps)])),
    template: entry?.hbsPath ? entry.hbsPath.split(/[\\/]/).at(-1)! : null,
    // External sheets are named by their URL; every file by its place in the project, never a machine path.
    stylesheets: [...new Set(rel.stylesheets.filter(s => s.source !== "inline").map(s => s.source === "external" ? s.file : deps.shown(s.file)))],
    themeProperties, apiProperties, otherProperties,
    data: await dataOf(id, schema, variants.map(v => v.id), discoveryMap, deps),
    // Components, once each: a variant counts as its base (its page, or its place in the style guide).
    uses: baseIds(rel.uses, id).map(u => partLink(u, deps)),
    usedBy: baseIds(rel.usedBy, id).map(u => partLink(u, deps)),
    replacement,
    workbenchHref: deps.workbenchUrl !== undefined ? `${deps.workbenchUrl}${id}` : null,
  };
}
