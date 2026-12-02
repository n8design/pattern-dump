// Queries: every list of pages that isn't a folder's own listing (related pages, a home page's latest articles). One
// mechanism, declared by a layout and overridden by a page.
//
//   - A layout names a query as a sub-key of `page` with `x-pd-query` on it: `page.related`, with its defaults,
//     `{ "collections": "same", "sort": "relevance", "limit": 3, "view": "compact" }`. Its name is lowercase letters
//     and digits, first a letter (camelCase allowed), and is no sub-key Pattern Dump fills.
//   - A page overrides options in a block under the query's name, with the option names of x-pd-query; each one given
//     replaces that option of the layout's, the rest stay. `related: false` turns it off, `related: true` is the
//     layout's as it is. The key is the build's, never the layout's.
//
//       related:
//         pages: [articles/tokens.md]
//         limit: 5
//   - The layout gets `page.related` as `{ entries, listing }`: the pages, in the shape of a listing's entry, and the
//     same rendered through the query's view (null without a view, or when no page matched).
//
// What a query lists: its hand-picked `pages` first, in their order, then the pages of its `collections` (folders'
// paths, or `same`: the page's own folder; every folder without it) that match its `categories` and `tags` (`match`:
// any one, or all, of each list) and have every value its `where` names, sorted (`sort`: relevance, date or title;
// `order`: asc or desc), to `limit` pages in all. The current page is always left out, a page never comes twice, and
// drafts and scheduled pages never appear. Every value is checked, each problem at the line of the page's key or in
// the layout's declaration.
//
// `where` is the layout's alone (a page's block can't hold an object): `{ "next": true }` keeps the pages whose
// `next` is true, compared with the value each page's own layout receives (a page that doesn't set the key matches
// nothing). Equality only; each key one a layout of the pages in the queried folders declares, never one a page sets
// for the build. Hand-picked `pages` are listed whatever their values, as whatever their tags.

import { suggest } from "@pattern-dump/config";
import { QUERY_OPTIONS } from "@pattern-dump/renderer";
import type { DiscoveryMap } from "@pattern-dump/contracts";
import type { FrontmatterReading, FrontmatterValue } from "../frontmatter.js";
import type { DateFormat } from "./date-text.js";
import type { DatesMode, GitDates } from "./git-dates.js";
import type { PageFile, PageModel } from "./pages.js";
import { placeOf } from "./folder-defaults.js";
import { entryOf, type Entry } from "./collections.js";
import { checkEntries, readCard, cardOf, withExtras, layoutPropsOf, type Card } from "./cards.js";
import { checkDeclared, readSchema, type PropertySchema } from "./declared-values.js";
import { designFiles } from "./design-files.js";
import { layoutIndex } from "./layout-index.js";
import { ASSEMBLY_KEYS, RESERVED_KEYS } from "./frontmatter-contract.js";
import { viewOf, type ResolvedView } from "./views.js";
import { readTerms } from "./listing-keys.js";
import { TERM_WORDS } from "./categories.js";

export const QUERY_KEY = "x-pd-query";
export type QueryOption = typeof QUERY_OPTIONS[number];
/** The options a page may set in its block: every option but `where`, which is the layout's alone. */
const PAGE_OPTIONS = QUERY_OPTIONS.filter(o => o !== "where");
/** The keyword for the page's own folder in `collections`. */
export const SAME = "same";
const SORTS = ["relevance", "date", "title"] as const;
const MATCHES = ["any", "all"] as const;
const ORDERS = ["asc", "desc"] as const;
/** A query's name is a frontmatter key, since a page sets the query under it. */
const NAME = /^[A-Za-z_][\w-]*$/;

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** A query a layout declares: its name (the sub-key of page), its defaults, and the card its entries name, if any. */
export interface DeclaredQuery { name: string; defaults: Obj; card?: string }

/** The queries a layout's schema declares (sub-keys of page with x-pd-query), in its order. */
export function declaredQueries(schema: unknown): DeclaredQuery[] {
  const page = isObject(schema) && isObject(schema["properties"]) ? schema["properties"]["page"] : undefined;
  const props = isObject(page) && isObject(page["properties"]) ? page["properties"] : {};
  const out: DeclaredQuery[] = [];
  for (const [name, prop] of Object.entries(props)) {
    if (!isObject(prop) || !Object.hasOwn(prop, QUERY_KEY)) continue;
    const entries = isObject(prop["properties"]) ? prop["properties"]["entries"] : undefined;
    const card = cardOf(entries);
    out.push({ name, defaults: isObject(prop[QUERY_KEY]) ? prop[QUERY_KEY] : {}, ...(card !== undefined ? { card } : {}) });
  }
  return out;
}

