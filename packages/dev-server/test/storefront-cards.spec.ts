// A listing's card (x-pd-card on a layout's page.children): every page in the listing is checked against the
// card's schema. A field the card requires that a page doesn't have fails the listing page, naming that page and
// what to add. The entry's fields are Pattern Dump's, the base every card shares; a field the card declares beyond
// them (a supporter's logo and link) each listed page fills from its own front matter, as a key its own layout
// declares. A card's sample data never reaches a page.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderInput } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { save } from "../../../test-support/save.js";

const roots: string[] = [];
afterAll(async () => { await Promise.all(roots.map(r => rm(r, { recursive: true, force: true }))); });

const md = (title: string, extra = "", body = `Body of ${title}.`): string => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;

/** The listing layout: one card per page.children entry, the card named by x-pd-card. */
const LISTING = {
  "layouts/listing/listing.hbs": `<main><h1>{{title}}</h1>{{{body}}}<ul>{{#each page.children}}<li>{{> components-card }}</li>{{/each}}</ul></main>`,
  "layouts/listing/listing.schema.json": JSON.stringify({
    properties: { title: { type: "string" }, page: { type: "object", properties: { children: { "x-pd-card": "components/card" } } } },
  }),
  "layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
  "layouts/page/page.schema.json": JSON.stringify({ properties: { title: { type: "string" } } }),
  "components/card/card.hbs": `<article><h2><a href="{{route}}">{{title}}</a></h2>{{#if date}}<time datetime="{{date}}">{{date}}</time>{{/if}}</article>`,
};
const card = (schema: unknown) => ({ "components/card/card.schema.json": JSON.stringify(schema) });
const SITE = {
  "index.md": md("Home"),
  "articles/index.md": md("Articles", "layout: listing\nsort: date\n"),
  "articles/one.md": md("One", "date: 2026-11-02\nimage: /assets/images/one.jpg\ntags: [css]\n"),
  "articles/two.md": md("Two", "date: 2026-10-01\n"),
};

