// Front Matter CMS's configuration, generated from what Pattern Dump already knows (`pd front-matter`), so it can't
// drift from the layouts and components it describes:
//
//   - a content type per layout a page can use (not those of the pages the build writes itself), its fields from the layout's schema, plus the build's date, draft, tags and
//     categories (the declared ones as choices);
//   - a snippet per component with a schema: its `pd-` tag, with a field for each required value and its content;
//   - a page folder for the site's pages.
//
// Each is a file of its own under .frontmatter/config/, Front Matter's split configuration, named pd-*.json. A
// project's own frontmatter.json and its own split files stay untouched; pd-*.json files the project no longer
// has a layout or component for are removed. A page made from a content type carries `layout:` and
// `fmContentType:` (the field Front Matter selects the content type by), which the build reads as an editor's
// note and ignores.

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { PatternDumpConfig, SiteCategory, SiteTag } from "@pattern-dump/config";
import { privateComponentIds } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { buildComponentTree } from "../component-tree.js";
import { buildProjectGraph } from "../graph/standalone.js";
import { loadPatternPackages } from "../packages.js";
import { resolveServerConfig } from "../server-config.js";
import { RESERVED_KEYS, ASSEMBLY_KEYS } from "./frontmatter-contract.js";
import { layoutIndex } from "./layout-index.js";

/** Where Front Matter reads each kind of split file, from the project's root. */
export const FRONT_MATTER_DIRS = {
  contentTypes: ".frontmatter/config/taxonomy/contenttypes",
  snippets: ".frontmatter/config/content/snippets",
  pageFolders: ".frontmatter/config/content/pagefolders",
} as const;
const SCHEMA = (setting: string): string => `https://frontmatter.codes/config/${setting}.schema.json`;

type Json = Record<string, unknown>;
type Schema = { properties?: Record<string, Json>; required?: string[]; [key: string]: unknown };

/** What the files are made from. */
export interface FrontMatterInput {
  /** The layouts a page can name, each with its schema (or none). */
  layouts: readonly { name: string; schema: Schema | null }[];
  /** The components a page can place, each with its schema; a private one, or one without a schema, is left out. */
  components: readonly { id: string; schema: Schema | null; private: boolean }[];
  /** The site's declared tags and categories, by key; undefined when the site declares none. */
  tags?: Readonly<Record<string, SiteTag>> | undefined;
  categories?: Readonly<Record<string, SiteCategory>> | undefined;
  /** The pages folder, relative to the project's root, with "/". */
  pagesDir: string;
}

/** The files, by path from the project's root, and what was left out (and why), for the command's report. */
export interface FrontMatterFiles {
  files: Map<string, Json>;
  skipped: string[];
}

/** A field's label: its schema's title, else its key in sentence case ("perView" → "Per view"). */
const labelOf = (key: string, p: Json): string => typeof p["title"] === "string" ? p["title"]
  : (key.charAt(0).toUpperCase() + key.slice(1).replace(/[A-Z]/g, c => ` ${c.toLowerCase()}`));
const kebab = (key: string): string => key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
const typesOf = (p: Json): string[] => p["type"] === undefined ? [] : Array.isArray(p["type"]) ? p["type"] as string[] : [p["type"] as string];
const enumOf = (p: Json): string[] | undefined =>
  Array.isArray(p["enum"]) && p["enum"].every(v => typeof v === "string") ? p["enum"] as string[] : undefined;
const termChoices = (terms: Readonly<Record<string, { label?: string }>>) =>
  Object.entries(terms).map(([id, t]) => ({ id, title: t.label ?? id }));

/** A content type's field for one property of a layout's schema, or undefined for a value Front Matter has no form
 *  for (an object, or a list of anything but text). */
