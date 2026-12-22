// Collections: a pages folder is a collection, and its entries are what a listing shows of its pages. A folder's
// index.md lists them as `page.children` (derived.ts), and a query lists them on any page (query.ts). The
// site.collections of before 1.0 is gone: collectionsRemoved names the query to declare instead.
//
// An entry has Pattern Dump's fixed shape: route, title, description (the page's, else its first paragraph),
// date, image, tags, draft; and its date and updated as text for readers (dateText, updatedText: date-text.ts). Its date is the page's `date`, else the day git first saw it (`page.created`), else
// null. In pd build a page whose date would come from a shallow clone stops the listing, as a layout that shows
// dates does. The folder's `sort`: "order" (the default) keeps the folder's order, "date" puts the newest first,
// ties by route; a page with no date at all is then a problem in pd build and a note in pd dev, where it sorts
// last.

import { dateFormatter, type DateFormat } from "./date-text.js";
import type { DatesMode, GitDates } from "./git-dates.js";
import type { PageModel } from "./pages.js";
import type { Category, Term } from "./categories.js";

/** One page in a listing. A card that declares fields beyond these gets them on each entry too (withExtras, cards.ts). */
export interface Entry {
  route: string;
  title: string;
  description: string | null;
  date: string | null;
  /** `date` as the site writes it for readers (site.lang, site.dates); null without a date. */
  dateText: string | null;
  updated: string | null;
  /** `updated` as the site writes it for readers; null without one. */
  updatedText: string | null;
  image: string | null;
  tags: Term[];
  categories: Category[];
  draft: boolean;
  /** Its date is after today: pd dev only, since pd build leaves it out. */
  scheduled: boolean;
}

export interface Listed {
  entries: Entry[];
  problems: string[];
  notes: string[];
}

/** How entries are made: the pages' dates from git, pd dev or pd build, and how dates are written for readers
 *  (the site's dateFormat; `en` in the long style without one). */
export interface EntryOptions { dates?: GitDates | undefined; mode: DatesMode; dateFormat?: DateFormat | undefined }

const defaultFormat = dateFormatter("en");

/** An entry from a page's fields and its date, with both dates as text. */
function entry(route: string, title: string, fields: Omit<Entry, "route" | "title" | "date" | "dateText" | "updatedText">,
  date: string | null, format: DateFormat = defaultFormat): Entry {
  return { route, title, ...fields, date, dateText: date === null ? null : format(date),
    updatedText: fields.updated === null ? null : format(fields.updated) };
}

/** The date of the page at `route`: its own, else the day git first saw it. */
export async function dateOf(route: string, model: PageModel, dates: GitDates | undefined, mode: DatesMode)
  : Promise<{ date: string | null; problems: string[]; notes: string[] }> {
  const own = model.entries.get(route)?.date ?? null;
  const file = model.files.get(route);
  if (own !== null || !dates || !file) return { date: own, problems: [], notes: [] };
  const dated = await dates.of(file.path, mode);
  return { date: dated.shallow && mode === "build" ? null : dated.dates.created?.slice(0, 10) ?? null, problems: dated.problems, notes: dated.notes };
}

/** The entry of the page at `route`, with its date (dateOf); undefined for a route that is no page. */
export async function entryOf(route: string, model: PageModel, o: EntryOptions)
  : Promise<{ entry?: Entry; problems: string[]; notes: string[] }> {
  const fields = model.entries.get(route);
  if (!fields) return { problems: [], notes: [] };
  const dated = await dateOf(route, model, o.dates, o.mode);
  const title = model.pages.find(p => p.route === route)?.title ?? route;
  return { entry: entry(route, title, fields, dated.date, o.dateFormat), problems: dated.problems, notes: dated.notes };
}

/** The entries of the folder at `folder` (a route: "/articles/"), sorted as its index.md says. */
export async function entriesOf(folder: string, model: PageModel, o: EntryOptions): Promise<Listed> {
  const listing = model.folders.get(folder);
  if (!listing) return { entries: [], problems: [], notes: [] };
  const titles = new Map(model.pages.map(p => [p.route, p.title]));
  const problems: string[] = [], notes: string[] = [];
  const entries: Entry[] = [];
  for (const route of listing.children) {
    const fields = model.entries.get(route);
    if (!fields) continue;
    const dated = await dateOf(route, model, o.dates, o.mode);
    problems.push(...dated.problems);
    // Why a date is missing matters where the order depends on it.
    if (listing.sort === "date") notes.push(...dated.notes);
    entries.push(entry(route, titles.get(route) ?? route, fields, dated.date, o.dateFormat));
  }
  if (listing.sort === "date") {
    const index = model.files.get(folder)!.path;
    for (const e of entries.filter(e => e.date === null)) {
      const text = `${index}: sort: date, but ${model.files.get(e.route)!.path} has no date: give it one (date: YYYY-MM-DD), or commit it so git dates it`;
      if (o.mode === "build") problems.push(text); else notes.push(`${text}; it is listed last`);
    }
    entries.sort((a, b) => a.date === b.date ? (a.route < b.route ? -1 : 1)
      : a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? 1 : -1);
  }
  return { entries, problems: [...new Set(problems)], notes: [...new Set(notes)] };
}

/** The entries of a tag or category page (terms.ts): its term's published pages, newest first, a page with no date
 *  last, ties by route, as a query with `sort: date` orders them. */
export async function termEntriesOf(route: string, model: PageModel, o: EntryOptions): Promise<Listed> {
  const listed = model.generated.get(route)?.listed ?? [];
  const problems: string[] = [], notes: string[] = [];
  const entries: Entry[] = [];
  for (const r of listed) {
    const got = await entryOf(r, model, o);
    problems.push(...got.problems);
    notes.push(...got.notes);
    if (got.entry) entries.push(got.entry);
  }
  entries.sort((a, b) => a.date === b.date ? (a.route < b.route ? -1 : 1)
    : a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? 1 : -1);
  return { entries, problems: [...new Set(problems)], notes: [...new Set(notes)] };
}

export const COLLECTIONS_KEY = "collections";
type Obj = Record<string, unknown>;

/**
 * site.collections is gone (#235: deprecated in 0.5.0, removed in 1.0): a skin that still lists folders under
 * site.properties.collections in partials/document's schema (`declared`), or a config that sets site.globals.collections
 * (`configured`), gets a problem naming the query to declare instead, as the other old names fail.
 */
export function collectionsRemoved(declared: Obj | undefined, owner: string, configured: Obj | undefined): string[] {
  const problems: string[] = [];
  if (configured && Object.hasOwn(configured, COLLECTIONS_KEY)) {
    problems.push(`site.globals.${COLLECTIONS_KEY} is gone in 1.0: remove it from the config, and declare a query on the layouts that `
      + `show a list of pages (x-pd-query on a sub-key of page)`);
  }
  if (declared) {
    const names = typeof declared["properties"] === "object" && declared["properties"] !== null ? Object.keys(declared["properties"]) : [];
    const first = names[0] ?? "articles";
    problems.push(`${owner} lists site.${COLLECTIONS_KEY}, which is gone in 1.0: remove it from the schema, and declare a query on the `
      + `layouts that show the list instead (x-pd-query on a sub-key of page, such as page.latest with `
      + `{ "collections": ["${first}"], "sort": "date", "limit": 3 })`);
  }
  return problems;
}
