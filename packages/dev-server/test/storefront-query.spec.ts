// Queries: every list of pages that isn't a folder's own listing. A layout names one as a sub-key of page with
// x-pd-query and its defaults; a page overrides options in a block under the query's name (`related:` with `  limit: 5` indented under it), or
// turns it off with `<name>: false`.
// The layout gets { entries, listing }: the pages, and the same through the query's view. Hand-picked pages come
// first, then the pages of the collections that match the categories and tags, sorted, to the limit. The current
// page, drafts and scheduled pages never appear, and a page never comes twice. Every value is checked.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { save } from "../../../test-support/save.js";

const roots: string[] = [];
afterAll(async () => { await Promise.all(roots.map(r => rm(r, { recursive: true, force: true }))); });

const md = (title: string, extra = "", body = `Body of ${title}.`): string => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;
const json = (v: unknown) => JSON.stringify(v);
const FIELDS = { route: { type: "string" }, title: { type: "string" }, date: { type: ["string", "null"] }, image: { type: ["string", "null"] } };
const RELATED = { collections: "same", sort: "relevance", limit: 3, view: "list" };

/** The layout prints the entries' titles (R[...]) and the listing (L[...]), so each case reads both. */
const articleLayout = (query: unknown, extra: Record<string, unknown> = {}) => ({
  "layouts/article/article.hbs": `<main><h1>{{title}}</h1>R[{{#each page.related.entries}}{{title}};{{/each}}]L[{{{page.related.listing}}}]</main>`,
  "layouts/article/article.schema.json": json({ properties: { title: { type: "string" }, page: { type: "object", properties: { related: { "x-pd-query": query, ...extra } } } } }),
});
const SKIN: Record<string, string> = {
  "layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
  "layouts/page/page.schema.json": json({ properties: { title: { type: "string" } } }),
  "layouts/home/home.hbs": `<main><h1>{{title}}</h1>R[{{#each page.latest.entries}}{{title}};{{/each}}]</main>`,
  "layouts/home/home.schema.json": json({ properties: { title: { type: "string" }, page: { type: "object", properties: { latest: { "x-pd-query": { sort: "date", limit: 2 } } } } } }),
  ...articleLayout(RELATED),
  "components/list-card/list-card.hbs": `<a href="{{route}}">{{title}}</a>`,
  "components/list-card/list-card.schema.json": json({ required: ["route", "title"], properties: FIELDS }),
  "components/grid-card/grid-card.hbs": `<a href="{{route}}">{{title}} [{{image}}]</a>`,
  "components/grid-card/grid-card.schema.json": json({ required: ["route", "title", "image"], properties: FIELDS }),
  "views/list/list.hbs": `<ul class="view-list">{{#each entries}}<li>{{> components-list-card }}</li>{{/each}}</ul>`,
  "views/list/list.schema.json": json({ properties: { entries: { type: "array", "x-pd-card": "components/list-card" } } }),
  "views/grid/grid.hbs": `<ul class="view-grid">{{#each entries}}<li>{{> components-grid-card }}</li>{{/each}}</ul>`,
  "views/grid/grid.schema.json": json({ properties: { entries: { type: "array", "x-pd-card": "components/grid-card" } } }),
};
const CATEGORIES = { guides: { label: "Guides" }, design: { label: "Design", aliases: ["ds"] } };

/** The site: four articles and a note, each with its tags and categories. `a` is the page most cases open. */
const site = (a = "", extra: Record<string, string> = {}): Record<string, string> => ({
  "index.md": md("Home", "layout: home\n"),
  "about.md": md("About"),
  "articles/index.md": md("Articles", "childLayout: article\n"),
  "articles/a.md": md("Alpha", `date: 2026-11-03\ntags: [css, grid]\ncategories: [guides]\n${a}`),
  "articles/b.md": md("Bravo", "date: 2026-11-02\ntags: [css]\ncategories: [design]\n"),
  "articles/c.md": md("Charlie", "date: 2026-11-01\ntags: [grid]\ncategories: [design, guides]\n"),
  "articles/d.md": md("Delta", "date: 2026-10-01\n"),
  "notes/index.md": md("Notes"),
  "notes/n.md": md("November", "layout: article\ndate: 2026-11-04\ntags: [css]\n"),
  ...extra,
});

