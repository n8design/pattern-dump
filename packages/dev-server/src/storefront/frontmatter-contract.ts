// A storefront page's frontmatter, checked against the layout it uses.
//
// These keys belong to the build, not to a layout (RESERVED_KEYS): `layout` (which layout; when absent, the `childLayout` of the
// nearest folder above the page whose index.md sets one, else `page`), `childLayout` (on a folder's index.md), `order`
// (where in the nav), `nav` (`false` leaves the page out of the nav; the layout's `nav`, the tree, is filled as
// before), the page's search and link-preview keys — `redirectFrom` (old routes that forward
// here), `index` (`false` keeps the page out of search engines and the sitemap), `sitemap` (`false` keeps it out of the
// sitemap and llms.txt only, still indexed), `author` (a key of site.authors; authors.ts), `seo` (`seo.title` and `seo.description` indented under it: the <title> and
// the meta description for search engines, overriding `title` and `description` there only; seo.ts) and `image` (its link-preview
// image, a raster file in the assets or beside the page; checked against the files in page-image.ts) — and its listing keys
// (listing-keys.ts): `date`, `updated`, `tags`, `categories` (declared in storefront.categories), `draft`, and `sort` and `view` on a
// folder's index.md, `perPage` on a folder's index.md (its listing split into pages, pagination.ts), `toc` (the table of contents, toc.ts), and `socialImage` (which variant of the social image
// component the page's link-preview image is rendered from, or `false` for none; social-images.ts). A layout cannot
// declare any of them. Every other key must be declared by the chosen layout's schema — the
// `<stem>.schema.json` beside `layouts/<name>/<name>.hbs` — and is coerced to the type the schema
// declares. Nothing is inferred: a key the schema does not declare is an error, and a layout with no
// schema declares nothing. Four more keys are filled by the storefront itself (`body`, the rendered
// markdown; `nav`; `site`, from storefront.site; and `page`, what is derived for the page); a page cannot
// set them, and a layout requiring them is satisfied.
//
// Every problem is returned, each with the line it is on when it has one, and every problem is fatal to
// the caller (D7). The frontmatter's own grammar errors (readFrontmatterStrict) come first.

import type { DiscoveryMap } from "@pattern-dump/contracts";
import { suggest } from "@pattern-dump/config";
import { checkDeclared, readSchema, type PropertySchema } from "./declared-values.js";
import { DEFAULT_LAYOUT, imageBase, type PageFile } from "./pages.js";
import { isOldRoute } from "./redirects.js";
import { isRelativePath, resolvePageImage } from "./page-images.js";
import type { FrontmatterValue } from "../frontmatter.js";
import { readChildLayout, readDate, readDraft, readFeed, readListed, readPerPage, readSort, readTerms, readUpdated, readView, type FeedSettings, type Read, type SortBy } from "./listing-keys.js";
import { categoryIndex, termIndex, TERM_WORDS, type CategoryIndex, type TermIndex, type TermKind } from "./categories.js";
import { declaredQueries } from "./query.js";
import { checkChildDefaults, defaultsNote, NOT_DEFAULTABLE, originOf, placeOf } from "./folder-defaults.js";
import { layoutIndex } from "./layout-index.js";
import { CHILD_DEFAULTS } from "../frontmatter.js";
import { designFiles } from "./design-files.js";
import { readSocialImage, socialVariants, type SocialChoice } from "./social-images.js";
import { readSeo, type SeoOverrides } from "./seo.js";
import { readAuthor } from "./authors.js";
import type { SiteAuthor } from "@pattern-dump/config";

/** Hugo's date keys, which a page brought over from Hugo still has: what each is in Pattern Dump. */
const HUGO_KEYS: Readonly<Record<string, string>> = {
  lastmod: `Hugo's lastmod is "updated" here (updated: YYYY-MM-DD, set for a real change)`,
  publishDate: `Hugo's publishDate is "date" here (date: YYYY-MM-DD; a date after today keeps the page out of pd build until then)`,
  expiryDate: `Hugo's expiryDate has no equivalent: a page stays until it is removed, or set draft: true`,
};

