// A listing's card: the component each page of a listing is shown as, named by `x-pd-card` on a list property (a
// layout's `page.children`, a view's `entries`). Every page in the listing is checked against the card's schema:
//
//   - a field the card `required`s that a page doesn't have (null, or an empty list) fails the listing page, once
//     per page and field, naming the page and what to add;
//   - a value the page has is checked against the type the card declares;
//   - the fields of a listing's entry (ENTRY, derived.ts) are Pattern Dump's and the base every card shares: a card
//     says which of them it shows, and which it needs with `required`;
//   - any other field a card declares (a supporter's `logo` and `link`) is an extra: each page of the listing fills it
//     from its own front matter, as a key its own layout declares and coerces, so the schemas stay the contract (the
//     card says what it shows, a page's layout says what the page has). A listed page whose layout doesn't declare it
//     is a problem naming the page and its layout; a key a page sets for the build, or one Pattern Dump fills, can't
//     be an extra, since no layout declares it.
//
// The renderer checks the reference itself in the workbench (schema-extensions.ts); a page checks it again, since a
// listing can't be checked against a card that isn't there.

import type { DiscoveryMap } from "@pattern-dump/contracts";
import { suggest } from "@pattern-dump/config";
import { checkDeclared, readSchema, type ObjectSchema, type PropertySchema } from "./declared-values.js";
import { ENTRY } from "./derived.js";
import type { Entry } from "./collections.js";
import type { PageFile, PageModel } from "./pages.js";
import { designFiles } from "./design-files.js";
import { layoutIndex } from "./layout-index.js";
import { ASSEMBLY_KEYS, RESERVED_KEYS } from "./frontmatter-contract.js";
import { DEFAULT_LAYOUT } from "./pages.js";

export const CARD_KEY = "x-pd-card";
/** The fields of a page in a listing, in the entry's order. */
export const ENTRY_FIELDS: readonly string[] = Object.keys((ENTRY as { fields: Record<string, unknown> }).fields);

/** The card a list property names, when it names one. */
export function cardOf(prop: unknown): string | undefined {
  if (typeof prop !== "object" || prop === null) return undefined;
  const card = (prop as Record<string, unknown>)[CARD_KEY];
  return typeof card === "string" ? card : undefined;
}

/** A card, read for checking a listing: its schema, and how messages name it. */
export interface Card {
  id: string;
  schema: ObjectSchema;
  /** The fields it declares beyond the entry, in its schema's order: each listed page fills them (withExtras). */
  extras: readonly string[];
  /** "the listing's card (components/card)", or "the card of view "grid" (components/grid-card)". */
  label: string;
}

/**
 * The card `id`, named by `owner` (the layout or view whose schema names it), read for a listing: its schema, and
 * every problem with it (no such component, no schema, a field no page in a listing has). `role`: how messages name
 * the card ("the listing's card", `the card of view "grid"`).
 */
export async function readCard(id: string, owner: string, role: string, discoveryMap: DiscoveryMap): Promise<{ card?: Card; problems: string[] }> {
  const entry = discoveryMap.get(id);
  if (!entry) return { problems: [`${owner}: ${CARD_KEY} names "${id}", which is not a component`] };
  const read = await readSchema(entry.schemaPath, designFiles(discoveryMap));
  if (read.error !== undefined) return { problems: [`${owner}: the schema of its card ${id} cannot be read: ${read.error}`] };
  if (!read.schema) return { problems: [`${owner}: ${CARD_KEY} names "${id}", which has no schema, so a listing's pages can't be checked against it`] };
  const declared = [...Object.keys(read.schema.properties ?? {}), ...(read.schema.required ?? [])];
  const extras = [...new Set(declared.filter(k => !ENTRY_FIELDS.includes(k)))];
  const problems: string[] = [];
  for (const k of extras) {
    if ((RESERVED_KEYS as readonly string[]).includes(k)) {
      problems.push(`${id} (${role}, ${owner}) declares "${k}", which a page sets for the build, not for its layout, so no page in a `
        + `listing can give it: rename it in the card's schema`);
    } else if ((ASSEMBLY_KEYS as readonly string[]).includes(k)) {
      problems.push(`${id} (${role}, ${owner}) declares "${k}", which Pattern Dump fills for a page, not a page itself, so no page in a `
        + `listing can give it: rename it in the card's schema`);
    }
  }
  // Tags were strings before 0.5.0: a card still declaring them so would fail every page with a type mismatch.
  const tagItems = (read.schema.properties?.["tags"] as { items?: { type?: unknown } } | undefined)?.items?.type;
  if (tagItems === "string" || (Array.isArray(tagItems) && tagItems.includes("string") && !tagItems.includes("object"))) {
    problems.push(`${id} (${role}, ${owner}) declares tags as a list of strings, but a tag is an object since 0.5.0 `
      + `(key, label, description, route): declare its items as "type": "object", or leave items out`);
  }
  return problems.length ? { problems } : { card: { id, schema: read.schema, extras, label: `${role} (${id})` }, problems };
}

/** What to write to give a page the field, for the message. */
const HINTS: Readonly<Record<string, string>> = {
  image: "image: /assets/images/<name>.jpg, a raster image in the assets",
  date: "date: YYYY-MM-DD",
  dateText: "date: YYYY-MM-DD, which it is written from",
  updated: "updated: YYYY-MM-DD",
  updatedText: "updated: YYYY-MM-DD, which it is written from",
  description: "description: one sentence, or a first paragraph in its body",
  tags: "tags: [a-tag]",
  categories: "categories: [a-category], declared in site.categories",
};