function fieldOf(key: string, p: Json, required: boolean): Json | undefined {
  const base: Json = { title: labelOf(key, p), name: key };
  if (typeof p["description"] === "string") base["description"] = p["description"];
  if (required) base["required"] = true;
  if (p["default"] !== undefined) base["default"] = p["default"];
  const types = typesOf(p);
  const choices = enumOf(p);
  if (choices) return { ...base, type: "choice", choices };
  if (types.includes("boolean")) return { ...base, type: "boolean" };
  if (types.includes("integer")) return { ...base, type: "number", numberOptions: { isDecimal: false } };
  if (types.includes("number")) return { ...base, type: "number", numberOptions: { isDecimal: true } };
  if (types.includes("string")) {
    if (p["format"] === "date") return { ...base, type: "datetime", dateFormat: "yyyy-MM-dd" };
    return { ...base, type: "string", ...(p["contentMediaType"] === "text/markdown" ? {} : { single: true }) };
  }
  if (types.includes("array")) {
    const items = (p["items"] ?? {}) as Json;
    const itemChoices = enumOf(items);
    if (itemChoices) return { ...base, type: "choice", choices: itemChoices, multiple: true };
    if (typesOf(items).includes("string") && items["x-pd-component"] === undefined) return { ...base, type: "list" };
  }
  return undefined;
}

/** The content type of a layout: its own fields, then the build's. */
function contentType(name: string, schema: Schema | null, input: FrontMatterInput, skipped: string[]): Json {
  const props = schema?.properties ?? {};
  const required = new Set(schema?.required ?? []);
  const content = typeof schema?.["x-pd-content"] === "string" ? schema["x-pd-content"] : "body";
  const own: Json[] = [];
  for (const [key, p] of Object.entries(props)) {
    // Filled by Pattern Dump, or the build's own (layouts may not declare those anyway).
    if (key === content || (ASSEMBLY_KEYS as readonly string[]).includes(key) || (RESERVED_KEYS as readonly string[]).includes(key)) continue;
    const field = fieldOf(key, p, required.has(key));
    if (field) own.push(field); else skipped.push(`layout "${name}": "${key}" has no form in Front Matter, set it in the file`);
  }
  const terms = (key: "tags" | "categories", declared: FrontMatterInput["tags"]): Json => declared
    ? { title: key === "tags" ? "Tags" : "Categories", name: key, type: "choice", multiple: true, choices: termChoices(declared) }
    : { title: key === "tags" ? "Tags" : "Categories", name: key, type: key };
  return {
    $schema: SCHEMA("taxonomy.contenttypes"),
    name,
    pageBundle: false,
    fields: [
      ...own,
      { title: "Date", name: "date", type: "datetime", dateFormat: "yyyy-MM-dd", isPublishDate: true },
      { title: "Draft", name: "draft", type: "boolean" },
      terms("tags", input.tags),
      terms("categories", input.categories),
      // Written into every page made from this content type: the layout it uses, and the content type it is.
      { title: "Layout", name: "layout", type: "string", default: name, hidden: true },
      { title: "Content type", name: "fmContentType", type: "string", default: name, hidden: true },
    ],
  };
}

/** The snippet of a component: its `pd-` tag with a field for each required value and for its content. */
function snippet(id: string, schema: Schema, skipped: string[]): Json | undefined {
  const tag = `pd-${id.replaceAll("/", "-")}`;
  const props = schema.properties ?? {};
  const content = typeof schema["x-pd-content"] === "string" ? schema["x-pd-content"] : undefined;
  const fields: Json[] = [];
  let attrs = "";
  for (const key of schema.required ?? []) {
    if (key === content) continue;
    const p = props[key] ?? {};
    const base: Json = { name: key, title: labelOf(key, p) };
    if (typeof p["description"] === "string") base["description"] = p["description"];
    const choices = enumOf(p);
    const types = typesOf(p);
    let field: Json | undefined;
    if (choices) field = { ...base, type: "choice", choices };
    else if (types.includes("boolean")) field = { ...base, type: "choice", choices: ["true", "false"] };
    else if (types.includes("string") || types.includes("number") || types.includes("integer")) field = { ...base, type: "string" };
    if (!field) {
      skipped.push(`component "${id}": "${key}" is required and has no form in a snippet (children or an object): no snippet`);
      return undefined;
    }
    if (p["default"] !== undefined) field["default"] = String(p["default"]);
    fields.push(field);
    attrs += ` ${kebab(key)}="[[${key}]]"`;
  }
  if (content) fields.push({ name: content, title: "Content", type: "string", default: "FM_SELECTED_TEXT" });
  const description = typeof schema["description"] === "string" ? schema["description"]
    : typeof schema["title"] === "string" ? schema["title"] : id;
  return {
    $schema: SCHEMA("content.snippets"),
    description,
    body: content ? [`<${tag}${attrs}>`, `[[&${content}]]`, `</${tag}>`] : [`<${tag}${attrs}></${tag}>`],
    fields,
  };
}

