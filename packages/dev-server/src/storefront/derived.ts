// What the storefront derives for a page, passed to its layout as `page`.
//
// The shape is Pattern Dump's, fixed, and owned here: a skin never declares it, it only opts in. A layout
// that declares `page` in its schema, with sub-properties, gets exactly the sub-keys it declares, each
// present and null where nothing is derived; a layout that does not declare `page` gets none. A declared
// sub-key Pattern Dump does not fill is a problem that names the ones it does.
//
// The same shape bounds the sample data (sample-data.ts): the renderer merges a layout's sample data
// beneath a page's values key by key, so a sample key outside this shape, at any depth, would show on
// every page using the layout.

import type { StorefrontNavItem, StorefrontPagesResponse } from "@pattern-dump/contracts";
import type { Entry } from "./collections.js";
import type { Category, Term } from "./categories.js";

/** A link to another page. */
export interface PageLink { route: string; title: string }
/** A heading in the page's markdown, with the id it carries. */
export interface PageHeading { level: number; text: string; anchor: string }

/** Everything Pattern Dump can derive for a page. */
export interface DerivedPage {
  headings: PageHeading[];
  section: PageLink | null;
  breadcrumbs: PageLink[];
  prev: PageLink | null;
  next: PageLink | null;
  /** The day git first saw the page. */
  created: string | null;
  /** `created` as the site writes it for readers (site.lang in the style of site.dates: date-text.ts). */
  createdText: string | null;
  /** The page's own `updated`, its last real change; null without one. Never git's last commit. */
  updated: string | null;
  /** `updated` as the site writes it for readers. */
  updatedText: string | null;
  /** A folder's index.md: its pages (collections.ts); [] on any other page. */
  children: Entry[];
  /** The page's date, YYYY-MM-DD: its own, else the day git first saw it. */
  date: string | null;
  /** `date` as the site writes it for readers. */
  dateText: string | null;
  /** The page's tags (categories.ts), in its order; [] when it has none. */
  tags: Term[];
  /** The page's categories (categories.ts), in its order; [] when it has none. */
  categories: Category[];
  /** A generated tag or category page (terms.ts): its term, with its count of pages; null on any other page. */
  term: TermPage | null;
  /** A generated index of tags or categories: every term with a page, by label; null on any other page. */
  terms: TermPage[] | null;
  /** A folder's index.md: its pages rendered through the view it names (views.ts), as HTML; null on any other page. */
  listing: string | null;
  /** The layout's regions (regions.ts), by name: each one's HTML, null when the page puts nothing there. */
  regions: Record<string, string | null>;
  /** A component page or their overview (kiosk/): the component navigation, each group with its pages, each page with
   *  its status (for `data-status`) and whether it is this one; null on any other page. */
  components: ComponentNavGroup[] | null;
  /** A component page (kiosk/): the themes its examples are offered, each with its swatch colours and whether it is the
   *  default, for a skin that shows them in a pattern of its own; null on any other page. */
  themes: Array<{ name: string; swatch: string[]; default: boolean }> | null;
  /** The page's author (`author:`, a key of site.authors): `{ key, name, url }`, url null without one; null when the
   *  page names none. */
  author: { key: string; name: string; url: string | null } | null;
}

/** One group of the component navigation (page.components). */
export interface ComponentNavGroup {
  title: string;
  /** The group's place in the overview. */
  route: string;
  components: Array<{ title: string; route: string; status: string; current: boolean }>;
}

/** A tag or category with a generated page, as its page and its index get it. */
export interface TermPage { key: string; label: string; description: string | null; route: string; count: number }

/** A value with no keys of its own; an object with exactly these fields; a list of one shape. */
export type Shape = "value" | { fields: Record<string, Shape> } | { items: Shape } | { map: Shape };

