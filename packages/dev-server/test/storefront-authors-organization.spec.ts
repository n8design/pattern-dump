// site.organization and site.authors (authors.ts, json-ld.ts): the home page's JSON-LD has the Organization, every
// article names it as its publisher by @id, an article whose page names an author has them as a Person, and a layout
// gets the author as page.author. Only what the config and the page say.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SiteAuthor, SiteOrganization } from "@pattern-dump/config";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { save } from "../../../test-support/save.js";

const roots: string[] = [];
afterAll(async () => { await Promise.all(roots.map(r => rm(r, { recursive: true, force: true }))); });

const json = (v: unknown) => JSON.stringify(v);
const SKIN: Record<string, string> = {
  "layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
  "layouts/page/page.schema.json": json({ properties: { title: { type: "string" } } }),
  "layouts/article/article.hbs": `<main><h1>{{title}}</h1><p class="by">{{#if page.author}}{{page.author.name}}|{{page.author.url}}{{/if}}</p>{{{body}}}</main>`,
  "layouts/article/article.schema.json": json({ properties: { title: { type: "string" }, page: { type: "object", properties: {
    author: { type: ["object", "null"] } } } } }),
};
const md = (lines: string[], body = "Text.") => `---\n${lines.join("\n")}\n---\n\n${body}\n`;
const AUTHORS: Record<string, SiteAuthor> = { julie: { name: "Julie Turner", url: "https://julieturner.net/" }, derek: { name: "Derek Cash-Peterson" } };
const ORG: SiteOrganization = { name: "Sympraxis", logo: "/assets/logo.png", profiles: ["https://www.linkedin.com/company/sympraxis"] };
const URL_ = "https://example.test/";