/** The files Front Matter reads, from what Pattern Dump knows. Pure: `writeFrontMatterConfig` reads and writes. */
export function frontMatterFiles(input: FrontMatterInput): FrontMatterFiles {
  const files = new Map<string, Json>();
  const skipped: string[] = [];
  for (const l of input.layouts) {
    files.set(`${FRONT_MATTER_DIRS.contentTypes}/pd-${l.name}.json`, contentType(l.name, l.schema, input, skipped));
  }
  for (const c of input.components) {
    if (c.private || !c.schema) continue;
    const s = snippet(c.id, c.schema, skipped);
    if (s) files.set(`${FRONT_MATTER_DIRS.snippets}/pd-${c.id.replaceAll("/", "-")}.json`, s);
  }
  files.set(`${FRONT_MATTER_DIRS.pageFolders}/pd-pages.json`, {
    $schema: SCHEMA("content.pagefolders"),
    title: "Pages",
    path: `[[workspace]]/${input.pagesDir}`,
    contentTypes: input.layouts.map(l => l.name),
  });
  return { files, skipped };
}

/** `pd front-matter`: reads the project as pd build does, writes the files, and removes the pd-*.json files of
 *  layouts and components it no longer has. Returns what it did, for the command to print. */
export async function writeFrontMatterConfig(config: PatternDumpConfig, root: string): Promise<{ written: string[]; removed: string[]; skipped: string[] }> {
  if (!config.site) throw new Error("pd front-matter writes Front Matter CMS's configuration for a site's pages: the project has no site (site.pagesDir)");
  const cfg = resolveServerConfig(config, root, {}, loadPatternPackages(config.packages, root));
  const discovery = await buildDiscoveryMap(cfg.patternRoots);
  const { discoveryMap } = discovery;
  const graph = await buildProjectGraph(cfg, { live: false, discovery });
  const tree = await buildComponentTree(cfg.patternDirs, cfg.overviewsEnabled, discoveryMap);
  const hidden = privateComponentIds(tree.roots);
  const schemaOf = async (id: string): Promise<Schema | null> => {
    const path = discoveryMap.get(id)?.schemaPath;
    if (!path) return null;
    try { return JSON.parse(await readFile(path, "utf8")) as Schema; } catch { return null; }
  };
  const layouts = await layoutIndex(discoveryMap);
  // The layouts of the pages the build writes itself (tag and category pages, the kiosk's): no page is written with them.
  const site = config.site;
  const generated = new Set([
    ...(site.tagPages === false ? [] : ["tag", "tags"]),
    ...(site.categoryPages === false ? [] : ["category", "categories"]),
    ...(site.kiosk ? ["component", "components"] : []),
  ]);
  const components: FrontMatterInput["components"][number][] = [];
  for (const node of graph.nodes.values()) {
    if (node.kind !== "component" || node.role !== "component") continue;
    const id = node.id.slice("component:".length);
    // Page-level patterns (Atomic Design's pages and templates) are whole pages, not parts a page places.
    if (/^(\d+-)?(pages|templates)\//.test(id)) continue;
    components.push({ id, schema: await schemaOf(id), private: hidden.has(id as never) });
  }
  const { files, skipped } = frontMatterFiles({
    layouts: await Promise.all(layouts.names.filter(name => !generated.has(name)).map(async name => ({ name, schema: await schemaOf(layouts.idOf(name)!) }))),
    components: components.sort((a, b) => a.id < b.id ? -1 : 1),
    tags: config.site.tags,
    categories: config.site.categories,
    pagesDir: relative(root, join(root, config.site.pagesDir)).split(sep).join("/"),
  });
  const written: string[] = [];
  for (const [path, json] of files) {
    const abs = join(root, path);
    await mkdir(join(abs, ".."), { recursive: true });
    await writeFile(abs, `${JSON.stringify(json, null, 2)}\n`, "utf8");
    written.push(path);
  }
  const removed: string[] = [];
  for (const dir of Object.values(FRONT_MATTER_DIRS)) {
    if (!existsSync(join(root, dir))) continue;
    for (const name of await readdir(join(root, dir))) {
      const path = `${dir}/${name}`;
      if (name.startsWith("pd-") && name.endsWith(".json") && !files.has(path)) { await rm(join(root, path)); removed.push(path); }
    }
  }
  return { written, removed, skipped };
}
