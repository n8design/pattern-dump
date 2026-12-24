// Design tokens as data (1.0): the custom properties the document base layer and the themes declare, each with its
// value per theme, where it is declared, the components that read it, and what the DTCG file beside the styles says
// of it (description, type, deprecation). The MCP tool `tokens`, GET /api/tokens and the audit's token section all
// read `projectTokens`.
//
// - A token is a custom property declared in a rule whose selector is `:root` or `html` (css-tokens.ts `rootScope`), in
//   the base layer or in a theme, any name; in a theme also on its own `[data-theme=name]`. With themes.switch
//   "attribute" (every theme's sheet linked at once) a theme's `:root` declarations apply in every theme.
// - CSS is the source of the values (css-tokens.ts `resolveLayers`): per theme the base layer, then the theme's
//   declarations over it, `var()` followed. A value that can't be resolved is reported, not guessed.
// - The DTCG file is optional. A path joined with `-` and prefixed `--` is the custom property (`color.border` is
//   `--color-border`); `$extensions["design.pattern-dump"].property` names another.
// - The findings (TOKEN_FINDING_CODES) are the project's own tokens' only: a pattern package's are its own audit's.
//   Without a DTCG file the undescribed tokens are one note, not a finding each.

import { readFile } from "node:fs/promises";
import { dirname, resolve, fileURLToPath } from "@pattern-dump/contracts/path";
import postcss from "postcss";
import * as sass from "sass";
import { SourceMapConsumer } from "source-map";
import { sassPackageOptions } from "@pattern-dump/build";
import {
  GRAPH_VERSION,
  type AuditTokens, type GraphEdge, type GraphOrigin, type TokenEntry, type TokenFindingCode, type TokensAnswer,
} from "@pattern-dump/contracts";
import { declarationSites, resolveLayers, rootScope, scopedDeclarations, type ScopedDeclaration, type TokenSite } from "./css-tokens.js";
import type { ProjectGraph } from "./graph/build.js";
import type { GraphTheme } from "./graph/inputs.js";
import type { StyleRoot } from "./server-config.js";
import type { AllStyleData } from "./style-index.js";
import { themeScheme } from "./themes.js";

export interface TokenSources {
  style: AllStyleData;
  /** The style roots, the project's first: each one's DTCG file (StyleRoot.tokens) and pattern package. */
  styleRoots: readonly StyleRoot[];
  /** The themes in the picker's order, with their compiled CSS (graphThemes). */
  themes: readonly GraphTheme[];
  graph: ProjectGraph;
  /** How a file is named (display-path.ts), as the graph names it. */
  display: (absPath: string) => string;
  /** Each theme's name for people (themes.titles), by its file name. */
  themeTitles?: Readonly<Record<string, string>>;
  /** The default theme: a DTCG `$value` is compared with the CSS value in it. */
  defaultTheme?: string | undefined;
  /** themes.switch: with "attribute" every theme's stylesheet is linked at once, so a theme's `:root` declarations
   *  apply in every theme, and only its `[data-theme=name]` rule is its own; with "stylesheet" (hTWOo's themes) only
   *  the chosen theme's sheet is linked, and all of it is that theme's. */
  themeSwitch?: "attribute" | "stylesheet" | undefined;
}

export interface ProjectTokens {
  answer: TokensAnswer;
  audit: AuditTokens;
}

/** The DTCG extension key that names a token's custom property where the path doesn't map. */
export const DTCG_EXTENSION = "design.pattern-dump";

/** One token a DTCG file describes. `value`: its `$value` as CSS text, when it has one that can be compared. */
export interface DtcgEntry {
  path: string;
  property: string;
  description: string | null;
  type: string | null;
  deprecated: boolean | string;
  value?: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A `$value` as CSS text, or undefined when it is none that compares (an alias, a composite). */
function dtcgValueText(value: unknown): string | undefined {
  if (typeof value === "string") return /^\{.*\}$/.test(value.trim()) ? undefined : value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value) && value.every(v => typeof v === "string")) return value.join(", ");
  if (isObject(value)) {
    if (typeof value["hex"] === "string") return value["hex"];
    if (typeof value["value"] === "number" && typeof value["unit"] === "string") return `${value["value"]}${value["unit"]}`;
  }
  return undefined;
}