async function assemble(route: string, patterns: Record<string, string>, pages: Record<string, string> = SITE) {
  const root = await mkdtemp(join(tmpdir(), "pd-cards-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(patterns)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const render = createRenderer({ patternsDir: dir, discoveryMap, handleMap });
  const inputs: RenderInput[] = [];
  const page = await assemblePage(route, await readPages(join(root, "pages")), {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    site: undefined, workbenchUrl: "https://wb.example/", shown: p => p, head: async () => "",
    image: async () => ({ ok: false, message: "no images here" }),
    render: input => { inputs.push(input); return render(input); },
  } as PageAssembly);
  return page;
}

describe("x-pd-card: each page of a listing, checked against its card", () => {
  it("renders a listing whose pages have every field the card requires", async () => {
    const p = await assemble("/articles/", { ...LISTING, ...card({ required: ["route", "title", "date"], properties: { route: { type: "string" }, title: { type: "string" }, date: { type: ["string", "null"] } } }) });
    expect(p.problems).toEqual([]);
    expect(p.html).toContain(`<li><article><h2><a href="/articles/one/">One</a></h2><time datetime="2026-11-02">2026-11-02</time></article></li>`);
  });

  it("reports each page without a field the card requires, naming the page and what to add", async () => {
    const p = await assemble("/articles/", { ...LISTING, ...card({ required: ["title", "image", "tags"], properties: { title: { type: "string" }, image: { type: ["string", "null"] }, tags: { type: "array" } } }) });
    expect(p.status).toBe(500);
    expect(p.problems).toEqual([
      `articles/index.md: articles/two.md has no image, which the listing's card (components/card) requires: give it one (image: /assets/images/<name>.jpg, a raster image in the assets)`,
      // An empty list is no tags at all.
      `articles/index.md: articles/two.md has no tags, which the listing's card (components/card) requires: give it one (tags: [a-tag])`,
    ]);
  });

  it("takes a card that declares dateText, and names the date a page without one needs", async () => {
    const shows = { ...LISTING, "components/card/card.hbs": `<article><h2>{{title}}</h2><time datetime="{{date}}">{{dateText}}</time></article>`,
      ...card({ required: ["title", "dateText"], properties: { title: { type: "string" }, date: { type: ["string", "null"] }, dateText: { type: ["string", "null"] } } }) };
    const p = await assemble("/articles/", shows);
    expect(p.problems).toEqual([]);
    expect(p.html).toContain(`<li><article><h2>One</h2><time datetime="2026-11-02">November 2, 2026</time></article></li>`);
    const undated = await assemble("/articles/", shows, { ...SITE, "articles/index.md": md("Articles", "layout: listing\n"), "articles/three.md": md("Three") });
    expect(undated.problems).toEqual([
      `articles/index.md: articles/three.md has no dateText, which the listing's card (components/card) requires: give it one (date: YYYY-MM-DD, which it is written from)`,
    ]);
  });

  it("checks a page's value against the type the card declares", async () => {
    const p = await assemble("/articles/", { ...LISTING, ...card({ properties: { title: { type: "string" }, tags: { type: "string" } } }) });
    expect(p.problems).toEqual([`articles/index.md: articles/one.md: tags must be text (got [{"key":"css","label":"css","description":null,"route":null}]) for the listing's card (components/card)`]);
  });

  it("refuses a card that declares tags as a list of strings, naming the fix (tags are objects since 0.5.0)", async () => {
    const p = await assemble("/articles/", { ...LISTING, ...card({ properties: { title: { type: "string" }, tags: { type: "array", items: { type: "string" } } } }) });
    expect(p.status).toBe(500);
    expect(p.problems).toEqual([`components/card (the listing's card, layouts/listing) declares tags as a list of strings, but a tag is an object `
      + `since 0.5.0 (key, label, description, route): declare its items as "type": "object", or leave items out`]);
  });

  it("names each listed page whose layout doesn't declare a field the card declares beyond the entry, and asks it for no value", async () => {
    const p = await assemble("/articles/", { ...LISTING, ...card({ required: ["author"], properties: { title: { type: "string" }, author: { type: "string" } } }) });
    expect(p.problems).toEqual([
      `articles/index.md: articles/one.md can't give "author" to the listing's card (components/card): its layout "page" (layouts/page) doesn't declare it, so declare "author" in that layout's schema, or list only pages whose layout does`,
      `articles/index.md: articles/two.md can't give "author" to the listing's card (components/card): its layout "page" (layouts/page) doesn't declare it, so declare "author" in that layout's schema, or list only pages whose layout does`,
    ]);
  });

  it("leaves a card's sample data out of the page: an entry's field or not, it is no problem and shows on no card", async () => {
    const schema = card({ properties: { route: { type: "string" }, title: { type: "string" } } });
    for (const sample of [{ route: "/x/", title: "SAMPLE-TITLE", tags: ["a"] }, { title: "SAMPLE-TITLE", author: "SAMPLE-AUTHOR" }]) {
      const p = await assemble("/articles/", { ...LISTING, ...schema, "components/card/card.json": JSON.stringify(sample) });
      expect(p.problems).toEqual([]);
      expect(p.html).not.toMatch(/SAMPLE-/);
    }
  });

  it("fails the listing when the card named is not a component with a schema", async () => {
    const p = await assemble("/articles/", { ...LISTING, "layouts/listing/listing.schema.json": JSON.stringify({
      properties: { title: { type: "string" }, page: { type: "object", properties: { children: { "x-pd-card": "components/nope" } } } },
    }) });
    expect(p.problems).toEqual([`layouts/listing: x-pd-card names "components/nope", which is not a component`]);
  });

  it("leaves a listing whose layout names no card unchecked, as before", async () => {
    const p = await assemble("/articles/", { ...LISTING, ...card({ required: ["image"], properties: { image: { type: "string" } } }), "layouts/listing/listing.schema.json": JSON.stringify({
      properties: { title: { type: "string" }, page: { type: "object", properties: { children: {} } } },
    }) });
    expect(p.problems).toEqual([]);
  });
});

/** Supporters: a folder whose pages take the supporter layout, which declares logo and link. */
const SUPPORTER = {
  "layouts/supporter/supporter.hbs": `<main><h1>{{title}}</h1><a href="{{link}}"><img src="{{logo}}" alt=""></a></main>`,
  "layouts/supporter/supporter.schema.json": JSON.stringify({ required: ["title"], properties: {
    title: { type: "string" }, logo: { type: "string" }, link: { type: "string" }, since: { type: "integer" },
  } }),
  "components/card/card.hbs": `<a class="supporter" href="{{link}}"><img src="{{logo}}" alt="{{title}}" width="160" height="80"></a>`,
};
const SUPPORTERS = {
  "index.md": md("Home"),
  "supporters/index.md": md("Supporters", "layout: listing\nchildLayout: supporter\n"),
  "supporters/acme.md": md("Acme", "logo: /assets/images/acme.svg\nlink: https://acme.example/\nsince: 2024\n"),
  "supporters/globex.md": md("Globex", "logo: /assets/images/globex.svg\nlink: https://globex.example/\n"),
};
const LOGO_CARD = card({ required: ["title", "logo", "link"], properties: { title: { type: "string" }, logo: { type: "string" }, link: { type: "string" } } });

describe("x-pd-card: fields beyond the entry, from each listed page's own front matter", () => {
  it("lists pages whose layout declares the card's extra fields, and their values reach the card", async () => {
    const p = await assemble("/supporters/", { ...LISTING, ...SUPPORTER, ...LOGO_CARD }, SUPPORTERS);
    expect(p.problems).toEqual([]);
    expect(p.html).toContain(`<li><a class="supporter" href="https://acme.example/"><img src="/assets/images/acme.svg" alt="Acme" width="160" height="80"></a></li>`);
    expect(p.html).toContain(`<li><a class="supporter" href="https://globex.example/"><img src="/assets/images/globex.svg" alt="Globex" width="160" height="80"></a></li>`);
  });

  it("names a listed page whose layout doesn't declare an extra field, with its layout, once per field", async () => {
    const p = await assemble("/supporters/", { ...LISTING, ...SUPPORTER, ...LOGO_CARD },
      { ...SUPPORTERS, "supporters/initech.md": md("Initech", "layout: page\n") });
    expect(p.status).toBe(500);
    expect(p.problems).toEqual([
      `supporters/index.md: supporters/initech.md can't give "logo" to the listing's card (components/card): its layout "page" (layouts/page) doesn't declare it, so declare "logo" in that layout's schema, or list only pages whose layout does`,
      `supporters/index.md: supporters/initech.md can't give "link" to the listing's card (components/card): its layout "page" (layouts/page) doesn't declare it, so declare "link" in that layout's schema, or list only pages whose layout does`,
    ]);
  });

  it("names a page that leaves out an extra field the card requires", async () => {
    const p = await assemble("/supporters/", { ...LISTING, ...SUPPORTER, ...LOGO_CARD },
      { ...SUPPORTERS, "supporters/globex.md": md("Globex", "logo: /assets/images/globex.svg\n") });
    expect(p.problems).toEqual([
      `supporters/index.md: supporters/globex.md has no link, which the listing's card (components/card) requires: give it one (link: <value>, a key its layout declares)`,
    ]);
  });

  it("passes the value as the page's layout coerces it, and refuses one of another type than the card's", async () => {
    const shows = { ...LISTING, ...SUPPORTER, "components/card/card.hbs": `<b>{{title}} {{since}}</b>` };
    const p = await assemble("/supporters/", { ...shows, ...card({ properties: { title: { type: "string" }, since: { type: ["integer", "null"] } } }) }, SUPPORTERS);
    expect(p.problems).toEqual([]);
    expect(p.html).toContain(`<li><b>Acme 2024</b></li>`);
    expect(p.html).toContain(`<li><b>Globex </b></li>`);
    const wrong = await assemble("/supporters/", { ...shows, ...card({ properties: { title: { type: "string" }, since: { type: "string" } } }) }, SUPPORTERS);
    expect(wrong.problems).toEqual([`supporters/index.md: supporters/acme.md: since must be text (got 2024) for the listing's card (components/card)`]);
  });

  it("names a near miss of an entry's field once, as the card's typo, not on every page", async () => {
    const p = await assemble("/articles/", { ...LISTING, ...card({ required: ["descripton"], properties: { title: { type: "string" }, descripton: { type: "string" } } }) });
    expect(p.problems).toEqual([
      `articles/index.md: the listing's card (components/card) declares "descripton", which is no field of a listing's entry, and articles/one.md's layout "page" doesn't declare it: did you mean "description"?`,
    ]);
  });

  it("asks a page whose value its own layout refuses for no value: its own page names the value", async () => {
    const shows = { ...LISTING, ...SUPPORTER, "components/card/card.hbs": `<b>{{title}} {{since}}</b>` };
    const p = await assemble("/supporters/", { ...shows, ...card({ required: ["since"], properties: { title: { type: "string" }, since: { type: "integer" } } }) },
      { ...SUPPORTERS, "supporters/globex.md": md("Globex", "since: soon\n") });
    expect(p.problems).toEqual([]);
    expect(p.html).toContain(`<li><b>Acme 2024</b></li>`);
    expect(p.html).toContain(`<li><b>Globex </b></li>`);
    const own = await assemble("/supporters/globex/", { ...shows, ...card({ properties: {} }) }, { ...SUPPORTERS, "supporters/globex.md": md("Globex", "since: soon\n") });
    expect(own.problems.join("\n")).toContain(`"since"`);
  });

  it("refuses a card field that a page sets for the build, or that Pattern Dump fills, since no layout declares it", async () => {
    const p = await assemble("/supporters/", { ...LISTING, ...SUPPORTER, ...card({ properties: { title: { type: "string" }, order: { type: "string" }, body: { type: "string" } } }) }, SUPPORTERS);
    expect(p.problems).toEqual([
      `components/card (the listing's card, layouts/listing) declares "order", which a page sets for the build, not for its layout, so no page in a listing can give it: rename it in the card's schema`,
      `components/card (the listing's card, layouts/listing) declares "body", which Pattern Dump fills for a page, not a page itself, so no page in a listing can give it: rename it in the card's schema`,
    ]);
  });
});