async function assemble(route: string, pages: Record<string, string>, o: { skin?: Record<string, string>; build?: boolean; extra?: Partial<PageAssembly> } = {}) {
  const root = await mkdtemp(join(tmpdir(), "pd-query-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(o.skin ?? SKIN)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const render = createRenderer({ patternsDir: dir, discoveryMap, handleMap });
  const heads: string[][] = [];
  const leave = o.build ? "leave-out" : "show";
  const model = await readPages(join(root, "pages"), { drafts: leave, scheduled: leave, today: "2026-11-15", categories: CATEGORIES });
  const page = await assemblePage(route, model, {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    site: undefined, workbenchUrl: "https://wb.example/", shown: p => p,
    head: async (_layout, _html, placed) => { heads.push([...placed]); return ""; },
    image: async () => ({ ok: false, message: "no images here" }), render,
    ...(o.build ? {} : { live: { wsPort: 1, generation: "" } }), ...o.extra,
  } as PageAssembly);
  const titles = /R\[([^\]]*)\]/.exec(page.html)?.[1]?.split(";").filter(Boolean) ?? null;
  const listing = /L\[([\s\S]*?)\]<\/main>/.exec(page.html)?.[1] ?? null;
  return { ...page, titles, listing, placed: heads.at(-1) ?? [] };
}

describe("a query's pages", () => {
  it("takes the layout's defaults: the same folder, most relevant first, to the limit, through the view", async () => {
    const p = await assemble("/articles/a/", site());
    expect(p.problems).toEqual([]);
    // Charlie shares grid and guides (2), Bravo css (1), Delta nothing; Alpha is the page itself.
    expect(p.titles).toEqual(["Charlie", "Bravo", "Delta"]);
    expect(p.listing).toBe(`<ul class="view-list"><li><a href="/articles/c/">Charlie</a></li><li><a href="/articles/b/">Bravo</a></li><li><a href="/articles/d/">Delta</a></li></ul>`);
    expect(p.placed).toContain("views/list");
  });

  it("sorts by date, newest first, or oldest first with order: asc", async () => {
    expect((await assemble("/articles/a/", site("related:\n  sort: date\n"))).titles).toEqual(["Bravo", "Charlie", "Delta"]);
    expect((await assemble("/articles/a/", site("related:\n  sort: date\n  order: asc\n"))).titles).toEqual(["Delta", "Charlie", "Bravo"]);
  });

  it("gives each page its date as text, in the site's language", async () => {
    const skin = { ...SKIN, "layouts/article/article.hbs": `<main><h1>{{title}}</h1>R[{{#each page.related.entries}}{{title}} {{dateText}};{{/each}}]L[]</main>` };
    expect((await assemble("/articles/a/", site("related:\n  sort: date\n"), { skin, extra: { lang: "en-GB" } })).titles)
      .toEqual(["Bravo 2 November 2026", "Charlie 1 November 2026", "Delta 1 October 2026"]);
  });

  it("sorts by title, A to Z, or Z to A with order: desc", async () => {
    expect((await assemble("/articles/a/", site("related:\n  sort: title\n"))).titles).toEqual(["Bravo", "Charlie", "Delta"]);
    expect((await assemble("/articles/a/", site("related:\n  sort: title\n  order: desc\n"))).titles).toEqual(["Delta", "Charlie", "Bravo"]);
  });

  it("stops at the limit", async () => {
    expect((await assemble("/articles/a/", site("related:\n  limit: 1\n"))).titles).toEqual(["Charlie"]);
  });

  it("puts hand-picked pages first, in their order, and never repeats one", async () => {
    const p = await assemble("/articles/a/", site("related:\n  pages: [notes/n.md, articles/d.md]\n"));
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual(["November", "Delta", "Charlie"]);
  });

  it("lists the collections named, and every folder without any", async () => {
    expect((await assemble("/articles/a/", site("related:\n  collections: notes\n"))).titles).toEqual(["November"]);
    // November shares css (1) and is newer than Bravo (1).
    expect((await assemble("/articles/a/", site("related:\n  collections: [articles, notes]\n"))).titles).toEqual(["Charlie", "November", "Bravo"]);
    // The home page's latest: no collections, by date, two.
    expect((await assemble("/", site())).titles).toEqual(["November", "Alpha"]);
  });

  it("keeps the pages with any of the tags, or with all of them", async () => {
    const note = (q: string) => site("", { "notes/n.md": md("November", `layout: article\ndate: 2026-11-04\ntags: [css]\nrelated:\n  collections: articles\n${q}`) });
    expect((await assemble("/notes/n/", note("  tags: [grid]\n"))).titles).toEqual(["Alpha", "Charlie"]);
    expect((await assemble("/notes/n/", note("  tags: [css, grid]\n  match: all\n"))).titles).toEqual(["Alpha"]);
    expect((await assemble("/notes/n/", note("  tags: [css, grid]\n  match: any\n"))).titles).toEqual(["Alpha", "Bravo", "Charlie"]);
  });

  it("keeps the pages in the categories, an old key with a warning", async () => {
    expect((await assemble("/articles/a/", site("related:\n  categories: design\n"))).titles).toEqual(["Charlie", "Bravo"]);
    expect((await assemble("/articles/a/", site("related:\n  categories: [design, guides]\n  match: all\n"))).titles).toEqual(["Charlie"]);
    const old = await assemble("/articles/a/", site("related:\n  categories: ds\n"));
    expect(old.titles).toEqual(["Charlie", "Bravo"]);
    expect(old.notes).toContain(`warning: articles/a.md:7: category "ds" is now "design" (renamed in site.categories): write "design"`);
  });

  it("is off with related: false: no pages, no listing", async () => {
    const p = await assemble("/articles/a/", site("related: false\n"));
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual([]);
    expect(p.listing).toBe("");
    expect(p.placed).not.toContain("views/list");
  });

  it("has no listing when no page matches", async () => {
    const p = await assemble("/articles/a/", site("related:\n  tags: [css]\n  collections: notes\n  match: all\n  categories: guides\n"));
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual([]);
    expect(p.listing).toBe("");
  });

  it("never lists a draft or a scheduled page, in pd dev either", async () => {
    const extra = { "articles/e.md": md("Echo", "date: 2026-11-10\ndraft: true\ntags: [grid]\n"), "articles/f.md": md("Foxtrot", "date: 2999-01-01\ntags: [grid]\n") };
    expect((await assemble("/articles/a/", site("related:\n  limit: 9\n", extra))).titles).toEqual(["Charlie", "Bravo", "Delta"]);
    expect((await assemble("/articles/a/", site("related:\n  limit: 9\n", extra), { build: true })).titles).toEqual(["Charlie", "Bravo", "Delta"]);
  });

  it("a hand-picked draft or scheduled page: a warning in pd dev, a problem in pd build", async () => {
    const extra = { "articles/e.md": md("Echo", "draft: true\n"), "articles/f.md": md("Foxtrot", "date: 2999-01-01\n") };
    const pick = site("related:\n  pages: [articles/e.md, articles/f.md]\n", extra);
    const dev = await assemble("/articles/a/", pick);
    expect(dev.problems).toEqual([]);
    expect(dev.titles).toEqual(["Charlie", "Bravo", "Delta"]);
    expect(dev.notes).toEqual(expect.arrayContaining([
      `warning: articles/a.md:7: pages lists "articles/e.md", which is a draft, so pd build leaves it out; it is not listed`,
      `warning: articles/a.md:7: pages lists "articles/f.md", which is scheduled for 2999-01-01, so pd build leaves it out; it is not listed`,
    ]));
    const build = await assemble("/articles/a/", pick, { build: true });
    expect(build.problems).toEqual([
      `articles/a.md:7: pages lists "articles/e.md", which is a draft, so pd build leaves it out: publish it first, or take it out of the list`,
      `articles/a.md:7: pages lists "articles/f.md", which is scheduled for 2999-01-01, so pd build leaves it out: publish it first, or take it out of the list`,
    ]);
  });

  it("gives a layout that writes its own markup the entries, checked against the card it names", async () => {
    const skin = { ...SKIN, ...articleLayout({ collections: "same" }, { properties: { entries: { "x-pd-card": "components/grid-card" } } }) };
    const p = await assemble("/articles/a/", site("", { "articles/b.md": md("Bravo", "date: 2026-11-02\nimage: /assets/images/b.jpg\n") }), { skin });
    expect(p.problems).toEqual([
      `articles/a.md: articles/c.md has no image, which the card of page.related (components/grid-card) requires: give it one (image: /assets/images/<name>.jpg, a raster image in the assets)`,
      `articles/a.md: articles/d.md has no image, which the card of page.related (components/grid-card) requires: give it one (image: /assets/images/<name>.jpg, a raster image in the assets)`,
    ]);
  });

  it("checks each page against its view's card", async () => {
    const p = await assemble("/articles/a/", site("related:\n  view: grid\n"));
    expect(p.problems).toEqual([
      `articles/a.md: articles/c.md has no image, which the card of view "grid" (components/grid-card) requires: give it one (image: /assets/images/<name>.jpg, a raster image in the assets)`,
      `articles/a.md: articles/b.md has no image, which the card of view "grid" (components/grid-card) requires: give it one (image: /assets/images/<name>.jpg, a raster image in the assets)`,
      `articles/a.md: articles/d.md has no image, which the card of view "grid" (components/grid-card) requires: give it one (image: /assets/images/<name>.jpg, a raster image in the assets)`,
    ]);
  });
});

describe("a query's pages with the fields their card declares beyond the entry", () => {
  // The home page's "Supported by": a query over the supporters folder, whose pages take the supporter layout.
  const skin = { ...SKIN,
    "layouts/supporter/supporter.hbs": `<main><h1>{{title}}</h1></main>`,
    "layouts/supporter/supporter.schema.json": json({ properties: { title: { type: "string" }, logo: { type: "string" }, link: { type: "string" } } }),
    "layouts/home/home.hbs": `<main><h1>{{title}}</h1>R[{{#each page.supported.entries}}{{title}} {{link}};{{/each}}]L[{{{page.supported.listing}}}]</main>`,
    "layouts/home/home.schema.json": json({ properties: { title: { type: "string" }, page: { type: "object", properties: { supported: {
      "x-pd-query": { collections: ["supporters"], sort: "title", view: "logos" }, properties: { entries: { "x-pd-card": "components/link-card" } } } } } } }),
    "components/link-card/link-card.hbs": `{{link}}`,
    "components/link-card/link-card.schema.json": json({ required: ["link"], properties: { title: { type: "string" }, link: { type: "string" } } }),
    "components/logo-card/logo-card.hbs": `<img src="{{logo}}" alt="{{title}}">`,
    "components/logo-card/logo-card.schema.json": json({ required: ["logo"], properties: { title: { type: "string" }, logo: { type: "string" } } }),
    "views/logos/logos.hbs": `<ul class="view-logos">{{#each entries}}<li>{{> components-logo-card }}</li>{{/each}}</ul>`,
    "views/logos/logos.schema.json": json({ properties: { entries: { type: "array", "x-pd-card": "components/logo-card" } } }),
  };
  const supporters = (extra: Record<string, string> = {}) => site("", {
    "supporters/index.md": md("Supporters", "childLayout: supporter\n"),
    "supporters/acme.md": md("Acme", "logo: /assets/images/acme.svg\nlink: https://acme.example/\n"),
    "supporters/globex.md": md("Globex", "logo: /assets/images/globex.svg\nlink: https://globex.example/\n"),
    ...extra,
  });

  it("gives the view's card and the query's own card each the fields they declare, from each page's front matter", async () => {
    const p = await assemble("/", supporters(), { skin });
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual(["Acme https://acme.example/", "Globex https://globex.example/"]);
    expect(p.listing).toBe(`<ul class="view-logos"><li><img src="/assets/images/acme.svg" alt="Acme"></li><li><img src="/assets/images/globex.svg" alt="Globex"></li></ul>`);
  });

  it("names a page in the query whose layout doesn't declare a field a card declares", async () => {
    const p = await assemble("/", supporters({ "supporters/initech.md": md("Initech", "layout: page\n") }), { skin });
    expect(p.problems).toEqual([
      `index.md: supporters/initech.md can't give "logo" to the card of view "logos" (components/logo-card): its layout "page" (layouts/page) doesn't declare it, so declare "logo" in that layout's schema, or list only pages whose layout does`,
      `index.md: supporters/initech.md can't give "link" to the card of page.supported (components/link-card): its layout "page" (layouts/page) doesn't declare it, so declare "link" in that layout's schema, or list only pages whose layout does`,
    ]);
  });
});

describe("a query's values, checked", () => {
  const fails = async (extra: string) => (await assemble("/articles/a/", site(extra))).problems;

  it("a hand-picked page that is no page, listed twice, or more than the limit", async () => {
    expect(await fails("related:\n  pages: [articles/dd.md]\n")).toEqual([
      `articles/a.md:7: pages lists "articles/dd.md", which is no page: did you mean "articles/d.md"? (a page's path in the pages folder, such as "articles/a.md")`,
    ]);
    expect(await fails("related:\n  pages: [articles/d.md, articles/d.md]\n")).toEqual([`articles/a.md:7: pages lists "articles/d.md" twice`]);
    expect(await fails("related:\n  pages: [articles/b.md, articles/c.md]\n  limit: 1\n")).toEqual([
      `articles/a.md:7: pages lists 2 pages, more than the limit of 1 (articles/a.md:8): raise the limit, or pick fewer`,
    ]);
  });

  it("an unknown collection, an undeclared category, a tag no page has", async () => {
    expect(await fails("related:\n  collections: artcles\n")).toEqual([`articles/a.md:7: collections names "artcles", which is no folder of the pages: did you mean "articles"?`]);
    expect(await fails("related:\n  collections: blog\n")).toEqual([`articles/a.md:7: collections names "blog", which is no folder of the pages: the folders are "articles", "notes", or "same"`]);
    expect(await fails("related:\n  categories: desgin\n")).toEqual([`articles/a.md:7: categories: "desgin" is not a category: did you mean "design"?`]);
    expect(await fails("related:\n  tags: csss\n")).toEqual([`articles/a.md:7: no page has the tag "csss": did you mean "css"?`]);
  });

  it("an unknown sort, match or order, and order with relevance", async () => {
    expect(await fails("related:\n  sort: relavance\n")).toEqual([`articles/a.md:7: sort "relavance" is not "relevance", "date" or "title": did you mean "relevance"?`]);
    expect(await fails("related:\n  match: every\n")).toEqual([`articles/a.md:7: match "every" is not "any" or "all"`]);
    expect(await fails("related:\n  sort: date\n  order: up\n")).toEqual([`articles/a.md:8: order "up" is not "asc" or "desc"`]);
    expect(await fails("related:\n  order: asc\n")).toEqual([
      `articles/a.md:7: order doesn't go with sort: relevance, which always puts the most relevant first: leave order out, or sort by date or title`,
    ]);
  });

  it("a limit that isn't a whole number from 1", async () => {
    for (const bad of ["0", "three", "1.5", "-2"]) {
      expect(await fails(`related:\n  limit: ${bad}\n`)).toEqual([`articles/a.md:7: limit "${bad}" is not a number of pages: a whole number from 1, such as 3`]);
    }
  });

  it("a view that isn't one", async () => {
    expect(await fails("related:\n  view: lsit\n")).toEqual([`articles/a.md:7: view "lsit" is not a view: did you mean "list"? (the views are "grid", "list")`]);
  });

  it("a related value that is neither true, false nor options; an option there isn't; a value of the wrong type", async () => {
    for (const bad of ["[articles/b.md]", "maybe"]) {
      expect(await fails(`related: ${bad}\n`)).toEqual([
        `articles/a.md:6: related must be true, false (no related on this page), or its options indented under it, such as\nrelated:\n  limit: 5`,
      ]);
    }
    expect(await fails("related: true\n")).toEqual([]);
    expect(await fails("related:\n  limt: 2\n")).toEqual([
      `articles/a.md:7: "limt" is not an option of related: did you mean "limit"? (pages, collections, categories, tags, match, sort, order, limit, view)`,
    ]);
    // A wrong type says what is allowed.
    expect(await fails("related:\n  limit: [3]\n")).toEqual([`articles/a.md:7: limit ["3"] is not a number of pages: a whole number from 1, such as 3`]);
    expect(await fails("related:\n  sort: [date, title]\n")).toEqual([`articles/a.md:7: sort ["date","title"] is not "relevance", "date" or "title"`]);
    expect(await fails("related:\n  view: [list]\n")).toEqual([`articles/a.md:7: view must be one view's name, such as "compact"`]);
  });

  it("takes options indented under a query only: a block under another key fails, an unknown one with a did you mean", async () => {
    expect(await fails("title2:\n  x: y\n")).toEqual([`articles/a.md:6: "title2" is not declared by layout "article" (the childLayout of articles/index.md): did you mean "title"?`]);
    expect(await fails("relatd:\n  limit: 2\n")).toEqual([`articles/a.md:6: "relatd" is not declared by layout "article" (the childLayout of articles/index.md): did you mean "related"?`]);
    expect(await fails("image:\n  x: y\n")).toEqual([`articles/a.md:6: "image" has keys indented under it, which only a query of the layout takes: write its value on the line`]);
  });

  it("the layout's own declaration: an unknown option, an unknown value, a name Pattern Dump fills", async () => {
    const unknown = await assemble("/articles/a/", site(), { skin: { ...SKIN, ...articleLayout({ ...RELATED, limt: 3, sort: "newest" }) } });
    expect(unknown.problems).toEqual([
      `layouts/article (x-pd-query of page.related): "limt" is not an option of a query: did you mean "limit"? (pages, collections, categories, tags, where, match, sort, order, limit, view)`,
      `layouts/article (x-pd-query of page.related): sort "newest" is not "relevance", "date" or "title"`,
    ]);
    const taken = await assemble("/articles/a/", site(), { skin: { ...SKIN,
      "layouts/article/article.schema.json": json({ properties: { title: { type: "string" }, page: { type: "object", properties: { children: { "x-pd-query": { limit: 2 } } } } } }) } });
    expect(taken.problems).toEqual([`layouts/article: page.children is filled by Pattern Dump, so it can't be a query: give the query another name`]);
    const clash = await assemble("/articles/a/", site(), { skin: { ...SKIN,
      "layouts/article/article.schema.json": json({ properties: { title: { type: "string" }, related: { type: "string" }, page: { type: "object", properties: { related: { "x-pd-query": {} } } } } }) } });
    expect(clash.problems).toEqual([`layouts/article: page.related: a page sets the query under "related", which is already a key of the page: give the query another name`]);
  });

  it("leaves a layout's sample data for a query out of the page, whatever it sets", async () => {
    const p = await assemble("/articles/a/", site(), { skin: { ...SKIN,
      "layouts/article/article.json": json({ title: "T", page: { related: { entries: [{ route: "/x/", title: "SAMPLE-X", rating: 4 }], listing: "<ul></ul>", heading: "SAMPLE-MORE" } } }) } });
    expect(p.problems).toEqual([]);
    expect(p.html).not.toMatch(/SAMPLE-/);
  });
});

describe("a query's where: the pages with the values the layout names", () => {
  /** The home page lists the upcoming episode; an episode's layout declares next, season and host. */
  const skin = (where: unknown, extra: Record<string, string> = {}) => ({
    ...SKIN,
    "layouts/home/home.schema.json": json({ properties: { title: { type: "string" }, page: { type: "object", properties: {
      latest: { "x-pd-query": { collections: "episodes", sort: "date", where } } } } } }),
    "layouts/episode/episode.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
    "layouts/episode/episode.schema.json": json({ properties: { title: { type: "string" }, next: { type: "boolean" },
      season: { type: "integer" }, host: { type: "string" } } }),
    ...extra,
  });
  const episodes = (extra: Record<string, string> = {}): Record<string, string> => ({
    "index.md": md("Home", "layout: home\n"),
    "episodes/index.md": md("Episodes", "childLayout: episode\n"),
    "episodes/e1.md": md("One", "date: 2026-10-01\nnext: false\nseason: 1\nhost: Julie\n"),
    "episodes/e2.md": md("Two", "date: 2026-10-15\nnext: false\nseason: 2\nhost: Stefan\n"),
    "episodes/e3.md": md("Three", "date: 2026-11-01\nnext: true\nseason: 2\nhost: Julie\n"),
    "episodes/e4.md": md("Four", "date: 2026-11-10\nseason: 2\n"),
    ...extra,
  });
  const home = (where: unknown, pages = episodes(), extra?: Record<string, string>) => assemble("/", pages, { skin: skin(where, extra) });

  it("keeps the pages whose value is the one named: true, false, a number, text; every key at once", async () => {
    const next = await home({ next: true });
    expect(next.problems).toEqual([]);
    expect(next.titles).toEqual(["Three"]);
    // Four sets no next: it matches neither true nor false.
    expect((await home({ next: false })).titles).toEqual(["Two", "One"]);
    expect((await home({ season: 2 })).titles).toEqual(["Four", "Three", "Two"]);
    expect((await home({ host: "Julie" })).titles).toEqual(["Three", "One"]);
    expect((await home({ season: 2, host: "Julie" })).titles).toEqual(["Three"]);
  });

  it("compares the value the page's layout receives: a page whose layout doesn't declare the key matches nothing", async () => {
    // Five sets host: Julie, but its layout (page) doesn't declare host, so its layout never receives it.
    const p = await home({ host: "Julie" }, episodes({ "episodes/e5.md": md("Five", "layout: page\ndate: 2026-11-12\nhost: Julie\n") }));
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual(["Three", "One"]);
  });

  it("takes a value from the folder's childDefaults like the page's own", async () => {
    const p = await home({ host: "Julie" }, episodes({
      "episodes/index.md": md("Episodes", "childLayout: episode\nchildDefaults:\n  host: Julie\n"),
      "episodes/e2.md": md("Two", "date: 2026-10-15\nnext: false\nseason: 2\n"),
    }));
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual(["Four", "Three", "Two", "One"]);
  });

  it("lists hand-picked pages whatever their values", async () => {
    const p = await home({ next: true }, episodes({ "index.md": md("Home", "layout: home\nlatest:\n  pages: [episodes/e1.md]\n") }));
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual(["One", "Three"]);
  });

  it("checks the key and the value: declared by the pages' layouts, not the build's, of the declared type", async () => {
    const at = "layouts/home (x-pd-query of page.latest)";
    expect((await home({ nxt: true })).problems).toEqual([
      `${at}: where names "nxt", which no layout of the pages in the query's folders declares: did you mean "next"?`]);
    expect((await home({ rating: 5 })).problems).toEqual([
      `${at}: where names "rating", which no layout of the pages in the query's folders declares (they declare "host", "next", "season", "title")`]);
    expect((await home({ draft: false })).problems).toEqual([
      `${at}: where can't filter on "draft", which a page sets for Pattern Dump, not for its layout: filter on a key the pages' layouts declare`]);
    expect((await home({ tags: "css" })).problems).toEqual([
      `${at}: where can't filter on tags: use the query's tags option, such as "tags": ["css"]`]);
    expect((await home({ next: "yes" })).problems).toEqual([
      `${at}: where.next must be true or false (got "yes"), as the pages' layouts declare "next"`]);
    expect((await home({ season: 1.5 })).problems).toEqual([
      `${at}: where.season must be a whole number (got 1.5), as the pages' layouts declare "season"`]);
    for (const bad of [["next"], {}, { next: null }]) {
      expect((await home(bad)).problems).toEqual([`${at}: where must be an object of frontmatter keys, each with the one value a page must `
        + `have: text, a number, true or false, such as { "next": true }`]);
    }
  });

  it("compares a value as written when the key's declaration also takes text, or names no type", async () => {
    const loose = (next: unknown) => home({ next: true }, episodes(), { "layouts/episode/episode.schema.json": json({ properties: {
      title: { type: "string" }, next, season: { type: "integer" }, host: { type: "string" } } }) });
    for (const next of [{ type: ["string", "boolean"] }, {}]) {
      const p = await loose(next);
      expect(p.problems).toEqual([]);
      expect(p.titles).toEqual(["Three"]);
    }
  });

  it("checks no key when the queried folders have no published page: an empty collection, as in pd build", async () => {
    const drafts = episodes({ "episodes/index.md": md("Episodes", "childLayout: episode\ndraft: true\n") });
    const p = await assemble("/", drafts, { skin: skin({ next: true }), build: true });
    expect(p.problems).toEqual([]);
    expect(p.titles).toEqual([]);
    // A typo in collections is one problem, not a second one about where.
    const typo = await assemble("/", episodes(), { skin: { ...skin({ next: true }), "layouts/home/home.schema.json": json({ properties: {
      title: { type: "string" }, page: { type: "object", properties: { latest: { "x-pd-query": { collections: "episods", where: { next: true } } } } } } }) } });
    expect(typo.problems).toEqual([`layouts/home (x-pd-query of page.latest): collections names "episods", which is no folder of the pages: did you mean "episodes"?`]);
  });

  it("is the layout's alone: a page's where is a problem naming the layout", async () => {
    const p = await home({ next: true }, episodes({ "index.md": md("Home", "layout: home\nlatest:\n  where: next\n") }));
    expect(p.problems).toEqual([`index.md:5: where is set by the layout (x-pd-query of page.latest in layouts/home), not by a page: `
      + `use a layout whose query has the where you need`]);
  });
});