const LINK: Shape = { fields: { route: "value", title: "value" } };
/** A tag or a category (categories.ts). */
export const TERM: Shape = { fields: { key: "value", label: "value", description: "value", route: "value" } };
export const CATEGORY: Shape = TERM;
const TERM_PAGE: Shape = { fields: { key: "value", label: "value", description: "value", route: "value", count: "value" } };
/** An entry of a listing (collections.ts). */
export const ENTRY: Shape = {
  fields: {
    route: "value", title: "value", description: "value", date: "value", dateText: "value", updated: "value", updatedText: "value", image: "value", tags: { items: TERM },
    categories: { items: CATEGORY }, draft: "value", scheduled: "value",
  },
};

/** The shape of `page`, field by field. */
export const PAGE_SHAPE: { fields: Record<keyof DerivedPage, Shape> } = {
  fields: {
    headings: { items: { fields: { level: "value", text: "value", anchor: "value" } } },
    section: LINK,
    breadcrumbs: { items: LINK },
    prev: LINK,
    next: LINK,
    created: "value",
    createdText: "value",
    updated: "value",
    updatedText: "value",
    children: { items: ENTRY },
    date: "value",
    dateText: "value",
    tags: { items: TERM },
    categories: { items: CATEGORY },
    term: TERM_PAGE,
    terms: { items: TERM_PAGE },
    listing: "value",
    regions: { map: "value" },
    components: { items: { fields: { title: "value", route: "value", components: { items: { fields: { title: "value", route: "value", status: "value", current: "value" } } } } } },
    themes: { items: { fields: { name: "value", swatch: { items: "value" }, default: "value" } } },
    author: { fields: { key: "value", name: "value", url: "value" } },
  },
};

/** The sub-keys of `page` Pattern Dump fills today. Each later step adds the keys it derives. */
export const FILLED: readonly (keyof DerivedPage)[] = ["headings", "section", "breadcrumbs", "prev", "next", "created", "createdText", "updated", "updatedText", "children", "date", "dateText", "tags", "categories", "term", "terms", "listing", "regions", "components", "themes", "author"];

/** Sub-keys Pattern Dump filled once and no longer does, with what to declare instead. */
export const RETIRED: Readonly<Record<string, string>> = {
  modified: `git's last commit counts a typo fix as a change. Declare "page.updated" instead: the page's own updated: date, set for real changes`,
};

/** A page's place in the site. */
export type Position = Pick<DerivedPage, "section" | "breadcrumbs" | "prev" | "next">;

/** What positionOf looks pages up in: the same for every page of a site, so worked out once per site (the page
 *  model is shared by every page and never changed). */
interface NavIndex { titles: Map<string, string>; flat: StorefrontNavItem[]; flatAt: Map<string, number> }
const navIndexes = new WeakMap<object, NavIndex>();
function navIndex(site: Pick<StorefrontPagesResponse, "pages" | "nav">): NavIndex {
  let index = navIndexes.get(site);
  if (!index) {
    const flat: StorefrontNavItem[] = site.nav.flatMap(n => [n, ...(n.children ?? [])]);
    const flatAt = new Map<string, number>();
    flat.forEach((n, i) => { if (!flatAt.has(n.route)) flatAt.set(n.route, i); });
    index = { titles: new Map(site.pages.map(p => [p.route, p.title])), flat, flatAt };
    navIndexes.set(site, index);
  }
  return index;
}

/**
 * Where `route` sits, from the pages and the nav alone (the inputs the watcher's pages fingerprint covers,
 * so a change to any of them reloads every page):
 *  - `section`: the top-level nav entry the page falls under (a folder's entry is its index.md), by the
 *    page's first path segment; a top-level page is its own section. Null when no entry holds it.
 *  - `breadcrumbs`: Home, then each folder above the page, by its index.md, down to its parent; the
 *    page itself is not one. Empty for the home page. From the folders, so it reaches pages the nav
 *    does not (the nav is one level deep).
 *  - `prev` and `next`: the neighbours in the nav read depth first (an entry, then its children), across
 *    sections. Null at either end, and for a page the nav does not list.
 */