/** Keys the build owns: they are read by the storefront, never passed to the layout. */
export const RESERVED_KEYS = ["layout", "childLayout", "order", "redirectFrom", "index", "image", "date", "updated", "tags", "categories", "draft", "sort", "view", "toc", "socialImage", "feed", "sitemap", "seo", "author"] as const;
/**
 * Keys the build reads since 1.0, each with the version that added it: reserved like the others, but a layout that
 * declared one before keeps it (the 1.x promise). On its pages the key stays the layout's and the build doesn't read
 * it; a note says so where a page sets it.
 */
export const SINCE_1_0: Readonly<Record<string, { version: string; does: string }>> = {
  perPage: { version: "1.2", does: "to split a folder's listing into pages" },
  canonical: { version: "1.2", does: "as the address search engines index the page at" },
  listed: { version: "1.2", does: "to leave a page out of its folder's listing" },
  // Front Matter CMS's content type (pd front-matter): an editor's note the build reads and ignores.
  fmContentType: { version: "1.2", does: "as Front Matter CMS's content type, an editor's note it otherwise ignores" },
};

/** The build's own `canonical` of a page that has one, unless its layout keeps the key (SINCE_1_0): its value as
 *  written. */
export function canonicalOf(f: PageFile, layout: string, layoutOwns: ReadonlyMap<string, ReadonlySet<string>>): string | undefined {
  const v = f.frontmatter.values["canonical"];
  return typeof v === "string" && !layoutOwns.get("canonical")?.has(layout) ? v : undefined;
}

/** The build's keys for a layout that declares `declared`: the reserved ones, and each key since 1.0 it doesn't declare. */
export const reservedFor = (declared: Readonly<Record<string, unknown>>): string[] =>
  [...RESERVED_KEYS, ...Object.keys(SINCE_1_0).filter(k => !Object.hasOwn(declared, k))];

/** Keys the storefront fills for every page: a page cannot set them. */
export const ASSEMBLY_KEYS = ["body", "nav", "site", "page"] as const;

export interface PageProblem {
  /** The page file, relative to the pages folder. */
  file: string;
  /** 1-based line, when the problem is on one. */
  line?: number;
  message: string;
}

/** The page's own search and link-preview keys, checked for their shape (the image file is checked later). */
export interface BuildKeys {
  /** Old routes that forward to this page, root-relative: slash-wrapped, or a file ending in ".html". */
  redirectFrom?: string[];
  /** false: noindex, and no sitemap entry. */
  index?: boolean;
  /** false: no sitemap entry and not in llms.txt; the page stays indexed. true with index: false is a problem. */
  sitemap?: boolean;
  /** Overrides for search engines only (seo.ts): the whole <title>, and the meta and og:description. */
  seo?: SeoOverrides;
  /** false: the page leaves its folder's listing; it stays in its folder, the nav and the sitemap. */
  listed?: boolean;
  /** The address search engines index the page at, as written: an absolute http(s) URL, or a route of the site. */
  canonical?: string;
  /** A declared author's key (site.authors): the page's author, a Person in its article's JSON-LD and page.author. */
  author?: string;
  /** true: the table of contents in its region (toc.ts); false: none, whatever the layout says. */
  toc?: boolean;
  /** false: the page is left out of the nav, and so has no prev or next and is no neighbour's (pages.ts). */
  nav?: boolean;
  /** A /assets/… path. */
  /** Its link-preview image's URL: a path in the assets, or an image beside the pages (/guide/share.png). */
  image?: string;
  /** The image as the frontmatter writes it ("./share.png"), for messages; the image beside the pages it names. */
  imageAs?: { written: string; beside?: string };
  /** The page's date, YYYY-MM-DD. */
  date?: string;
  /** The page's last real change, YYYY-MM-DD: set by its author, never before `date`. */
  updated?: string;
  tags?: string[];
  /** Declared category keys, in the page's order (an old key resolved to its category). */
  categories?: string[];
  draft?: boolean;
  /** On a folder's index.md: how its pages are listed. */
  sort?: SortBy;
  /** On a folder's index.md: the view its listing is shown in (views.ts checks that it is one). */
  view?: string;
  /** On a folder's index.md: how many pages each page of its listing shows (pagination.ts). */
  perPage?: number;
  /** The variant of the social image component its social image is rendered from; false for none. */
  socialImage?: string | false;
  /** On a folder's index.md: its feed off (false), or its own settings. */
  feed?: false | FeedSettings;
}

/** An old address that would be an old route but for its extension (/Downloads/Guide.pdf): a static host serves it
 *  by that extension, never as the page that forwards, so only the host's own redirect rules can move it. */
