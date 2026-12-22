// Pagination: `perPage` on a folder's index.md splits its listing into pages. Page 1 is the folder's own page; page n
// is at <folder>page/<n>/, the folder's index.md again with the next entries, page.pagination to link them, its number
// in <title>, its own canonical URL and sitemap entry; /<folder>page/1/ forwards to the folder.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { sitemapEntries } from "../src/storefront/site-files.js";
import { save } from "../../../test-support/save.js";

const roots: string[] = [];
afterAll(async () => { await Promise.all(roots.map(r => rm(r, { recursive: true, force: true }))); });

const md = (title: string, extra = "", body = `Body of ${title}.`): string => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;
const json = (v: unknown) => JSON.stringify(v);

const SKIN: Record<string, string> = {
  "layouts/listing/listing.hbs": `<main><h1>{{title}}</h1>{{{page.listing}}}<p>{{#each page.children}}[{{title}}]{{/each}}</p>`
    + `{{#with page.pagination}}<nav>{{page}}/{{pages}} of {{total}}, {{perPage}} each; prev {{prev}} next {{next}} first {{first}} last {{last}}:`
    + `{{#each links}} {{number}}={{route}}{{#if current}}*{{/if}}{{/each}}</nav>{{/with}}</main>`,
  "layouts/listing/listing.schema.json": json({ properties: { title: { type: "string" },
    page: { type: "object", properties: { listing: {}, children: {}, pagination: {} } } } }),
  "layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
  "layouts/page/page.schema.json": json({ properties: { title: { type: "string" } } }),
  "components/card/card.hbs": `<a href="{{route}}">{{title}}</a>`,
  "components/card/card.schema.json": json({ required: ["route", "title"], properties: { route: { type: "string" }, title: { type: "string" } } }),
  "views/list/list.hbs": `<ul>{{#each entries}}<li>{{> components-card }}</li>{{/each}}</ul>`,
  "views/list/list.schema.json": json({ properties: { entries: { type: "array", "x-pd-card": "components/card" } } }),
};

/** Five articles, newest first one to five. */
const pagesWith = (indexExtra: string, extra: Record<string, string> = {}): Record<string, string> => ({
  "index.md": md("Home"),
  "articles/index.md": md("Articles", `layout: listing\nview: list\nsort: date\n${indexExtra}`),
  ...Object.fromEntries(["one", "two", "three", "four", "five"].map((name, i) => [`articles/${name}.md`, md(name, `date: 2026-11-${String(20 - i).padStart(2, "0")}\n`)])),
  ...extra,
});

