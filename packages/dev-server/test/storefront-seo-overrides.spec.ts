// seo: on a page (seo.ts): seo.title is the whole <title>, seo.description the meta description and og:description,
// and nothing else changes. The meta description falls back from seo.description to description to the body's first
// paragraph of prose (teaser.ts, cut to 160 characters) to the site's (site.globals.description), and a page on the
// site's is named. A description over 160 characters is a warning.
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
  "layouts/tags/tags.hbs": `<main><h1>{{title}}</h1></main>`,
  "layouts/tags/tags.schema.json": json({ properties: { title: { type: "string" }, description: { type: ["string", "null"] } } }),
  "layouts/tag/tag.hbs": `<main><h1>{{title}}</h1></main>`,
  "layouts/tag/tag.schema.json": json({ properties: { title: { type: "string" }, description: { type: ["string", "null"] } } }),
  "partials/document/document.hbs": `<div>{{> @partial-block}}</div>`,
  "partials/document/document.schema.json": json({ properties: { site: { type: "object", properties: {
    title: { type: "string" }, description: { type: "string" } } } } }),
};
const md = (lines: string[], body = "Text.") => `---\n${lines.join("\n")}\n---\n\n${body}\n`;
const SITE = { title: "Bench", description: "The site's own line." };

async function assemble(route: string, pages: Record<string, string>, o: { site?: Record<string, unknown>; live?: boolean; siteIndex?: boolean; titleTemplate?: string } = {}) {
  const root = await mkdtemp(join(tmpdir(), "pd-seo-overrides-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(SKIN)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const model = await readPages(join(root, "pages"), { layouts: new Set(["page", "tag", "tags"]), tagPages: true });
  const page = await assemblePage(route, model, {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    render: createRenderer({ patternsDir: dir, discoveryMap, handleMap }), shown: p => p, site: o.site ?? SITE,
    workbenchUrl: "https://wb.example/", siteUrl: "https://example.test/", head: async () => "",
    image: async () => ({ ok: false, message: "no images here" }),
    ...(o.live ? { live: { wsPort: 1, generation: "" } } : {}), ...(o.siteIndex === false ? { siteIndex: false } : {}),
    ...(o.titleTemplate !== undefined ? { titleTemplate: o.titleTemplate } : {}),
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

describe("site.titleTemplate", () => {
  const T = { titleTemplate: "{title} | {site}" };
  it("wraps the title, and seo.title as well: only the <title>, og:title and the page keep title", async () => {
    expect((await assemble("/about/", site(md(["title: About"])), T)).title).toBe("About | Bench");
    const p = await assemble("/about/", site(md(["title: About", "seo:", "  title: About the bench"])), T);
    expect(p.problems).toEqual([]);
    expect(p.title).toBe("About the bench | Bench");
    expect(p.ogTitle).toBe("About");
    expect(p.ldPage?.["name"]).toBe("About");
  });

  it("gives a page whose title is the site's that title once, and a site without a title each page's own", async () => {
    expect((await assemble("/about/", site(md(["title: Bench"])), T)).title).toBe("Bench");
    expect((await assemble("/about/", site(md(["title: About"])), { ...T, site: { description: "No title." } })).title).toBe("About");
  });

  it("leaves out a page with seo.titleTemplate: false, which keeps its seo.title or title alone", async () => {
    const own = await assemble("/about/", site(md(["title: About", "seo:", "  title: Bench, the whole story", "  titleTemplate: false"])), T);
    expect(own.problems).toEqual([]);
    expect(own.title).toBe("Bench, the whole story");
    expect((await assemble("/about/", site(md(["title: About", "seo:", "  titleTemplate: false"])), T)).title).toBe("About");
  });

  it("fills {title} and {site} in one pass, wherever they are, and changes nothing without the setting", async () => {
    expect((await assemble("/about/", site(md(["title: Use {site}"])), { titleTemplate: "{site}: {title}" })).title).toBe("Bench: Use {site}");
    expect((await assemble("/about/", site(md(["title: About", "seo:", "  title: About the bench"])))).title).toBe("About the bench");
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

  it("then the body's first paragraph of prose, as plain text, past an import note and a status notice (acceptance 5)", async () => {
    const body = "## SCSS Imports\n\n**Main Component**\\\n@n8d/htwoo-core/components/base\n\n> **Status:** under construction\n\n"
      + "Quick links show **tiles** and [buttons](/x/) in `pure` CSS.\n\nMore.";
    const p = await assemble("/about/", site(md(["title: About"], body)));
    expect(p.problems).toEqual([]);
    expect(p.description).toBe("Quick links show tiles and buttons in pure CSS.");
    expect(p.ogDescription).toBe("Quick links show tiles and buttons in pure CSS.");
    // Not a warning: the page's own words. And only the search engines' description: the page keeps none.
    expect(p.notes).toEqual([]);
    expect(p.html).toContain(`<p class="lead"></p>`);
    expect(p.ldPage?.["description"]).toBeUndefined();
  });

  it("cut at a word to 160 characters with an ellipsis, only when it is longer", async () => {
    const long = `${"Every word here is prose. ".repeat(8)}The end.`;
    const p = await assemble("/about/", site(md(["title: About"], long)));
    expect(p.description!.length).toBeLessThanOrEqual(160);
    expect(p.description!.endsWith("…")).toBe(true);
    expect(long.startsWith(p.description!.slice(0, -1))).toBe(true);
    expect(p.notes).toEqual([]);
    expect((await assemble("/about/", site(md(["title: About"], "Short and whole.")))).description).toBe("Short and whole.");
  });

  it("then the site's, with a warning naming the page in pd build and a note in pd dev", async () => {
    const text = "about.md: no description of its own and no paragraph of prose, so its meta description is the site's "
      + "(site.globals.description), the same as every other such page: give it a description, or seo.description for search "
      + "results only";
    // Nothing a description can be made of: a heading, code, a notice.
    const bare = md(["title: About"], "## Only headings\n\n```css\na { }\n```\n\n> [!NOTE]\n> Work on this page goes on.");
    const built = await assemble("/about/", site(bare));
    expect(built.problems).toEqual([]);
    expect(built.description).toBe("The site's own line.");
    expect(built.ogDescription).toBe("The site's own line.");
    expect(built.notes).toEqual([`warning: ${text}`]);
    expect((await assemble("/about/", site(bare), { live: true })).notes).toEqual([text]);
  });

  it("no warning where it can't be acted on, or nobody sees it: a generated page, a page or site with index: false", async () => {
    const pages = site(md(["title: About", "tags: [css]"]));
    for (const route of ["/tags/", "/tags/css/"]) {
      const p = await assemble(route, pages);
      expect(p.problems).toEqual([]);
      expect(p.description).toBe("The site's own line.");
      expect(p.notes).toEqual([]);
    }
    expect((await assemble("/about/", site(md(["title: About", "index: false"])))).notes).toEqual([]);
    expect((await assemble("/about/", site(md(["title: About"])), { siteIndex: false })).notes).toEqual([]);
  });

  it("none at all without any of them", async () => {
    const p = await assemble("/about/", site(md(["title: About"], "## Only a heading")), { site: { title: "Bench" } });
    expect(p.description).toBeNull();
    expect(p.notes).toEqual([]);
  });
});

describe("a long description", () => {
  it("over 160 characters, the page's or its seo one, is a warning at its line in pd build, a note in pd dev, never cut", async () => {
    const long = "A".repeat(161);
    const p = await assemble("/about/", site(md(["title: About", `description: ${long}`, "seo:", `  description: ${long}B`])));
    expect(p.problems).toEqual([]);
    expect(p.notes).toEqual([
      "warning: about.md:3: description is 161 characters: search results show about 160, so the rest may be cut there",
      "warning: about.md:5: seo.description is 162 characters: search results show about 160, so the rest may be cut there",
    ]);
    expect(p.description).toBe(`${long}B`);
    // In pd dev, a note.
    expect((await assemble("/about/", site(md(["title: About", `description: ${long}`])), { live: true })).notes).toEqual([
      "about.md:3: description is 161 characters: search results show about 160, so the rest may be cut there"]);
    expect((await assemble("/about/", site(md(["title: About", `description: ${"A".repeat(160)}`])))).notes).toEqual([]);
  });
});
