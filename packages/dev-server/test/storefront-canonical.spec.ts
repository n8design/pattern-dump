// A page's own `canonical`: the address search engines index it at, an absolute URL (a page first published elsewhere)
// or a route of this site. canonical and og:url name it; a page indexed elsewhere is in neither the sitemap nor
// llms.txt. A layout that declared `canonical` before Pattern Dump read it keeps it.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { llmsTxt, sitemapEntries } from "../src/storefront/site-files.js";
import { sitePagesRead } from "../src/storefront/site-pages.js";
import { save } from "../../../test-support/save.js";

const roots: string[] = [];
afterAll(async () => { await Promise.all(roots.map(r => rm(r, { recursive: true, force: true }))); });

const md = (title: string, extra = ""): string => `---\ntitle: ${title}\n${extra}---\n\nBody of ${title}.\n`;
const SKIN: Record<string, string> = {
  "layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
  "layouts/page/page.schema.json": JSON.stringify({ properties: { title: { type: "string" } } }),
};
const SITE = "https://example.com/";

async function site(pages: Record<string, string>, skin = SKIN, o: { siteUrl?: string } = { siteUrl: SITE }) {
  const { siteUrl } = o;
  const root = await mkdtemp(join(tmpdir(), "pd-canonical-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(skin)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const read = await sitePagesRead({ pagesDir: join(root, "pages"), pages: [] } as never, { project: root, live: false, today: "2026-12-22", discoveryMap });
  const model = await read.read();
  const assembly = {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    site: undefined, workbenchUrl: "https://wb.example/", shown: (p: unknown) => p, siteUrl,
    head: async () => "", image: async () => ({ ok: false, message: "no images here" }),
    render: createRenderer({ patternsDir: dir, discoveryMap, handleMap }),
  } as unknown as PageAssembly;
  return { model, assemble: (route: string) => assemblePage(route, model, assembly) };
}

const PAGES = {
  "index.md": md("Home"),
  "post.md": md("Post", "canonical: https://medium.example/@me/post-123\n"),
  "copy.md": md("Copy", "canonical: /post/\n"),
  "self.md": md("Self", "canonical: /self/\n"),
};

describe("a page's canonical", () => {
  it("names the address search engines index it at, in canonical and og:url", async () => {
    const { assemble } = await site(PAGES);
    const post = await assemble("/post/");
    expect(post.problems).toEqual([]);
    expect(post.html).toContain(`<link rel="canonical" href="https://medium.example/@me/post-123">`);
    expect(post.html).toContain(`<meta property="og:url" content="https://medium.example/@me/post-123">`);
    expect((await assemble("/copy/")).html).toContain(`<link rel="canonical" href="https://example.com/post/">`);
    expect((await assemble("/self/")).html).toContain(`<link rel="canonical" href="https://example.com/self/">`);
  });

  it("is written as an absolute URL without the site's address; a route needs the address", async () => {
    const { assemble } = await site(PAGES, SKIN, {});
    expect((await assemble("/post/")).html).toContain(`<link rel="canonical" href="https://medium.example/@me/post-123">`);
    expect((await assemble("/copy/")).html).not.toContain(`rel="canonical"`);
  });

  it("keeps a page indexed elsewhere out of the sitemap and llms.txt; one that names itself stays", async () => {
    const { model } = await site(PAGES);
    expect(sitemapEntries(model, SITE).map(e => e.url)).toEqual([SITE, `${SITE}self/`]);
    const llms = llmsTxt(model, { title: "Site", siteUrl: SITE }).text;
    expect(llms).toContain(`${SITE}self/`);
    expect(llms).not.toContain(`${SITE}post/`);
    expect(llms).not.toContain(`${SITE}copy/`);
  });

  it("is one absolute http(s) URL or a route of a page of this site", async () => {
    for (const [value, message] of [
      ["mailto:me@example.com", `canonical "mailto:me@example.com": give one address`],
      ["post/", `canonical "post/": give one address`],
      ["[/a/, /b/]", `canonical is a list: give one address`],
    ]) {
      const { assemble } = await site({ "index.md": md("Home"), "post.md": md("Post", `canonical: ${value}\n`) });
      expect((await assemble("/post/")).problems.join("\n")).toContain(`post.md:3: ${message}`);
    }
    const { assemble } = await site({ "index.md": md("Home"), "post.md": md("Post", "canonical: /gone/\n") });
    expect((await assemble("/post/")).problems).toEqual([`post.md:3: canonical "/gone/" is no page of this site: name a page's route, `
      + `or an absolute URL for a page elsewhere`]);
  });

  it("stays the layout's on a layout that declared it before Pattern Dump read it", async () => {
    const skin = { ...SKIN, "layouts/page/page.schema.json": JSON.stringify({ properties: { title: { type: "string" }, canonical: { type: "string" } } }),
      "layouts/page/page.hbs": `<main><h1>{{title}}</h1><p>{{canonical}}</p></main>` };
    const { model, assemble } = await site(PAGES, skin);
    const post = await assemble("/post/");
    expect(post.problems).toEqual([]);
    expect(post.html).toContain(`<p>https://medium.example/@me/post-123</p>`);
    expect(post.html).toContain(`<link rel="canonical" href="https://example.com/post/">`);
    expect(post.notes).toContain(`warning: post.md:3: layout "page" declares "canonical", which Pattern Dump reads since 1.2 as the address `
      + `search engines index the page at: here it stays the layout's, so rename it in the layout's schema for the build to read it`);
    expect(sitemapEntries(model, SITE).map(e => e.url)).toContain(`${SITE}post/`);
  });

  it("of a paged listing's index.md is page 1's only", async () => {
    const skin = { ...SKIN,
      "layouts/listing/listing.hbs": `<main><h1>{{title}}</h1>{{#each page.children}}[{{title}}]{{/each}}</main>`,
      "layouts/listing/listing.schema.json": JSON.stringify({ properties: { title: { type: "string" }, page: { type: "object", properties: { children: {} } } } }) };
    const { assemble } = await site({ "index.md": md("Home"), "a/index.md": md("A", "layout: listing\nperPage: 1\ncanonical: https://old.example/a/\n"),
      "a/one.md": md("One"), "a/two.md": md("Two") }, skin);
    expect((await assemble("/a/")).html).toContain(`<link rel="canonical" href="https://old.example/a/">`);
    expect((await assemble("/a/page/2/")).html).toContain(`<link rel="canonical" href="https://example.com/a/page/2/">`);
  });
});

// readPages without the layouts' schemas: every canonical is the build's.
describe("readPages", () => {
  it("has no layout that keeps a key without the skin", async () => {
    const root = await mkdtemp(join(tmpdir(), "pd-canonical-model-"));
    roots.push(root);
    await save(join(root, "pages", "index.md"), md("Home"));
    expect((await readPages(join(root, "pages"))).layoutOwns.size).toBe(0);
  });
});