/**
 * Every frontmatter key a layout's query filters on (`where`), sorted: what a page sets that other pages' queries read.
 * pd dev reloads every page when one of these changes on a page (watch.ts), as it does for a title.
 */
export async function whereKeys(discoveryMap: DiscoveryMap): Promise<string[]> {
  const files = designFiles(discoveryMap);
  const keys = new Set<string>();
  for (const layout of (await layoutIndex(discoveryMap)).entries()) {
    const read = await readSchema(discoveryMap.get(layout.id)?.schemaPath, files);
    for (const q of declaredQueries(read.schema)) {
      const where = q.defaults["where"];
      if (isObject(where)) for (const k of Object.keys(where)) keys.add(k);
    }
  }
  return [...keys].sort();
}

/**
 * Every problem with a layout's queries themselves: a name that can't be one (a sub-key Pattern Dump fills, a page
 * key the build or the layout already has), a declaration that isn't an object, sub-properties other than entries and
 * listing. `taken`: the sub-keys of page Pattern Dump fills and the ones it retired; `pageKeys`: the keys a page sets
 * for the build or for the layout itself.
 */
export function checkDeclaredQueries(schema: unknown, layoutId: string, taken: readonly string[], pageKeys: readonly string[]): string[] {
  const problems: string[] = [];
  const page = isObject(schema) && isObject(schema["properties"]) ? schema["properties"]["page"] : undefined;
  const props = isObject(page) && isObject(page["properties"]) ? page["properties"] : {};
  for (const q of declaredQueries(schema)) {
    const at = `${layoutId}: page.${q.name}`;
    if (taken.includes(q.name)) problems.push(`${at} is filled by Pattern Dump, so it can't be a query: give the query another name`);
    else if (!NAME.test(q.name)) problems.push(`${at}: a query's name is a key a page can write: letters, digits, "_" and "-", starting with a letter, such as "related"`);
    if (pageKeys.includes(q.name)) {
      problems.push(`${at}: a page sets the query under "${q.name}", which is already a key of the page: give the query another name`);
    }
    const prop = props[q.name] as Obj;
    if (!isObject(prop[QUERY_KEY])) problems.push(`${at}: ${QUERY_KEY} must be an object of options (${QUERY_OPTIONS.join(", ")})`);
    const sub = isObject(prop["properties"]) ? Object.keys(prop["properties"]) : [];
    for (const k of sub.filter(k => k !== "entries" && k !== "listing")) {
      problems.push(`${at} declares "${k}": a query gives entries (its pages) and listing (them through its view) only`);
    }
  }
  return problems;
}

/** The value of one option, and where it was set: the page's line, or the layout's declaration. */
interface Set_ { value: unknown; at: string }

/** A query resolved for a page: its pages, and its view when it names one. */
export interface ResolvedQuery {
  name: string;
  entries: Entry[];
  view?: ResolvedView;
  problems: string[];
  notes: string[];
}

export interface QueryContext {
  route: string;
  /** The page's path in the pages folder. */
  path: string;
  frontmatter: FrontmatterReading;
  /** What the page took from folders above it (folder-defaults.ts): a problem about it names that index.md. */
  defaults?: PageFile["defaults"];
  layoutId: string;
  model: PageModel;
  discoveryMap: DiscoveryMap;
  dates?: GitDates | undefined;
  mode: DatesMode;
  /** How the site writes dates for readers (date-text.ts): an entry's dateText and updatedText. */
  dateFormat?: DateFormat | undefined;
  /** The page's own terms' keys, for `same` and relevance, when it has no entry of its own (a tag or category page:
   *  its term). Default: its entry's. */
  own?: { tags: string[]; categories: string[] };
}

const list = (v: unknown): string[] | undefined =>
  typeof v === "string" ? [v] : Array.isArray(v) && v.every(x => typeof x === "string") ? v as string[] : undefined;