const otherFile = (r: unknown): r is string =>
  typeof r === "string" && /\/[^/]*[^/.]\.[A-Za-z0-9]+$/.test(r) && isOldRoute(r.replace(/\.[A-Za-z0-9]+$/, ".html"));

/** An absolute http or https URL, with a host and no fragment. */
function isAbsoluteHttp(v: string): boolean {
  try {
    const u = new URL(v);
    return (u.protocol === "https:" || u.protocol === "http:") && u.host !== "" && u.hash === "" && !/\s/.test(v);
  } catch { return false; }
}

/** The same rule as storefront.image in the config. */
const ASSET_PATH = /^\/assets\/[^?#]+[^/?#]$/;

function checkBuildKeys(values: Record<string, FrontmatterValue>, path: string, at: (key: string, message: string) => void,
  terms: { categories: CategoryIndex; tags: TermIndex; authors?: Readonly<Record<string, SiteAuthor>> }, renamed: (kind: TermKind, from: string, to: string) => void,
  /** The file a relative `image` is resolved against: the page, or the index.md whose childDefaults gave it. */
  imageFrom: string = path,
  /** The social image component and its variants, which `socialImage` names one of; undefined when the site has none. */
  social?: SocialChoice,
  /** The keys with others indented under them (`feed:`). */
  maps: Readonly<Record<string, Readonly<Record<string, FrontmatterValue>>>> = {},
  /** Where a value a folder's childDefaults gave came from, as a message names it (defaultsNote); "" for the page's own. */
  from: (key: string) => string = () => "",
  /** The keys since 1.0 (SINCE_1_0) the page's layout declares itself: the layout's, not read here. */
  layoutOwns: ReadonlySet<string> = new Set()): BuildKeys {
  const out: BuildKeys = {};
  const redirect = values["redirectFrom"];
  if (redirect !== undefined) {
    const list = Array.isArray(redirect) ? redirect : [redirect];
    const files = list.filter(r => !isOldRoute(r) && otherFile(r));
    const bad = list.filter(r => !isOldRoute(r) && !otherFile(r));
    for (const r of files) {
      at("redirectFrom", `redirectFrom: "${String(r)}" is a file that isn't a page: a static host serves it by its extension, `
        + `so a page written there could not forward; forward it with the host's own redirect rules`);
    }
    if (bad.length) {
      at("redirectFrom", `redirectFrom: ${bad.map(r => `"${String(r)}"`).join(", ")} ${bad.length === 1 ? "is" : "are"} not `
        + `an old route: each starts with "/" and ends with "/", a name without an extension, ".html" or ".htm", such as `
        + `"/2019/My_Post/", "/old-page" or "/old/page.html", `
        + `with no empty, "." or ".." part, no query or fragment, no backslash or control character, and no percent-escape `
        + `that doesn't decode or that encodes "/", "." or "\\"`);
    }
    if (!files.length && !bad.length && list.length) out.redirectFrom = list as string[];
  }
  const toc = values["toc"];
  if (toc !== undefined) {
    if (toc === "true" || toc === "false") out.toc = toc === "true";
    else at("toc", `toc must be true or false`);
  }
  // nav: true or false is the build's; the layout's nav (the tree, an assembly key) is another thing of the same name.
  const nav = values["nav"];
  if (nav !== undefined) {
    if (nav === "true" || nav === "false") out.nav = nav === "true";
    else at("nav", `nav must be true or false`);
  }
  const index = values["index"];
  if (index !== undefined) {
    if (index === "true" || index === "false") out.index = index === "true";
    else at("index", `index must be true or false`);
  }
  const sitemap = values["sitemap"];
  if (sitemap !== undefined) {
    if (sitemap !== "true" && sitemap !== "false") at("sitemap", `sitemap must be true or false`);
    else if (sitemap === "true" && out.index === false) {
      // At the page's own key of the two, so the problem is where the page can change it.
      at(from("sitemap") && !from("index") ? "index" : "sitemap", `sitemap: true${from("sitemap")} doesn't go with index: false${from("index")}, `
        + `which keeps the page out of search engines and the sitemap: leave sitemap out (or set it to false), or set index: true`);
    } else out.sitemap = sitemap === "true";
  }
  const image = values["image"];
  if (image !== undefined) {
    if (typeof image === "string" && ASSET_PATH.test(image)) { out.image = image; out.imageAs = { written: image }; }
    else if (typeof image === "string" && isRelativePath(image)) {
      const r = resolvePageImage(image, imageFrom);
      if (r.ok) { out.image = r.url; out.imageAs = { written: image, beside: r.rel }; }
      else at("image", `image "${image}" is outside the pages folder: a relative image stays inside site.pagesDir`);
    }
    else at("image", `image must be a path to a file in the assets, such as "/assets/images/share.png", or an image beside the page, such as "./share.png"`);
  }
  const take = <K extends "date" | "updated" | "draft" | "sort" | "view">(key: K, r: Read<NonNullable<BuildKeys[K]>> | undefined): void => {
    if (r === undefined) return;
    if (r.ok) out[key] = r.value;
    else at(key, r.message);
  };
  const v = (key: string) => values[key];
  take("date", v("date") === undefined ? undefined : readDate(v("date")!));
  take("updated", v("updated") === undefined ? undefined : readUpdated(v("updated")!, out.date));
  for (const [key, index] of [["tags", terms.tags], ["categories", terms.categories]] as const) {
    const r = v(key) === undefined ? undefined : readTerms(v(key)!, index);
    if (r?.ok) {
      out[key] = r.value.keys;
      for (const x of r.value.renamed) renamed(index.kind, x.from, x.to);
    } else if (r) at(key, r.message);
  }
  take("draft", v("draft") === undefined ? undefined : readDraft(v("draft")!));
  take("sort", v("sort") === undefined ? undefined : readSort(v("sort")!, path));
  take("view", v("view") === undefined ? undefined : readView(v("view")!, path));
  if (v("perPage") !== undefined && !layoutOwns.has("perPage")) {
    const r = readPerPage(v("perPage")!, path);
    if (r.ok) out.perPage = r.value;
    else at("perPage", r.message);
  }
  if (v("feed") !== undefined || maps["feed"] !== undefined) {
    const r = readFeed(v("feed"), maps["feed"], path);
    if (r.ok) out.feed = r.value;
    else at("feed", r.message);
  }
  if (v("socialImage") !== undefined) {
    const r = readSocialImage(v("socialImage")!, social);
    if (r.ok) out.socialImage = r.value;
    else at("socialImage", r.message);
  }
  if (v("author") !== undefined) {
    const r = readAuthor(v("author")!, terms.authors ?? {});
    if (r.ok) out.author = r.value;
    else at("author", r.message);
  }
  if (v("listed") !== undefined && !layoutOwns.has("listed")) {
    const r = readListed(v("listed")!);
    if (r.ok) out.listed = r.value;
    else at("listed", r.message);
  }
  if (v("canonical") !== undefined && !layoutOwns.has("canonical")) {
    const c = v("canonical")!;
    if (typeof c === "string" && (isAbsoluteHttp(c) || isOldRoute(c) && c.endsWith("/"))) out.canonical = c;
    else at("canonical", `canonical ${Array.isArray(c) ? "is a list" : `"${c}"`}: give one address, an absolute URL such as `
      + `"https://example.com/post/", or a page of this site such as "/articles/post/"`);
  }
  if (v("seo") !== undefined || maps["seo"] !== undefined) {
    const r = readSeo(maps["seo"]);
    for (const p of r.problems) at(p.key, p.message);
    if (r.value) out.seo = r.value;
  }
  return out;
}

export interface CheckedPage {
  /** The layout component, e.g. "layouts/article" or "templates/article" (layout-index.ts). Set even when it does
   *  not exist ("layouts/<name>" then). */
  layoutId: string;
  /** The layout's name, as a page names it ("article"). */
  layoutName: string;
  /** The key the page's rendered markdown is given to the layout under: its schema's x-pd-content, else "body". */
  bodySlot: string;
  /** The frontmatter for the layout: declared keys only, coerced to their declared types. */
  values: Record<string, unknown>;
  /** The page's search and link-preview keys, for the build (never passed to the layout). */
  build: BuildKeys;
  problems: PageProblem[];
  /** Warnings that don't stop the page: an old category key it still names. One line each, with file and line. */
  notes: string[];
}

interface LayoutSchema { required?: string[]; properties?: Record<string, PropertySchema> }

/** The layouts a page can choose, by name (layout-index.ts): layouts/ components and marked page and template patterns. */
export async function layoutNames(discoveryMap: DiscoveryMap): Promise<string[]> {
  return [...(await layoutIndex(discoveryMap)).names];
}

/** `categories` and `tags`: the declared ones (the page model's); no categories and any tag when left out. */
/** `socialComponent`: site.socialImages.component, whose variants a page's `socialImage` names; undefined when off. */
export async function checkPageFrontmatter(page: PageFile, discoveryMap: DiscoveryMap, categories: CategoryIndex = categoryIndex(undefined),
  tags: TermIndex = termIndex("tag", undefined), shownPath: (path: string) => string = p => p,
  socialComponent?: string, authors: Readonly<Record<string, SiteAuthor>> = {}): Promise<CheckedPage> {
  const { values, errors, lines } = page.frontmatter;
  const problems: PageProblem[] = errors.map(e => ({ file: page.path, line: e.line, message: e.message }));
  // A defaulted value that is wrong on its own is the index.md's problem, reported there once (its childDefaults check,
  // below); a page reports one only where it conflicts with the page's own keys, or with a value another folder gave
  // (#216). Found by checking, per index.md, only the values it gave, with the same arguments, and comparing messages:
  // that is what its own childDefaults check sees.
  const alone = new Map<string, Set<string>>();
  const wrongAlone = (key: string, message: string): boolean => {
    const from = originOf(page, key)!.from;
    let found = alone.get(from);
    if (!found) {
      const seen = new Set<string>();
      const given = <T>(o: Readonly<Record<string, T>>): Record<string, T> =>
        Object.fromEntries(Object.entries(o).filter(([k]) => originOf(page, k)?.from === from));
      checkBuildKeys(given(values), page.path, (k, m) => { seen.add(`${k}\n${m}`); }, { categories, tags, authors }, () => {},
        imageBase(page), social, given(page.frontmatter.maps), k => { const o = originOf(page, k); return o ? defaultsNote(o) : ""; });
      alone.set(from, found = seen);
    }
    return found.has(`${key}\n${message}`);
  };
  // A value a folder set (folder-defaults.ts) is named with the index.md and line it came from, in place of a line.
  const at = (key: string, message: string): void => {
    if (originOf(page, key)) { if (!wrongAlone(key, message)) problems.push({ file: placeOf(page, key), message }); return; }
    problems.push({ file: page.path, ...(lines[key] !== undefined ? { line: lines[key] } : {}), message });
  };
  const notes: string[] = [];
  const where = (key: string) => placeOf(page, key);
  const renamed = (kind: TermKind, from: string, to: string): void => {
    const w = TERM_WORDS[kind];
    notes.push(`warning: ${where(w.many)}: ${w.one} "${from}" is now "${to}" (renamed in ${w.config}): write "${to}"`);
  };
  const social: SocialChoice | undefined = socialComponent !== undefined
    ? { component: socialComponent, variants: socialVariants(socialComponent, discoveryMap) } : undefined;
  const buildKeys = (layoutOwns?: ReadonlySet<string>) => checkBuildKeys(values, page.path, at, { categories, tags, authors }, renamed, imageBase(page), social, page.frontmatter.maps,
    key => { const o = originOf(page, key); return o ? defaultsNote(o) : ""; }, layoutOwns);

  // ---- layout: its own, else its folder's childLayout (pages.ts), else the default ----
  const index = await layoutIndex(discoveryMap);
  const known = index.names;
  const isLayout = (name: string) => index.has(name);
  const notALayout = (subject: string, name?: string) => {
    const clash = name !== undefined ? index.clash(name, shownPath) : undefined;
    if (clash) return `${subject} is not a layout: ${clash}`;
    return known.length
      ? `${subject} is not a layout: the layouts are ${known.map(n => `"${n}"`).join(", ")}`
      : `${subject} is not a layout: the project has no layouts (components in a layouts/ folder of its patterns, or `
        + `page and template patterns marked with x-pd-layout)`;
  };
  // This index.md's childDefaults (folder-defaults.ts): keys that can't be defaulted, and the build keys' values,
  // checked once here, so a folder with no pages yet is checked too. The rest is checked on each page that takes it.
  const block = page.frontmatter.childDefaults;
  if (block) {
    for (const p of checkChildDefaults(page)) problems.push({ file: page.path, ...(p.line !== undefined ? { line: p.line } : {}), message: p.message });
    const defaultsAt = (key: string, message: string): void => {
      const line = lines[`${CHILD_DEFAULTS}.${key}`];
      problems.push({ file: page.path, ...(line !== undefined ? { line } : {}), message: `${CHILD_DEFAULTS}.${message}` });
    };
    const defaultable = Object.fromEntries(Object.entries(block.values).filter(([k]) => !(NOT_DEFAULTABLE as readonly string[]).includes(k)));
    checkBuildKeys(defaultable, page.path, defaultsAt, { categories, tags, authors }, () => {}, page.path, social);
    const childLayout = block.values["layout"];
    if (childLayout !== undefined) {
      const r = readChildLayout(childLayout, page.path);
      if (!r.ok) defaultsAt("layout", `layout: ${r.message.replace(/^childLayout/, "layout")}`);
      else if (!isLayout(r.value)) defaultsAt("layout", `layout: ${notALayout(`"${r.value}"`, r.value)}`);
    }
  }
  // The default layout this index.md gives its folder's pages: checked here, once, whether or not a page takes it.
  const rawChild = values["childLayout"];
  if (rawChild !== undefined) {
    const r = readChildLayout(rawChild, page.path);
    if (!r.ok) at("childLayout", r.message);
    else if (!isLayout(r.value)) at("childLayout", notALayout(`childLayout "${r.value}"`, r.value));
  }
  const rawLayout = values["layout"];
  const inherited = rawLayout === undefined ? page.inherited : undefined;
  let layout = inherited?.layout ?? DEFAULT_LAYOUT;
  if (Array.isArray(rawLayout)) at("layout", "layout must be one layout name, not a list");
  else if (rawLayout !== undefined) layout = rawLayout;
  const layoutId = index.idOf(layout) ?? `layouts/${layout}`;
  /** The layout as messages name it: with where it came from, when the page took it from its folder. */
  const named = `layout "${layout}"${inherited ? ` (the childLayout of ${inherited.from})` : ""}`;
  const entry = isLayout(layout) ? discoveryMap.get(layoutId) : undefined;
  if (!entry || Array.isArray(rawLayout)) {
    if (!Array.isArray(rawLayout)) {
      const problem = notALayout(named, layout);
      if (inherited) problems.push({ file: page.path, message: problem });
      else at("layout", problem);
    }
    return { layoutId, layoutName: layout, bodySlot: "body", values: {}, build: buildKeys(), problems, notes };
  }

  // ---- the layout's schema: what a page may set ----
  const read = await readSchema(entry.schemaPath, designFiles(discoveryMap));
  if (read.error !== undefined) {
    problems.push({ file: page.path, message: `the schema of ${named} cannot be read: ${read.error}` });
    return { layoutId, layoutName: layout, bodySlot: "body", values: {}, build: buildKeys(), problems, notes };
  }
  const schema: LayoutSchema = read.schema ?? {};
  const hasSchema = read.schema !== undefined;
  const declared = schema.properties ?? {};
  // A key the build owns can't also be the layout's: a page would set one value for two readers.
  for (const key of RESERVED_KEYS) {
    if (Object.hasOwn(declared, key)) {
      problems.push({ file: page.path, message: `layout "${layout}" declares "${key}", which a page sets for the build, `
        + `not for its layout: rename it in the layout's schema` });
    }
  }
  // A key the build reads since 1.0 that the layout declares stays the layout's (SINCE_1_0).
  const layoutOwns = new Set(Object.keys(SINCE_1_0).filter(k => Object.hasOwn(declared, k)));
  for (const key of layoutOwns) {
    if (values[key] === undefined) continue;
    const s = SINCE_1_0[key]!;
    notes.push(`warning: ${where(key)}: layout "${layout}" declares "${key}", which Pattern Dump reads since ${s.version} ${s.does}: `
      + `here it stays the layout's, so rename it in the layout's schema for the build to read it`);
  }
  const reserved = reservedFor(declared);
  const build = buildKeys(layoutOwns);
  // perPage pages the listing the layout shows: a layout that shows none would repeat the page at every number.
  if (build.perPage !== undefined && !showsListing(schema)) {
    at("perPage", `perPage splits the listing ${named} shows, but it shows none (it declares neither page.children nor page.listing): `
      + `remove perPage, or give the page a layout that shows its listing`);
  }
  // ---- the body slot: where the page's rendered markdown goes (x-pd-content, else body) ----
  const slot = bodySlotOf(schema);
  if (slot.problem) problems.push({ file: page.path, message: `${named} ${slot.problem}` });
  const bodySlot = slot.name;
  const filled = (key: string) => (ASSEMBLY_KEYS as readonly string[]).includes(key) || key === bodySlot;
  // The keys that set the layout's queries (query.ts reads and checks them): the build's, like the reserved keys.
  const forQueries = declaredQueries(read.schema).map(q => q.name);

  // ---- every key the page sets ----
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (reserved.includes(key) || forQueries.includes(key)) continue;
    if (key === "nav") continue; // nav: true or false, checked with the build's keys (checkBuildKeys)
    if (filled(key)) {
      at(key, key === bodySlot && key !== "body"
        ? `"${key}" is filled by Pattern Dump with the page's markdown (x-pd-content of ${named}), not by a page`
        : `"${key}" is filled by Pattern Dump, not by a page`);
      continue;
    }
    const prop = Object.hasOwn(declared, key) ? declared[key] : undefined;
    if (!prop) {
      const hugo = Object.hasOwn(HUGO_KEYS, key) ? `: ${HUGO_KEYS[key]}` : undefined;
      if (!hasSchema) { at(key, `"${key}" is not declared by ${named}, which has no schema${hugo ?? ""}`); continue; }
      const near = suggest(key, [...Object.keys(declared), ...reserved, ...forQueries]);
      at(key, `"${key}" is not declared by ${named}${hugo ?? (near ? `: did you mean "${near}"?` : "")}`);
      continue;
    }
    const r = checkDeclared(prop, value, "frontmatter");
    if (r.ok) out[key] = r.value;
    else at(key, `"${key}" ${r.message}`);
  }

  // ---- keys with options under them: only a query of the layout takes them ----
  for (const key of Object.keys(page.frontmatter.maps ?? {})) {
    if (forQueries.includes(key) || key === "feed" || key === "seo") continue;
    const known = Object.hasOwn(declared, key) || reserved.includes(key) || (ASSEMBLY_KEYS as readonly string[]).includes(key);
    if (key === "sitemap") { at(key, `sitemap takes true or false, on the line: Hugo's sitemap: with disable: true under it is "sitemap: false" here`); continue; }
    if (known) { at(key, `"${key}" has keys indented under it, which only a query of the layout takes: write its value on the line`); continue; }
    const near = suggest(key, [...Object.keys(declared), ...reserved, ...forQueries]);
    at(key, `"${key}" is not declared by ${named}${near ? `: did you mean "${near}"?` : ""}`);
  }

  // ---- what the layout requires ----
  for (const key of schema.required ?? []) {
    if (filled(key)) continue;
    if (!(key in values) && !(key in (page.frontmatter.maps ?? {}))) problems.push({ file: page.path, message: `"${key}" is required by ${named}` });
  }

  return { layoutId, layoutName: layout, bodySlot, values: out, build, problems, notes };
}