/**
 * The tokens a DTCG file describes, in document order. A token is an object with a `$value`, or one that has no child
 * group or token (`$value` is optional here: CSS has the values). A group's `$type` is its tokens' unless they have
 * their own. Throws on text that isn't a JSON object.
 */
export function readDtcg(text: string): DtcgEntry[] {
  const json: unknown = JSON.parse(text);
  if (!isObject(json)) throw new Error("it is not a JSON object of groups and tokens");
  const out: DtcgEntry[] = [];
  const walk = (node: Record<string, unknown>, path: string[], inherited: string | null): void => {
    const children = Object.entries(node).filter(([k, v]) => !k.startsWith("$") && isObject(v)) as Array<[string, Record<string, unknown>]>;
    const type = typeof node["$type"] === "string" ? node["$type"] : inherited;
    if (path.length > 0 && ("$value" in node || children.length === 0)) {
      const ext = isObject(node["$extensions"]) ? node["$extensions"][DTCG_EXTENSION] : undefined;
      const named = isObject(ext) && typeof ext["property"] === "string" ? ext["property"] : undefined;
      const deprecated = node["$deprecated"];
      const value = dtcgValueText(node["$value"]);
      out.push({
        path: path.join("."),
        property: named ?? `--${path.join("-")}`,
        description: typeof node["$description"] === "string" && node["$description"].trim() !== "" ? node["$description"] : null,
        type,
        deprecated: typeof deprecated === "string" ? deprecated : deprecated === true,
        ...(value !== undefined ? { value } : {}),
      });
      return;
    }
    for (const [key, child] of children) walk(child, [...path, key], type);
  };
  walk(json, [], null);
  return out;
}