async function assemble(route: string, pages: Record<string, string>,
  o: { organization?: SiteOrganization; authors?: Record<string, SiteAuthor>; siteUrl?: string | null } = {}) {
  const root = await mkdtemp(join(tmpdir(), "pd-org-authors-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(SKIN)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const model = await readPages(join(root, "pages"), { authors: o.authors ?? AUTHORS });
  const page = await assemblePage(route, model, {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    render: createRenderer({ patternsDir: dir, discoveryMap, handleMap }), shown: p => p, site: undefined,
    workbenchUrl: "https://wb.example/", head: async () => "",
    ...(o.siteUrl === null ? {} : { siteUrl: o.siteUrl ?? URL_ }),
    ...(o.organization !== undefined ? { organization: o.organization } : {}),
    image: async (path: string) => path === "/assets/logo.png"
      ? { ok: true, image: { path, format: "png", width: 200, height: 60 } }
      : { ok: false, message: `there is no file "${path}" in the assets` },
  } as PageAssembly);
  const ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page.html)?.[1];
  const graph = ld ? (JSON.parse(ld) as { "@graph": Array<Record<string, unknown>> })["@graph"] : null;
  return { ...page, graph, node: (type: string) => graph?.find(n => n["@type"] === type) };
}
const site = (extra: Record<string, string> = {}) => ({
  "index.md": md(["title: Home"]),
  "posts/index.md": md(["title: Posts"]),
  "posts/one.md": md(["layout: article", "title: One", "date: 2026-11-01", "author: julie"]),
  "posts/two.md": md(["layout: article", "title: Two", "date: 2026-11-02", "author: derek"]),
  "posts/three.md": md(["layout: article", "title: Three", "date: 2026-11-03"]),
  ...extra,
});

describe("site.organization", () => {
  it("is an Organization on the home page: its name, the site's address unless it gives one, its logo absolute, its profiles", async () => {
    const home = await assemble("/", site(), { organization: ORG });
    expect(home.problems).toEqual([]);
    expect(home.node("Organization")).toEqual({
      "@type": "Organization", "@id": "https://example.test/#organization", name: "Sympraxis", url: URL_,
      logo: "https://example.test/assets/logo.png", sameAs: ["https://www.linkedin.com/company/sympraxis"],
    });
    const own = await assemble("/", site(), { organization: { name: "Sympraxis", url: "https://www.sympraxisconsulting.com/" } });
    expect(own.node("Organization")).toEqual({ "@type": "Organization", "@id": "https://example.test/#organization", name: "Sympraxis",
      url: "https://www.sympraxisconsulting.com/" });
  });

  it("is on the home page only, and every article names it as its publisher by @id", async () => {
    const post = await assemble("/posts/three/", site(), { organization: ORG });
    expect(post.problems).toEqual([]);
    expect(post.node("Organization")).toBeUndefined();
    // By @id, with its name and address, so the page alone says who published it.
    expect(post.node("Article")?.["publisher"]).toEqual({ "@type": "Organization", "@id": "https://example.test/#organization", name: "Sympraxis", url: URL_ });
    expect((await assemble("/posts/three/", site())).node("Article")?.["publisher"]).toBeUndefined();
  });

  it("a logo that isn't an image in the assets stops the home page, named, with the site's address or without", async () => {
    for (const siteUrl of [undefined, null]) {
      const home = await assemble("/", site(), { organization: { name: "X", logo: "/assets/missing.png" }, ...(siteUrl === null ? { siteUrl } : {}) });
      expect(home.status).toBe(500);
      expect(home.problems).toEqual([`site.organization.logo: there is no file "/assets/missing.png" in the assets`]);
    }
    // Only on the home page, where the logo is written.
    expect((await assemble("/posts/three/", site(), { organization: { name: "X", logo: "/assets/missing.png" } })).problems).toEqual([]);
  });

  it("under a path: the @id, the address and the logo are the site's, path included", async () => {
    const home = await assemble("/", site(), { organization: ORG, siteUrl: "https://example.github.io/project/" });
    expect(home.node("Organization")).toMatchObject({ "@id": "https://example.github.io/project/#organization",
      url: "https://example.github.io/project/", logo: "https://example.github.io/project/assets/logo.png" });
  });

  it("is left out without the site's address, as all JSON-LD is", async () => {
    expect((await assemble("/", site(), { organization: ORG, siteUrl: null })).graph).toBeNull();
  });
});

describe("site.authors and author:", () => {
  it("an article's author is a Person with their page; without one, the name only; a page that names none, no author", async () => {
    expect((await assemble("/posts/one/", site())).node("Article")?.["author"]).toEqual({ "@type": "Person", name: "Julie Turner", url: "https://julieturner.net/" });
    expect((await assemble("/posts/two/", site())).node("Article")?.["author"]).toEqual({ "@type": "Person", name: "Derek Cash-Peterson" });
    expect((await assemble("/posts/three/", site())).node("Article")?.["author"]).toBeUndefined();
  });

  it("the layout gets page.author: key, name and url, url null without one; null when the page names none", async () => {
    expect((await assemble("/posts/one/", site())).html).toContain(`<p class="by">Julie Turner|https://julieturner.net/</p>`);
    expect((await assemble("/posts/two/", site())).html).toContain(`<p class="by">Derek Cash-Peterson|</p>`);
    expect((await assemble("/posts/three/", site())).html).toContain(`<p class="by"></p>`);
  });

  it("an author that isn't declared, with a did you mean; a site that declares none; a list", async () => {
    const typo = await assemble("/posts/one/", site({ "posts/one.md": md(["layout: article", "title: One", "author: juli"]) }));
    expect(typo.problems).toEqual([`posts/one.md:4: author "juli" is not an author: did you mean "julie"?`]);
    const unknown = await assemble("/posts/one/", site({ "posts/one.md": md(["layout: article", "title: One", "author: zed"]) }));
    expect(unknown.problems).toEqual([`posts/one.md:4: author "zed" is not an author: the authors are "derek", "julie" (site.authors)`]);
    const none = await assemble("/posts/three/", site({ "posts/three.md": md(["layout: article", "title: Three", "author: julie"]) }), { authors: {} });
    expect(none.problems).toEqual([`posts/three.md:4: author "julie" is not an author: the site declares none (site.authors in the config, such as { julie: { name: "Julie Turner" } })`]);
    const list = await assemble("/posts/one/", site({ "posts/one.md": md(["layout: article", "title: One", "author: [julie, derek]"]) }));
    expect(list.problems).toEqual([`posts/one.md:4: author names one author, by their key in site.authors, not a list`]);
  });

  it("takes an author from a folder's childDefaults; one that isn't declared is the index.md's problem, at its line (#216)", async () => {
    const p = await assemble("/posts/three/", site({ "posts/index.md": md(["title: Posts", "childDefaults:", "  author: derek"]) }));
    expect(p.problems).toEqual([]);
    expect(p.node("Article")?.["author"]).toEqual({ "@type": "Person", name: "Derek Cash-Peterson" });
    const typoSite = site({ "posts/index.md": md(["title: Posts", "childDefaults:", "  author: drek"]) });
    expect((await assemble("/posts/", typoSite)).problems)
      .toContain(`posts/index.md:4: childDefaults.author "drek" is not an author: did you mean "derek"?`);
    // Not again on each page that takes it.
    expect((await assemble("/posts/three/", typoSite)).problems.filter(m => m.includes("drek"))).toEqual([]);
  });
});