const quoted = (xs: readonly string[]) => xs.map(x => `"${x}"`).join(", ");
const oneOf = (v: unknown, allowed: readonly string[], what: string): string | undefined => {
  if (typeof v === "string" && allowed.includes(v)) return undefined;
  const near = typeof v === "string" ? suggest(v, [...allowed]) : undefined;
  const all = allowed.map(a => `"${a}"`).join(", ").replace(/, ([^,]*)$/, " or $1");
  return `${what} ${JSON.stringify(v)} is not ${all}${near ? `: did you mean "${near}"?` : ""}`;
};

/** The folder a page is in, by route: "/articles/" for /articles/a/ and for /articles/sub/ (a folder's index.md). */
const folderOf = (route: string): string => route === "/" ? "/" : route.replace(/[^/]+\/$/, "");

/** The query `q` of the page at `ctx.route`: its options (the layout's, each replaced by the page's), checked, and
 *  the pages it lists. A page that turns it off gets none. */
export async function resolveQuery(q: DeclaredQuery, ctx: QueryContext): Promise<ResolvedQuery> {
  const problems: string[] = [], notes: string[] = [];
  const { values, maps } = ctx.frontmatter;
  const pageAt = (key: string) => placeOf({ path: ctx.path, frontmatter: ctx.frontmatter, ...(ctx.defaults ? { defaults: ctx.defaults } : {}) }, key);
  const layoutAt = `${ctx.layoutId} (${QUERY_KEY} of page.${q.name})`;
  const none = (): ResolvedQuery => ({ name: q.name, entries: [], problems, notes });

  // ---- the options: the layout's defaults, each replaced by the page's key ----
  const set: Partial<Record<QueryOption, Set_>> = {};
  for (const [k, v] of Object.entries(q.defaults)) {
    if ((QUERY_OPTIONS as readonly string[]).includes(k)) set[k as QueryOption] = { value: v, at: layoutAt };
    else {
      const near = suggest(k, [...QUERY_OPTIONS]);
      problems.push(`${layoutAt}: "${k}" is not an option of a query${near ? `: did you mean "${near}"?` : ""} (${QUERY_OPTIONS.join(", ")})`);
    }
  }
  // The page's block under the query's name: each option it gives replaces the layout's.
  const block = Object.hasOwn(maps, q.name) ? maps[q.name]! : undefined;
  for (const [k, v] of Object.entries(block ?? {})) {
    const at = pageAt(`${q.name}.${k}`);
    if (k === "where") {
      problems.push(`${at}: where is set by the layout (${QUERY_KEY} of page.${q.name} in ${ctx.layoutId}), not by a page: `
        + `use a layout whose query has the where you need`);
    } else if ((PAGE_OPTIONS as readonly string[]).includes(k)) set[k as QueryOption] = { value: v, at };
    else {
      const near = suggest(k, [...PAGE_OPTIONS]);
      problems.push(`${at}: "${k}" is not an option of ${q.name}${near ? `: did you mean "${near}"?` : ""} (${PAGE_OPTIONS.join(", ")})`);
    }
  }
  let off = false;
  const toggle = values[q.name];
  if (toggle !== undefined) {
    if (toggle === "false") off = true;
    else if (toggle !== "true") {
      problems.push(`${pageAt(q.name)}: ${q.name} must be true, false (no ${q.name} on this page), or its options indented under it, `
        + `such as\n${q.name}:\n  limit: 5`);
    }
  }

  // ---- each value, checked ----
  const { model } = ctx;
  const byPath = new Map([...model.files.values()].map(f => [f.path, f.route]));
  const draftPaths = new Set(model.drafts);
  const scheduledPaths = new Map(model.scheduled.map(s => [s.path, s.until]));
  const build = ctx.mode === "build";

  const picked: string[] = [];
  if (set.pages) {
    const paths = list(set.pages.value);
    if (!paths) problems.push(`${set.pages.at}: pages must be a list of pages, by their path in the pages folder, such as [articles/a.md]`);
    else {
      const seen = new Set<string>();
      for (const p of paths) {
        if (seen.has(p)) { problems.push(`${set.pages.at}: pages lists "${p}" twice`); continue; }
        seen.add(p);
        const route = byPath.get(p);
        const entry = route !== undefined ? model.entries.get(route) : undefined;
        const draft = draftPaths.has(p) || entry?.draft === true;
        const until = scheduledPaths.get(p);
        if (draft || until !== undefined || entry?.scheduled) {
          const why = draft ? "a draft" : `scheduled for ${until ?? entry?.date ?? "a later day"}`;
          const text = `${set.pages.at}: pages lists "${p}", which is ${why}, so pd build leaves it out`;
          if (build) problems.push(`${text}: publish it first, or take it out of the list`);
          else notes.push(`warning: ${text}; it is not listed`);
          continue;
        }
        if (route === undefined) {
          const near = suggest(p, [...byPath.keys()]);
          problems.push(`${set.pages.at}: pages lists "${p}", which is no page${near ? `: did you mean "${near}"?` : ""}`
            + ` (a page's path in the pages folder, such as "articles/a.md")`);
          continue;
        }
        if (route !== ctx.route) picked.push(route);
      }
    }
  }

  const folders = [...model.folders.keys()].filter(r => r !== "/").map(r => r.slice(1, -1));
  let pool: string[] | undefined; // undefined: every folder
  if (set.collections) {
    const names = list(set.collections.value);
    if (!names) problems.push(`${set.collections.at}: collections must be a folder's path, a list of them, or "${SAME}" (the page's own folder)`);
    else {
      pool = [];
      for (const n of names) {
        if (n === SAME) { pool.push(folderOf(ctx.route)); continue; }
        if (folders.includes(n)) { pool.push(`/${n}/`); continue; }
        // A folder pd build leaves out (its index.md is a draft or scheduled) is an empty collection, not a typo.
        if (draftPaths.has(`${n}/index.md`) || scheduledPaths.has(`${n}/index.md`)) continue;
        const near = suggest(n, [...folders, SAME]);
        problems.push(`${set.collections.at}: collections names "${n}", which is no folder of the pages: `
          + (near ? `did you mean "${near}"?` : folders.length ? `the folders are ${quoted(folders)}, or "${SAME}"` : `the pages have no folders; "${SAME}" is the page's own`));
      }
    }
  }

  // `where` (the layout's only): frontmatter keys, each with the one value a page must have. Each key is one a layout of
  // the pages in the queried folders declares, and its value one that layout's declaration takes.
  let where: Array<{ key: string; value: string | number | boolean }> | undefined;
  /** Each page of the queried folders the model has (pd build has no drafts or scheduled pages): its layout's
   *  declared properties, by route. */
  const layoutsOf = new Map<string, Record<string, PropertySchema>>();
  if (set.where) {
    const w = set.where.value;
    const at = set.where.at;
    const scalar = (v: unknown): v is string | number | boolean =>
      typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));
    if (!isObject(w) || Object.keys(w).length === 0 || !Object.values(w).every(scalar)) {
      problems.push(`${at}: where must be an object of frontmatter keys, each with the one value a page must have: text, a number, `
        + `true or false, such as { "next": true }`);
    } else {
      for (const folder of pool ?? [...model.folders.keys()]) {
        for (const r of model.folders.get(folder)?.children ?? []) {
          const file = model.files.get(r);
          const layout = file && !layoutsOf.has(r) ? await layoutPropsOf(file, ctx.discoveryMap) : undefined;
          if (layout) layoutsOf.set(r, layout.props);
        }
      }
      const forBuild: readonly string[] = [...RESERVED_KEYS, ...ASSEMBLY_KEYS];
      const declaredKeys = [...new Set([...layoutsOf.values()].flatMap(p => Object.keys(p)))].filter(k => !forBuild.includes(k)).sort();
      where = [];
      for (const [key, value] of Object.entries(w) as Array<[string, string | number | boolean]>) {
        if (key === "tags" || key === "categories") {
          problems.push(`${at}: where can't filter on ${key}: use the query's ${key} option, such as "${key}": ["${key === "tags" ? "css" : "guides"}"]`);
          continue;
        }
        if (forBuild.includes(key)) {
          problems.push(`${at}: where can't filter on "${key}", which a page sets for Pattern Dump, not for its layout: `
            + `filter on a key the pages' layouts declare`);
          continue;
        }
        const props = [...layoutsOf.values()].flatMap(p => Object.hasOwn(p, key) ? [p[key]!] : []);
        // Folders with no page to read (each a draft or scheduled in pd build, or a collection already a problem above):
        // an empty collection, not a typo, so nothing to check the key against, and nothing it can match.
        if (!layoutsOf.size) { where.push({ key, value }); continue; }
        if (!props.length) {
          const near = suggest(key, declaredKeys);
          problems.push(`${at}: where names "${key}", which no layout of the pages in the query's folders declares`
            + (near ? `: did you mean "${near}"?` : declaredKeys.length ? ` (they declare ${quoted(declaredKeys)})` : ""));
          continue;
        }
        const tries = props.map(p => checkDeclared(p, value, "json"));
        const fits = tries.find(r => r.ok);
        if (!fits) {
          const first = tries[0]!;
          problems.push(`${at}: where.${key} ${first.ok ? "" : first.message}, as the pages' layouts declare "${key}"`);
          continue;
        }
        where.push({ key, value });
      }
    }
  }

  // The page's own terms: its entry's, or (a tag or category page) its term.
  const ownEntry = model.entries.get(ctx.route);
  const own = ctx.own ?? { tags: (ownEntry?.tags ?? []).map(t => t.key), categories: (ownEntry?.categories ?? []).map(c => c.key) };
  /** `tags` or `categories`: `same` (the page's own), or declared keys (an old key works, with the rename warning). */
  const termsOption = (key: "tags" | "categories"): string[] | undefined => {
    const s = set[key];
    if (!s) return undefined;
    const index = key === "tags" ? model.tags : model.categories;
    const w = TERM_WORDS[index.kind];
    if (s.value === SAME) return own[key];
    const r = list(s.value) ? readTerms(s.value as FrontmatterValue, index) : undefined;
    if (!r) { problems.push(`${s.at}: ${key} must be a ${w.one}, a list of them, or "${SAME}" (the page's own)`); return undefined; }
    if (!r.ok) { problems.push(`${s.at}: ${r.message}`); return undefined; }
    for (const x of r.value.renamed) notes.push(`warning: ${s.at}: ${w.one} "${x.from}" is now "${x.to}" (renamed in ${w.config}): write "${x.to}"`);
    if (!index.declared) {
      // Tags the site doesn't declare: a tag no page has is a typo, or a query that can never match.
      const used = [...new Set([...model.entries.values()].flatMap(e => e.tags.map(t => t.key)))].sort();
      for (const t of r.value.keys.filter(t => !used.includes(t))) {
        const near = suggest(t, used);
        problems.push(`${s.at}: no page has the tag "${t}"${near ? `: did you mean "${near}"?` : used.length ? ` (the tags pages have: ${quoted(used)})` : ""}`);
      }
    }
    return r.value.keys;
  };
  const categories = termsOption("categories");
  const tags = termsOption("tags");
  // `same` on a page with none of its own lists nothing (not every page).
  const sameButNone = (["tags", "categories"] as const).some(k => set[k]?.value === SAME && own[k].length === 0);

  const enumOf = <T extends string>(o: QueryOption, allowed: readonly T[]): T | undefined => {
    const s = set[o];
    if (!s) return undefined;
    const problem = oneOf(s.value, allowed, o);
    if (problem) { problems.push(`${s.at}: ${problem}`); return undefined; }
    return s.value as T;
  };
  const match = enumOf("match", MATCHES) ?? "any";
  const sort = enumOf("sort", SORTS) ?? "date";
  const order = enumOf("order", ORDERS);
  if (order !== undefined && sort === "relevance") {
    problems.push(`${set.order!.at}: order doesn't go with sort: relevance, which always puts the most relevant first: leave order out, or sort by date or title`);
  }

  let limit: number | undefined;
  if (set.limit) {
    const v = set.limit.value;
    const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
    if (!Number.isInteger(n) || n < 1) problems.push(`${set.limit.at}: limit ${JSON.stringify(v)} is not a number of pages: a whole number from 1, such as 3`);
    else limit = n;
  }
  if (limit !== undefined && set.pages && picked.length > limit) {
    problems.push(`${set.pages.at}: pages lists ${picked.length} pages, more than the limit of ${limit} (${set.limit!.at}): raise the limit, or pick fewer`);
  }

  let view: ResolvedView | undefined;
  if (set.view) {
    if (typeof set.view.value !== "string") problems.push(`${set.view.at}: view must be one view's name, such as "compact"`);
    else {
      const r = await viewOf(set.view.value, set.view.at, ctx.discoveryMap);
      problems.push(...r.problems);
      view = r.view;
    }
  }
  let card: Card | undefined;
  if (q.card !== undefined) {
    const r = await readCard(q.card, ctx.layoutId, `the card of page.${q.name}`, ctx.discoveryMap);
    problems.push(...r.problems);
    card = r.card;
  }
  if (problems.length) return none();
  if (off || sameButNone) return { name: q.name, entries: [], ...(view ? { view } : {}), problems, notes };

  // ---- the pages ----
  const routes = pool ?? [...model.folders.keys()];
  const seen = new Set<string>([ctx.route, ...picked]);
  const candidates: string[] = [];
  for (const folder of routes) {
    for (const r of model.folders.get(folder)?.children ?? []) {
      if (seen.has(r)) continue;
      const e = model.entries.get(r);
      if (!e || e.draft || e.scheduled) continue;
      seen.add(r);
      candidates.push(r);
    }
  }
  const matches = (have: readonly string[], want: readonly string[] | undefined) =>
    want === undefined || want.length === 0 || (match === "all" ? want.every(w => have.includes(w)) : want.some(w => have.includes(w)));
  /** Whether page `r` has every value `where` asks for: the value its layout receives, so a page that doesn't set
   *  the key (null), or whose layout doesn't declare it, matches nothing. */
  const fits = (r: string): boolean => (where ?? []).every(({ key, value }) => {
    const prop = layoutsOf.get(r)?.[key];
    const raw = model.files.get(r)?.frontmatter.values[key];
    if (!prop || raw === undefined) return false;
    const got = checkDeclared(prop, raw, "frontmatter");
    // A declaration that also takes text (or names no type) reads `true` and `3` as written: compare them as written.
    return got.ok && (got.value === value || (typeof got.value === "string" && typeof value !== "string" && got.value === String(value)));
  });
  const filtered = candidates.filter(r => {
    const e = model.entries.get(r)!;
    return matches(e.tags.map(t => t.key), tags) && matches(e.categories.map(c => c.key), categories) && fits(r);
  });

  const entries: Entry[] = [];
  const take = async (r: string): Promise<Entry | undefined> => {
    const got = await entryOf(r, model, { dates: ctx.dates, mode: ctx.mode, dateFormat: ctx.dateFormat });
    problems.push(...got.problems);
    return got.entry;
  };
  for (const r of picked) { const e = await take(r); if (e) entries.push(e); }
  const filled: Entry[] = [];
  for (const r of filtered) { const e = await take(r); if (e) filled.push(e); }

  const ownKeys = new Set([...own.tags.map(t => `t:${t}`), ...own.categories.map(c => `c:${c}`)]);
  const relevance = (e: Entry) => e.tags.filter(t => ownKeys.has(`t:${t.key}`)).length + e.categories.filter(c => ownKeys.has(`c:${c.key}`)).length;
  const collator = new Intl.Collator("en", { sensitivity: "base" });
  const byRoute = (a: Entry, b: Entry) => a.route < b.route ? -1 : a.route > b.route ? 1 : 0;
  /** Newest first; a page with no date last. */
  const byDate = (a: Entry, b: Entry) => a.date === b.date ? 0 : a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? 1 : -1;
  const flip = (n: number) => -n;
  filled.sort((a, b) => {
    if (sort === "relevance") return (relevance(b) - relevance(a)) || byDate(a, b) || byRoute(a, b);
    if (sort === "title") {
      const t = collator.compare(a.title, b.title) || byRoute(a, b);
      return order === "desc" ? flip(t) : t;
    }
    // A page with no date stays last either way.
    if (order === "asc" && a.date !== null && b.date !== null) return flip(byDate(a, b)) || byRoute(a, b);
    return byDate(a, b) || byRoute(a, b);
  });
  entries.push(...filled);
  let listed: Entry[] = limit !== undefined ? entries.slice(0, limit) : entries;

  // ---- each page against the view's card, and the query's own, with the extra fields each declares ----
  for (const c of [view?.card, card]) {
    if (!c) continue;
    const filled = await withExtras(listed, c, ctx.path, model, ctx.discoveryMap);
    listed = filled.entries;
    problems.push(...filled.problems, ...checkEntries(listed, c, ctx.path, model, filled.unfilled));
  }
  return { name: q.name, entries: listed, ...(view ? { view } : {}), problems: [...new Set(problems)], notes: [...new Set(notes)] };
}