/** A value in one spelling, to compare: lower case, no quotes, no space inside parentheses or around commas. */
const comparable = (v: string): string => v.toLowerCase().replace(/["']/g, "").replace(/\s+/g, " ")
  .replace(/\s*([(),/])\s*/g, "$1").trim();

/** A theme's own selector, `[data-theme=name]` in any quoting (themes.ts). */
const themeSelector = (name: string) => (selectors: string[]): boolean =>
  selectors.some(s => s.replace(/=\s*(["'])(.*?)\1\s*\]/g, "=$2]").replace(/\s+/g, "") === `[data-theme=${name}]`);

/** Where each token a theme declares was written: its file compiled again with a source map, kept by its file and CSS
 *  (a save that changes no theme compiles none again). Empty when it doesn't compile. */
const themeSitesKept = new Map<string, TokenSite[]>();
function themeSites(theme: GraphTheme): TokenSite[] {
  const key = `${theme.file}\u0000${theme.css}`;
  let sites = themeSitesKept.get(key);
  if (sites) return sites;
  sites = [];
  try {
    const compiled = sass.compile(theme.file, { sourceMap: true, ...sassPackageOptions(theme.file) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const consumer = new SourceMapConsumer(compiled.sourceMap as any);
    const inScope = (selectors: string[]): boolean => rootScope(selectors) || themeSelector(theme.name)(selectors);
    const originOf = (decl: postcss.Declaration): { file: string; line: number } | null => {
      const pos = decl.source?.start;
      if (!pos) return null;
      const original = consumer.originalPositionFor({ line: pos.line, column: pos.column - 1 });
      if (!original.source || original.line === null) return null;
      const file = original.source.startsWith("file://") ? fileURLToPath(original.source) : resolve(dirname(theme.file), original.source);
      return { file, line: original.line };
    };
    postcss.parse(compiled.css).each(node => { sites!.push(...declarationSites(node, inScope, originOf)); });
  } catch { /* a theme that doesn't compile is reported where it is compiled */ }
  if (themeSitesKept.size >= 200) themeSitesKept.clear();
  themeSitesKept.set(key, sites);
  return sites;
}

/** A DTCG file as read: its entries, or why it can't be read; `missing` when there is no file. */
type DtcgRead = { entries: DtcgEntry[] } | { problem: string } | { missing: true };

async function readDtcgFile(file: string): Promise<DtcgRead> {
  let text: string;
  try { text = await readFile(file, "utf8"); } catch (e) {
    // Only a file that isn't there is missing: one that can't be read (a folder, no permission) says why.
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { missing: true };
    return { problem: e instanceof Error ? e.message : String(e) };
  }
  try { return { entries: readDtcg(text) }; } catch (e) { return { problem: e instanceof Error ? e.message : String(e) }; }
}

/** The components that read each custom property, through the classes their templates write (propertiesOf, from the
 *  property's side), or with a rule of their own stylesheet that styles no class; and the base styles that read it
 *  in a rule of no class (a stylesheet of no component, not a theme), by file and selector. */
function readersOf(graph: ProjectGraph): { readers: Map<string, Set<string>>; base: Map<string, Map<string, { file: string; selector: string }>> } {
  const readers = new Map<string, Set<string>>();
  const base = new Map<string, Map<string, { file: string; selector: string }>>();
  const add = (property: string, component: string): void => {
    let set = readers.get(property);
    if (!set) readers.set(property, set = new Set());
    set.add(component);
  };
  const addBase = (property: string, file: string, selector: string): void => {
    let map = base.get(property);
    if (!map) base.set(property, map = new Map());
    map.set(JSON.stringify([file, selector]), { file, selector });
  };
  for (const [nodeId, edges] of graph.in) {
    if (!nodeId.startsWith("property:")) continue;
    const name = nodeId.slice("property:".length);
    for (const e of edges as GraphEdge[]) {
      if (e.kind !== "uses-property") continue;
      const from = graph.nodes.get(e.from);
      if (from?.kind === "stylesheet") {
        if (from.component) add(name, from.component.split("~")[0]!);
        else if (from.source !== "theme" && from.source !== "external") addBase(name, from.file, e.selector.replace(/\s+/g, " "));
        continue;
      }
      for (const b of graph.in.get(e.from) ?? []) {
        if (b.kind === "borrows" && b.from.startsWith("component:")) add(name, b.from.slice("component:".length));
      }
    }
  }
  return { readers, base };
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The project's design tokens: the answer the MCP tool and /api/tokens give, and the audit's token section. */
export async function projectTokens(src: TokenSources): Promise<ProjectTokens> {
  const { style, styleRoots, themes, graph, display } = src;
  const projectRoot = styleRoots[0];
  // The base layer as the cascade has it (packages first, the project last), and each root's own names.
  const baseDecls = scopedDeclarations(style.baseCss, rootScope);
  const baseNames = new Map<string, Set<string>>();
  for (const [source, css] of style.baseCssBySource) baseNames.set(source, new Set(scopedDeclarations(css, rootScope).map(d => d.prop)));
  const themeDecls = new Map<string, ScopedDeclaration[]>(themes.map(t => [t.name,
    scopedDeclarations(t.css, s => rootScope(s) || themeSelector(t.name)(s))]));

  const names = new Set<string>(baseDecls.map(d => d.prop));
  for (const decls of themeDecls.values()) for (const d of decls) names.add(d.prop);

  // Where a token comes from: the first pattern package whose base layer or theme declares it, else the project.
  const packageSources = styleRoots.slice(1).map(r => r.source!).filter(Boolean);
  const originOf = (name: string): GraphOrigin => {
    for (const source of packageSources) if (baseNames.get(source)?.has(name)) return { package: source };
    for (const t of themes) if (t.source && themeDecls.get(t.name)!.some(d => d.prop === name)) return { package: t.source };
    return { project: true };
  };

  // The values: one resolution per theme (or one without themes), each name looked up in it.
  type Row = TokenEntry["values"][number];
  const rowsOf: Array<(name: string) => Row[]> = [];
  const answerThemes: TokensAnswer["themes"] = [];
  const rowsFrom = (theme: string | null, schemes: Array<"light" | "dark">, layers: ScopedDeclaration[][]) => {
    const { tokens, unresolved } = resolveLayers(layers);
    const declared = new Set(layers.flat().map(d => d.prop));
    return (name: string): Row[] => schemes.map(scheme => {
      const v = tokens.get(name);
      if (v) return { theme, scheme, value: v[scheme] };
      const problem = unresolved.get(name) ?? (declared.has(name) ? "it is declared only inside another at-rule" : `the theme "${theme}" doesn't declare it`);
      return { theme, scheme, value: null, problem };
    });
  };
  if (themes.length === 0) {
    // Without themes, a dark row only when the project has a dark scheme: some token's dark value differs from its
    // light one (light-dark(), a prefers-color-scheme: dark rule). Otherwise one row, the light one.
    const both = rowsFrom(null, ["light", "dark"], [baseDecls]);
    const hasDark = [...names].some(n => { const [light, dark] = both(n); return light!.value !== dark!.value; });
    rowsOf.push(hasDark ? both : name => both(name).slice(0, 1));
  }
  for (const t of themes) {
    const scheme = themeScheme(t.name, t.css).scheme ?? null;
    const title = src.themeTitles?.[t.name];
    answerThemes.push({ name: t.name, scheme, ...(title ? { title } : {}) });
    const layers = src.themeSwitch === "stylesheet" ? [baseDecls, themeDecls.get(t.name)!]
      : [baseDecls, ...themes.map(o => scopedDeclarations(o.css, rootScope)), scopedDeclarations(t.css, themeSelector(t.name))];
    rowsOf.push(rowsFrom(t.name, scheme === "system" ? ["light", "dark"] : scheme === "dark" ? ["dark"] : ["light"], layers));
  }

  // Where each is declared.
  const sites = new Map<string, TokenEntry["declared"]>();
  const seenSite = new Set<string>();
  const addSite = (s: TokenSite): void => {
    const at = { file: display(s.file), line: s.line, selector: s.selector.replace(/\s+/g, " "), value: s.value };
    // By property too: a Sass loop writes many tokens from one line, some with the same value.
    const key = JSON.stringify([s.prop, at]);
    if (seenSite.has(key)) return;
    seenSite.add(key);
    sites.set(s.prop, [...sites.get(s.prop) ?? [], at]);
  };
  for (const list of style.baseTokenSites.values()) list.forEach(addSite);
  for (const t of themes) themeSites(t).forEach(addSite);

  // What the DTCG files say: each root's file, the project's first.
  const reads = new Map<string, DtcgRead>();
  for (const r of styleRoots) reads.set(r.source ?? "", r.tokens ? await readDtcgFile(r.tokens.file) : { missing: true });
  const described = new Map<string, Map<string, DtcgEntry>>();
  for (const [source, read] of reads) {
    if ("entries" in read) described.set(source, new Map(read.entries.map(e => [e.property, e])));
  }
  const entryOf = (name: string, origin: GraphOrigin): DtcgEntry | undefined =>
    ("package" in origin ? described.get(origin.package)?.get(name) : undefined) ?? described.get("")?.get(name);

  const { readers, base } = readersOf(graph);
  const byFileThenSelector = (a: { file: string; selector: string }, b: { file: string; selector: string }): number =>
    cmp(a.file, b.file) || cmp(a.selector, b.selector);
  const tokens: TokenEntry[] = [...names].sort(cmp).map(name => {
    const origin = originOf(name);
    const entry = entryOf(name, origin);
    return {
      name, path: entry?.path ?? null, origin, type: entry?.type ?? null, description: entry?.description ?? null,
      deprecated: entry?.deprecated ?? false,
      values: rowsOf.flatMap(rows => rows(name)),
      declared: sites.get(name) ?? [],
      usedBy: [...readers.get(name) ?? []].sort(cmp),
      usedByBase: [...base.get(name)?.values() ?? []].sort(byFileThenSelector),
    };
  });

  // The audit: the project's own tokens.
  const own = tokens.filter(t => "project" in t.origin);
  const findings: AuditTokens["findings"] = [];
  const notes: string[] = [];
  const projectRead = reads.get("") ?? { missing: true };
  const fileName = projectRoot?.tokens ? display(projectRoot.tokens.file) : null;
  const finding = (code: TokenFindingCode, token: string, message: string, path?: string): void => {
    findings.push({ code, token, ...(path ? { path } : {}), message });
  };
  const undescribed = own.filter(t => t.description === null);
  if ("entries" in projectRead) {
    for (const t of undescribed) finding("TOKEN_UNDESCRIBED", t.name, `${t.name} has no description in ${fileName}`, t.path ?? undefined);
    const defaultTheme = src.defaultTheme ?? themes[0]?.name ?? null;
    const byName = new Map(tokens.map(t => [t.name, t]));
    for (const e of projectRead.entries) {
      const token = byName.get(e.property);
      if (!token) {
        finding("TOKEN_UNDECLARED", e.property, `${e.path} in ${fileName} describes ${e.property}, which no base layer or theme declares on :root`, e.path);
        continue;
      }
      if (e.value === undefined) continue;
      const row = token.values.find(v => v.theme === (themes.length ? defaultTheme : null) && v.value !== null);
      // The DTCG value agrees when it is the value a current browser uses or one the CSS writes (its fallback outside
      // @supports, say).
      const agrees = [row?.value, ...token.declared.map(d => d.value)].some(v => v !== null && v !== undefined && comparable(v) === comparable(e.value!));
      if (row && !agrees) {
        finding("TOKEN_VALUE_MISMATCH", e.property,
          `${e.path} in ${fileName} gives ${e.value}, but the CSS gives ${row.value}${row.theme ? ` in the theme "${row.theme}"` : ""}: the CSS wins`, e.path);
      }
    }
  } else {
    if ("problem" in projectRead) notes.push(`${fileName} can't be read: ${projectRead.problem}`);
    else if (projectRoot?.tokens?.named) notes.push(`styles.tokens names ${fileName}, which doesn't exist`);
    if (undescribed.length) {
      notes.push(`${plural(undescribed.length, "token has", "tokens have")} no description; describe them in ${fileName ?? "a DTCG file (styles.tokens)"}`);
    }
  }
  const order = (code: TokenFindingCode): number => ["TOKEN_UNDESCRIBED", "TOKEN_VALUE_MISMATCH", "TOKEN_UNDECLARED"].indexOf(code);
  findings.sort((a, b) => order(a.code) - order(b.code) || cmp(a.token, b.token));

  return {
    answer: { version: GRAPH_VERSION, themes: answerThemes, tokens },
    audit: { tokens: own.length, file: "entries" in projectRead ? fileName : null, findings, notes },
  };
}

/** The answer of the MCP tool `tokens` with its filters: a name prefix (`--color-`) or a DTCG path prefix (`color.`),
 *  a DTCG type, one theme's values, or only the tokens without a description. */
export function filterTokens(answer: TokensAnswer, f: { prefix?: string; type?: string; theme?: string; undescribed?: boolean }): TokensAnswer {
  const tokens = answer.tokens
    .filter(t => f.prefix === undefined || (f.prefix.startsWith("--") ? t.name.startsWith(f.prefix) : t.path?.startsWith(f.prefix) === true))
    .filter(t => f.type === undefined || t.type === f.type)
    .filter(t => !f.undescribed || t.description === null)
    .map(t => (f.theme === undefined ? t : { ...t, values: t.values.filter(v => v.theme === f.theme) }));
  return { ...answer, ...(f.theme !== undefined ? { themes: answer.themes.filter(t => t.name === f.theme) } : {}), tokens };
}