async function site(pages: Record<string, string>, skin: Record<string, string> = SKIN) {
  const root = await mkdtemp(join(tmpdir(), "pd-pagination-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(skin)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const render = createRenderer({ patternsDir: dir, discoveryMap, handleMap });
  const model = await readPages(join(root, "pages"), { layouts: new Set(["listing", "page"]) });
  const assembly = {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    site: undefined, workbenchUrl: "https://wb.example/", shown: (p: unknown) => p, siteUrl: "https://example.com/",
    head: async () => "", image: async () => ({ ok: false, message: "no images here" }), render,
  } as unknown as PageAssembly;
  return { model, assemble: (route: string) => assemblePage(route, model, assembly) };
}

describe("a paged listing", () => {
  it("is a page of its own per perPage entries after the first, each the folder's index.md, and /page/1/ forwards to the folder", async () => {
    const { model } = await site(pagesWith("perPage: 2\n"));
    expect(model.problems).toEqual([]);
    expect([...model.paged]).toEqual([
      ["/articles/page/2/", { folder: "/articles/", page: 2, pages: 3, perPage: 2, total: 5 }],
      ["/articles/page/3/", { folder: "/articles/", page: 3, pages: 3, perPage: 2, total: 5 }],
    ]);
    expect(model.pages.filter(p => p.route.startsWith("/articles/page/"))).toEqual([
      { route: "/articles/page/2/", title: "Articles (2/3)", layout: "listing" },
      { route: "/articles/page/3/", title: "Articles (3/3)", layout: "listing" },
    ]);
    expect(model.pages.find(p => p.route === "/articles/")?.redirectFrom).toEqual(["/articles/page/1/"]);
    // In no nav and no listing: the folder's own pages only.
    expect(model.folders.get("/articles/")?.children).toHaveLength(5);
    expect(JSON.stringify(model.nav)).not.toContain("/page/");
  });

  it("shows each page's entries, through the view and as page.children, with page.pagination linking the pages", async () => {
    const { assemble } = await site(pagesWith("perPage: 2\n"));
    const first = await assemble("/articles/");
    expect(first.problems).toEqual([]);
    expect(first.html).toContain(`<ul><li><a href="/articles/one/">one</a></li><li><a href="/articles/two/">two</a></li></ul><p>[one][two]</p>`);
    expect(first.html).toContain(`<nav>1/3 of 5, 2 each; prev  next /articles/page/2/ first /articles/ last /articles/page/3/: `
      + `1=/articles/* 2=/articles/page/2/ 3=/articles/page/3/</nav>`);
    const second = await assemble("/articles/page/2/");
    expect(second.problems).toEqual([]);
    expect(second.html).toContain(`<h1>Articles</h1><ul><li><a href="/articles/three/">three</a></li><li><a href="/articles/four/">four</a></li></ul>`);
    expect(second.html).toContain(`prev /articles/ next /articles/page/3/`);
    expect(second.html).toContain(`2=/articles/page/2/*`);
    const last = await assemble("/articles/page/3/");
    expect(last.html).toContain(`<ul><li><a href="/articles/five/">five</a></li></ul><p>[five]</p>`);
    expect(last.html).toContain(`prev /articles/page/2/ next  first`);
  });

  it("names its number in <title> and og:title, and has its own canonical URL", async () => {
    const { assemble } = await site(pagesWith("perPage: 2\n"));
    const first = await assemble("/articles/");
    expect(first.html).toContain(`<title>Articles</title>`);
    expect(first.html).toContain(`<link rel="canonical" href="https://example.com/articles/">`);
    const second = await assemble("/articles/page/2/");
    expect(second.html).toContain(`<title>Articles (2/3)</title>`);
    expect(second.html).toContain(`<meta property="og:title" content="Articles (2/3)">`);
    expect(second.html).toContain(`<link rel="canonical" href="https://example.com/articles/page/2/">`);
    // No search record: the folder's own page is the one the search index has.
    expect(first.search?.route).toBe("/articles/");
    expect(second.search).toBeUndefined();
  });

  it("is in the sitemap as the pages it is, unless its folder's index.md is out", async () => {
    const { model } = await site(pagesWith("perPage: 2\n"));
    expect(sitemapEntries(model, "https://example.com/").map(e => e.url).filter(u => u.includes("/articles/")))
      .toEqual(["https://example.com/articles/", ...["five", "four", "one"].map(n => `https://example.com/articles/${n}/`),
        "https://example.com/articles/page/2/", "https://example.com/articles/page/3/", ...["three", "two"].map(n => `https://example.com/articles/${n}/`)]);
    const hidden = await site(pagesWith("perPage: 2\nsitemap: false\n"));
    expect(sitemapEntries(hidden.model, "https://example.com/").map(e => e.url).filter(u => u.includes("/page/"))).toEqual([]);
  });

  it("has one page, and page.pagination says so, when the listing fits; page.pagination is null without perPage", async () => {
    const { model, assemble } = await site(pagesWith("perPage: 5\n"));
    expect(model.paged.size).toBe(0);
    expect((await assemble("/articles/")).html).toContain(`<nav>1/1 of 5, 5 each; prev  next  first /articles/ last /articles/:`);
    const plain = await site(pagesWith(""));
    const page = await plain.assemble("/articles/");
    expect(page.html).toContain(`<p>[one][two][three][four][five]</p></main>`);
    expect(page.html).not.toContain("<nav>");
  });

  it("is no page at a number past the last", async () => {
    const { assemble } = await site(pagesWith("perPage: 2\n"));
    expect((await assemble("/articles/page/4/")).status).toBe(404);
  });
});

describe("listed: false", () => {
  it("leaves a page out of its folder's listing and its pages' count; it stays in its folder, the nav and the sitemap", async () => {
    const { model, assemble } = await site(pagesWith("perPage: 2\n", { "articles/all.md": md("All", "listed: false\n") }));
    expect(model.problems).toEqual([]);
    expect(model.folders.get("/articles/")?.children).not.toContain("/articles/all/");
    expect(model.folders.get("/articles/")?.all).toContain("/articles/all/");
    // Five listed, so three pages, as without it.
    expect(model.paged.size).toBe(2);
    expect((await assemble("/articles/page/3/")).html).toContain(`<p>[five]</p>`);
    expect(JSON.stringify(model.nav)).toContain("/articles/all/");
    expect(sitemapEntries(model, "https://example.com/").map(e => e.url)).toContain("https://example.com/articles/all/");
    const all = await assemble("/articles/all/");
    expect(all.problems).toEqual([]);
    expect(all.search?.section).toBe("Articles");
  });

  it("is true or false", async () => {
    const { assemble } = await site(pagesWith("", { "articles/all.md": md("All", "listed: no\n") }));
    expect((await assemble("/articles/all/")).problems).toEqual(["articles/all.md:3: listed must be true or false"]);
  });
});

describe("perPage", () => {
  it("is a whole number from 1 to 1000, on a folder's index.md only", async () => {
    for (const [value, message] of [
      ["0", `perPage "0" is not a number of pages: write a whole number from 1 to 1000, such as 20`],
      ["2.5", `perPage "2.5" is not a number of pages: write a whole number from 1 to 1000, such as 20`],
      ["ten", `perPage "ten" is not a number of pages: write a whole number from 1 to 1000, such as 20`],
    ]) {
      const { assemble } = await site(pagesWith(`perPage: ${value}\n`));
      expect((await assemble("/articles/")).problems).toEqual([`articles/index.md:6: ${message}`]);
    }
    const { assemble } = await site(pagesWith("", { "articles/one.md": md("one", "date: 2026-11-20\nperPage: 2\n") }));
    expect((await assemble("/articles/one/")).problems).toEqual([
      `articles/one.md:4: perPage splits a folder's listing into pages, so it belongs on the folder's index.md, not on a page`]);
  });

  it("is a problem on a layout that shows no listing, which would repeat the page at every number", async () => {
    const { assemble } = await site(pagesWith("", { "articles/index.md": md("Articles", "layout: page\nsort: date\nperPage: 2\n") }));
    expect((await assemble("/articles/")).problems).toEqual([`articles/index.md:5: perPage splits the listing layout "page" shows, but it shows `
      + `none (it declares neither page.children nor page.listing): remove perPage, or give the page a layout that shows its listing`]);
  });

  it("can't page onto a page of the pages folder, or an old route a page forwards", async () => {
    const taken = await site(pagesWith("perPage: 2\n", { "articles/page/2.md": md("Two of them") }));
    expect(taken.model.problems).toContain(`articles/page/2.md is the page at /articles/page/2/, which is page 2 of its listing (perPage on articles/index.md): `
      + `rename it, or move it out of /articles/page/`);
    const forwarded = await site(pagesWith("perPage: 2\n", { "about.md": md("About", "redirectFrom: /articles/page/1/\n") }));
    expect(forwarded.model.problems).toEqual([`about.md: redirectFrom "/articles/page/1/" is the address that forwards to page 1 of its listing `
      + `(perPage on articles/index.md): a route can't both be a page and forward to one`]);
  });

  it("stays the layout's on a layout that declared it before Pattern Dump read it: the listing isn't paged, and a note says so", async () => {
    const skin = { ...SKIN, "layouts/listing/listing.schema.json": json({ properties: { title: { type: "string" }, perPage: { type: "integer" },
      page: { type: "object", properties: { listing: {}, children: {}, pagination: {} } } } }) };
    const root = await mkdtemp(join(tmpdir(), "pd-pagination-own-"));
    roots.push(root);
    const { sitePagesRead } = await import("../src/storefront/site-pages.js");
    for (const [rel, body] of Object.entries(skin)) await save(join(root, "patterns", ...rel.split("/")), body);
    for (const [rel, body] of Object.entries(pagesWith("perPage: 2\n"))) await save(join(root, "pages", ...rel.split("/")), body);
    const { discoveryMap, handleMap } = await buildDiscoveryMap(join(root, "patterns"));
    const read = await sitePagesRead({ pagesDir: join(root, "pages"), pages: [] } as never, { project: root, live: false, today: "2026-12-22", discoveryMap });
    const model = await read.read();
    expect(model.paged.size).toBe(0);
    const page = await assemblePage("/articles/", model, {
      discoveryMap, handleMap, composition: await buildCompositionRegistry(join(root, "patterns"), handleMap, discoveryMap),
      site: undefined, workbenchUrl: "https://wb.example/", shown: (p: unknown) => p, head: async () => "",
      image: async () => ({ ok: false, message: "no images here" }), render: createRenderer({ patternsDir: join(root, "patterns"), discoveryMap, handleMap }),
    } as unknown as PageAssembly);
    expect(page.problems).toEqual([]);
    expect(page.html).toContain(`<p>[one][two][three][four][five]</p></main>`);
    expect(page.notes).toContain(`warning: articles/index.md:6: layout "listing" declares "perPage", which Pattern Dump reads since 1.2 to split a folder's `
      + `listing into pages: here it stays the layout's, so rename it in the layout's schema for the build to read it`);
  });
});

describe("pd build", () => {
  it("writes each page of a paged listing, the forward from /page/1/, and each page in the sitemap", async () => {
    const root = await mkdtemp(join(tmpdir(), "pd-pagination-build-"));
    roots.push(root);
    for (const [rel, body] of Object.entries(SKIN)) await save(join(root, "src/patterns", ...rel.split("/")), body);
    for (const [rel, body] of Object.entries(pagesWith("perPage: 2\n"))) await save(join(root, "pages", ...rel.split("/")), body);
    const config = validateConfig(defineConfig({
      outDir: "./out/workbench", styles: { strategy: "parallel", dir: "./src/styles" },
      site: { pagesDir: "./pages", outDir: "./out/site", url: "https://example.com/", workbenchUrl: "https://wb.example/" },
    }), "test");
    const report = await buildStaticSite(config, root, { outDir: join(root, "out/workbench"), pdVersion: "0.0.0-test", audit: false });
    expect(report.problems ?? []).toEqual([]);
    const site = (path: string) => readFile(join(root, "out/site", path), "utf8");
    expect(await site("articles/page/2/index.html")).toContain(`<a href="/articles/three/">three</a>`);
    expect(await site("articles/page/3/index.html")).toContain(`<a href="/articles/five/">five</a>`);
    expect(await site("articles/page/1/index.html")).toContain(`<meta http-equiv="refresh" content="0; url=/articles/">`);
    const sitemap = await site("sitemap.xml");
    expect(sitemap).toContain("<loc>https://example.com/articles/page/2/</loc>");
    expect(sitemap).toContain("<loc>https://example.com/articles/page/3/</loc>");
    expect(sitemap).not.toContain("/articles/page/1/");
  }, 120_000);
});