/**
 * The entries of a listing with `card`'s extra fields: each from the listed page's own front matter, coerced as its
 * layout declares the key, null where the page sets none (or a value its own check refuses, which that page reports).
 * A page whose layout doesn't declare one is a problem naming `index` (the listing page's path), the page and its layout;
 * a key that is a near miss of an entry's field ("descripton") is more likely the card's typo, so it is one problem
 * naming the field, not one per page. A page whose layout isn't one, or can't be read, has that problem of its own, and
 * gets null here. `unfilled` holds each page and key that has no value for one of these reasons, or a value its own
 * layout refuses: checkEntries asks such a page for no value it can't give. Entries are copied, never changed: a
 * model's entries are shared by every page.
 */
export async function withExtras(entries: readonly Entry[], card: Card, index: string, model: PageModel,
  discoveryMap: DiscoveryMap): Promise<{ entries: Entry[]; problems: string[]; unfilled: ReadonlySet<string> }> {
  const unfilled = new Set<string>();
  if (!card.extras.length) return { entries: [...entries], problems: [], unfilled };
  const problems: string[] = [];
  const typos = new Set<string>();
  const out: Entry[] = [];
  for (const e of entries) {
    const page = model.files.get(e.route);
    const extra: Record<string, unknown> = {};
    for (const key of card.extras) extra[key] = null;
    const layout = page ? await layoutPropsOf(page, discoveryMap) : undefined;
    if (!page || !layout) {
      for (const key of card.extras) unfilled.add(unfilledKey(e.route, key));
    } else {
      const { name, id: layoutId, props } = layout;
      for (const key of card.extras) {
        const prop = Object.hasOwn(props, key) ? props[key] : undefined;
        if (!prop) {
          unfilled.add(unfilledKey(e.route, key));
          const near = suggest(key, [...ENTRY_FIELDS]);
          if (near !== undefined) {
            if (!typos.has(key)) problems.push(`${index}: ${card.label} declares "${key}", which is no field of a listing's entry, and `
              + `${page.path}'s layout "${name}" doesn't declare it: did you mean "${near}"?`);
            typos.add(key);
            continue;
          }
          problems.push(`${index}: ${page.path} can't give "${key}" to ${card.label}: its layout "${name}" (${layoutId}) doesn't `
            + `declare it, so declare "${key}" in that layout's schema, or list only pages whose layout does`);
          continue;
        }
        const value = page.frontmatter.values[key];
        if (value === undefined) continue;
        const r = checkDeclared(prop, value, "frontmatter");
        if (r.ok) extra[key] = r.value;
        else unfilled.add(unfilledKey(e.route, key)); // the page's own check names the value
      }
    }
    out.push({ ...e, ...extra });
  }
  return { entries: out, problems, unfilled };
}

/**
 * The layout a page renders with (its own `layout`, else its folder's childLayout, else the default) and the properties
 * its schema declares; undefined when that is no layout, or its schema can't be read (the page's own check says so).
 */
export async function layoutPropsOf(page: PageFile, discoveryMap: DiscoveryMap): Promise<{ name: string; id: string; props: Record<string, PropertySchema> } | undefined> {
  const raw = page.frontmatter.values["layout"];
  const name = typeof raw === "string" ? raw : raw === undefined ? page.inherited?.layout ?? DEFAULT_LAYOUT : undefined;
  const id = name !== undefined ? (await layoutIndex(discoveryMap)).idOf(name) : undefined;
  if (name === undefined || id === undefined) return undefined;
  const read = await readSchema(discoveryMap.get(id)?.schemaPath, designFiles(discoveryMap));
  return read.error !== undefined ? undefined : { name, id, props: read.schema?.properties ?? {} };
}

/** A page and one of its card's keys, in withExtras's `unfilled`. */
const unfilledKey = (route: string, key: string): string => `${route}\n${key}`;

const missing = (v: unknown): boolean => v === null || v === undefined || (Array.isArray(v) && v.length === 0);

/** Every page of a listing against its card: `index`, the listing page's path in the pages folder. `unfilled`: the
 *  pages and keys withExtras couldn't fill, each already a problem, so not asked for again. */
export function checkEntries(entries: readonly Entry[], card: Card, index: string, model: PageModel,
  unfilled: ReadonlySet<string> = new Set()): string[] {
  const problems: string[] = [];
  const props: Record<string, PropertySchema> = card.schema.properties ?? {};
  for (const e of entries) {
    const file = model.files.get(e.route)?.path ?? e.route;
    const values = e as unknown as Record<string, unknown>;
    for (const key of card.schema.required ?? []) {
      if (!missing(values[key]) || unfilled.has(unfilledKey(e.route, key))) continue;
      const hint = HINTS[key] ?? (card.extras.includes(key) ? `${key}: <value>, a key its layout declares` : undefined);
      problems.push(`${index}: ${file} has no ${key}, which ${card.label} requires: give it one${hint ? ` (${hint})` : ""}`);
    }
    for (const [key, prop] of Object.entries(props)) {
      const v = values[key];
      if (missing(v)) continue; // no value: only `required` is about that
      const r = checkDeclared(prop, v, "json");
      if (!r.ok) problems.push(`${index}: ${file}: ${key} ${r.message} for ${card.label}`);
    }
  }
  return problems;
}
