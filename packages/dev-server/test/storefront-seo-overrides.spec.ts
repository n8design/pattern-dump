// seo: on a page (seo.ts): seo.title is the whole <title>, seo.description the meta description and og:description,
// and nothing else changes. The meta description falls back from seo.description to description to the site's
// (site.globals.description), and a page on the site's is named. A description over 160 characters is a warning.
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

const json = (v: unknown) => JSON.stringify(v);
const SKIN: Record<string, string> = {
  "layouts/page/page.hbs": `<main><h1>{{title}}</h1><p class="lead">{{description}}</p>{{{body}}}</main>`,
  "layouts/page/page.schema.json": json({ properties: { title: { type: "string" }, description: { type: "string" } } }),
  "partials/document/document.hbs": `<div>{{> @partial-block}}</div>`,
  "partials/document/document.schema.json": json({ properties: { site: { type: "object", properties: {
    title: { type: "string" }, description: { type: "string" } } } } }),
};
const md = (lines: string[], body = "Text.") => `---\n${lines.join("\n")}\n---\n\n${body}\n`;
const SITE = { title: "Bench", description: "The site's own line." };

async function assemble(route: string, pages: Record<string, string>, o: { site?: Record<string, unknown>; live?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), "pd-seo-overrides-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(SKIN)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const page = await assemblePage(route, await readPages(join(root, "pages")), {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    render: createRenderer({ patternsDir: dir, discoveryMap, handleMap }), shown: p => p, site: o.site ?? SITE,
    workbenchUrl: "https://wb.example/", siteUrl: "https://example.test/", head: async () => "",
    image: async () => ({ ok: false, message: "no images here" }),
    ...(o.live ? { live: { wsPort: 1, generation: "" } } : {}),
  } as PageAssembly);
  const head = page.html.slice(page.html.indexOf("<head>"), page.html.indexOf("</head>"));
  const attr = (re: RegExp) => re.exec(head)?.[1] ?? null;
  const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(head)?.[1] ?? "{}") as { "@graph"?: Array<Record<string, unknown>> };
  return {
    ...page, head,
    title: attr(/<title>([^<]*)<\/title>/),
    description: attr(/<meta name="description" content="([^"]*)">/),
    ogTitle: attr(/<meta property="og:title" content="([^"]*)">/),
    ogDescription: attr(/<meta property="og:description" content="([^"]*)">/),
    ldPage: ld["@graph"]?.find(n => n["@type"] === "WebPage"),
  };
}
const site = (about: string) => ({ "index.md": md(["title: Home", "description: The start."]), "about.md": about });

describe("seo.title", () => {
  it("is the whole <title> as written, with no site name after it; og:title and the page keep title", async () => {
    const p = await assemble("/about/", site(md(["title: About", "seo:", "  title: About the bench, and why it exists"])));
    expect(p.problems).toEqual([]);
    expect(p.title).toBe("About the bench, and why it exists");
    expect(p.ogTitle).toBe("About");
    expect(p.ldPage?.["name"]).toBe("About");
    expect(p.html).toContain("<h1>About</h1>");
  });

  it("without it, the title with the site's after it, as before", async () => {
    expect((await assemble("/about/", site(md(["title: About"])))).title).toBe("About · Bench");
  });
});

describe("the meta description", () => {
  it("seo.description is the meta description and og:description; the page and JSON-LD keep description", async () => {
    const p = await assemble("/about/", site(md(["title: About", "description: Who we are.", "seo:", "  description: For search results."])));
    expect(p.problems).toEqual([]);
    expect(p.description).toBe("For search results.");
    expect(p.ogDescription).toBe("For search results.");
    expect(p.ldPage?.["description"]).toBe("Who we are.");
    expect(p.html).toContain(`<p class="lead">Who we are.</p>`);
  });

  it("a page with only seo.description has a meta description and no lead", async () => {
    const p = await assemble("/about/", site(md(["title: About", "seo:", "  description: For search results."])));
    expect(p.description).toBe("For search results.");
    expect(p.html).toContain(`<p class="lead"></p>`);
    expect(p.ldPage?.["description"]).toBeUndefined();
  });

  it("then the page's description", async () => {
    const p = await assemble("/about/", site(md(["title: About", "description: Who we are."])));
    expect(p.description).toBe("Who we are.");
    expect(p.ogDescription).toBe("Who we are.");
    expect(p.notes).toEqual([]);
  });

  it("then the site's, with a warning naming the page in pd build and a note in pd dev", async () => {
    const text = "about.md: no description of its own, so its meta description is the site's (site.globals.description), the same "
      + "as every other such page: give it a description, or seo.description for search results only";
    const built = await assemble("/about/", site(md(["title: About"])));
    expect(built.problems).toEqual([]);
    expect(built.description).toBe("The site's own line.");
    expect(built.ogDescription).toBe("The site's own line.");
    expect(built.notes).toEqual([`warning: ${text}`]);
    expect((await assemble("/about/", site(md(["title: About"])), { live: true })).notes).toEqual([text]);
  });

  it("none at all without any of them", async () => {
    const p = await assemble("/about/", site(md(["title: About"])), { site: { title: "Bench" } });
    expect(p.description).toBeNull();
    expect(p.notes).toEqual([]);
  });
});

describe("a long description", () => {
  it("over 160 characters, the page's or its seo one, is a warning at its line, never cut", async () => {
    const long = "A".repeat(161);
    const p = await assemble("/about/", site(md(["title: About", `description: ${long}`, "seo:", `  description: ${long}B`])));
    expect(p.problems).toEqual([]);
    expect(p.notes).toEqual([
      "warning: about.md:3: description is 161 characters: search results show about 160, so the rest may be cut there",
      "warning: about.md:5: seo.description is 162 characters: search results show about 160, so the rest may be cut there",
    ]);
    expect(p.description).toBe(`${long}B`);
    expect((await assemble("/about/", site(md(["title: About", `description: ${"A".repeat(160)}`])))).notes).toEqual([]);
  });
});