export function positionOf(route: string, site: Pick<StorefrontPagesResponse, "pages" | "nav">): Position {
  const { titles, flat, flatAt } = navIndex(site);
  const link = (r: string): PageLink | null => titles.has(r) ? { route: r, title: titles.get(r)! } : null;

  const segments = route.split("/").filter(Boolean);
  const breadcrumbs = segments
    .map((_, i) => link(i === 0 ? "/" : `/${segments.slice(0, i).join("/")}/`))
    .filter((l): l is PageLink => l !== null);

  const top = segments.length ? `/${segments[0]}/` : "/";
  const entry = site.nav.find(n => n.route === top) ?? null;

  const at = flatAt.get(route) ?? -1;
  const linkOf = (n: StorefrontNavItem | undefined): PageLink | null => n ? { route: n.route, title: n.title } : null;
  return {
    section: entry ? { route: entry.route, title: entry.title } : null,
    breadcrumbs,
    prev: at > 0 ? linkOf(flat[at - 1]) : null,
    next: at >= 0 ? linkOf(flat[at + 1]) : null,
  };
}

type Prop = Record<string, unknown>;
const isObject = (v: unknown): v is Prop => typeof v === "object" && v !== null && !Array.isArray(v);

export interface PageDeclaration {
  /** The sub-keys of `page` the layout declares; undefined when it does not declare `page`. */
  declared: string[] | undefined;
  problems: string[];
}

/** What `layoutId`'s schema declares for `page`, and every declared sub-key Pattern Dump does not fill. */
export function checkPageDeclaration(schema: unknown, layoutId: string, filled: readonly string[] = FILLED): PageDeclaration {
  const props = isObject(schema) && isObject(schema["properties"]) ? schema["properties"] : {};
  const page = Object.hasOwn(props, "page") ? props["page"] : undefined;
  if (page === undefined) return { declared: undefined, problems: [] };
  const subs = isObject(page) && isObject(page["properties"]) ? page["properties"] : {};
  const declared = Object.keys(subs);
  // A query (query.ts) is a sub-key the layout names itself: x-pd-query on it.
  const isQuery = (key: string) => { const sub = subs[key]; return isObject(sub) && Object.hasOwn(sub, "x-pd-query") && !Object.hasOwn(RETIRED, key); };
  const fills = filled.length ? `it fills ${filled.map(k => `page.${k}`).join(", ")}` : "it fills none yet";
  const problems = declared
    .filter(key => !filled.includes(key) && !isQuery(key))
    .map(key => Object.hasOwn(RETIRED, key) ? `${layoutId} declares "page.${key}", which Pattern Dump no longer fills: ${RETIRED[key]}`
      : `${layoutId} declares "page.${key}", which Pattern Dump does not fill (${fills})`);
  return { declared, problems };
}

/** The `page` a layout gets: each declared sub-key, with its derived value or null. */
export function pageValue(declared: readonly string[], derived: Partial<DerivedPage>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of declared) out[key] = Object.hasOwn(derived, key) ? derived[key as keyof DerivedPage] ?? null : null;
  return out;
}

/** Every key path in `value` outside `shape`, at any depth (`page.prev.extra`, `page.headings[0].x`). */
export function outsideShape(value: unknown, shape: Shape, path: string): string[] {
  if (Array.isArray(value)) {
    // A list where a list is declared holds items of its shape; anywhere else its items hold plain values.
    const item = typeof shape === "object" && "items" in shape ? shape.items : "value";
    return value.flatMap((v, i) => outsideShape(v, item, `${path}[${i}]`));
  }
  if (!isObject(value)) return [];
  // Any key, each value of one shape (page.regions: the layout's own region names).
  if (typeof shape === "object" && "map" in shape) return Object.entries(value).flatMap(([key, v]) => outsideShape(v, shape.map, `${path}.${key}`));
  const fields = typeof shape === "object" && "fields" in shape ? shape.fields : {};
  return Object.entries(value).flatMap(([key, v]) =>
    Object.hasOwn(fields, key) ? outsideShape(v, fields[key]!, `${path}.${key}`) : [`${path}.${key}`]);
}