/** Whether a layout's schema shows a listing: it declares page.children or page.listing. */
export function showsListing(schema: unknown): boolean {
  const page = (schema as { properties?: Record<string, { properties?: Record<string, unknown> }> } | undefined)?.properties?.["page"]?.properties;
  return page !== undefined && (Object.hasOwn(page, "children") || Object.hasOwn(page, "listing"));
}

/** The body slot of a layout's schema: the property `x-pd-content` names, which must be a declared string with
 *  `"contentMediaType": "text/markdown"` (the page's markdown, rendered, goes into it unescaped); else "body". A
 *  problem names what is wrong, and the slot is then "body". */
export function bodySlotOf(schema: LayoutSchema): { name: string; problem?: string } {
  const named = (schema as Record<string, unknown>)["x-pd-content"];
  if (named === undefined) return { name: "body" };
  const prop = typeof named === "string" && Object.hasOwn(schema.properties ?? {}, named) ? schema.properties![named] as Record<string, unknown> : undefined;
  if (!prop) return { name: "body", problem: `puts the page's markdown into ${JSON.stringify(named)} (x-pd-content), which it does not declare` };
  const types = prop["type"] === undefined ? [] : Array.isArray(prop["type"]) ? prop["type"] : [prop["type"]];
  if (!types.includes("string") || prop["contentMediaType"] !== "text/markdown") {
    return { name: "body", problem: `puts the page's markdown into "${named}" (x-pd-content), which must be a string with "contentMediaType": "text/markdown"` };
  }
  return { name: named as string };
}
