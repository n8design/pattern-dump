// Collections (collections.ts, teaser.ts, pages.ts): what a listing shows of each page, the first-paragraph
// fallback for a page with no description (cached by a hash of the body, so an edit is never answered stale), a
// folder's order or newest-first sort, and where a date comes from: the page's own, else git's created.
import { afterAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readPages } from "../src/storefront/pages.js";
import { collectionsRemoved, entriesOf } from "../src/storefront/collections.js";
import { firstParagraph, STRUCTURAL, teaserOf, teaserStats } from "../src/storefront/teaser.js";
import type { DatedPage, GitDates } from "../src/storefront/git-dates.js";
import { save } from "../../../test-support/save.js";
import type { RenderInput } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { dateFormatter } from "../src/storefront/date-text.js";

const roots: string[] = [];
afterAll(async () => { await Promise.all(roots.map(r => rm(r, { recursive: true, force: true }))); });

async function pages(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pd-collections-"));
  roots.push(root);
  for (const [path, body] of Object.entries(files)) {
    const file = join(root, ...path.split("/"));
    await mkdir(dirname(file), { recursive: true });
    await save(file, body);
  }
  return root;
}
const page = (title: string, extra = "", body = `Body of ${title}.`): string => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;

/** Git dates from a table of page path → created, as createGitDates answers. */
function fakeDates(created: Record<string, string>, o: { shallow?: boolean } = {}): GitDates {
  return {
    async of(path: string, mode: "dev" | "build"): Promise<DatedPage> {
      const c = created[path] ?? null;
      const problems = o.shallow && mode === "build" ? [`${path}: the repository is a shallow clone`] : [];
      return { dates: { created: c, modified: c }, notes: c === null ? [`${path}: not committed yet, so it has no dates`] : [], problems, shallow: !!o.shallow };
    },
    statusChanged() { /* nothing to forget */ },
  };
}

describe("firstParagraph", () => {
  it("is the first paragraph's text, without markup, whitespace collapsed", () => {
    expect(firstParagraph("# Heading\n\nSome *emphasis*, a [link](/x/) and `code`,\nover   two lines.\n\nSecond.")).toBe(
      "Some emphasis, a link and code, over two lines.");
  });

  it("skips a paragraph that is only an image, or only a placed component, and keeps the text around a pd- tag", () => {
    expect(firstParagraph("![A photo](/assets/images/a.png)\n\n<pd-components-card title=\"x\"></pd-components-card>\n\nThe text.")).toBe("The text.");
    expect(firstParagraph("Before <pd-components-badge>inside</pd-components-badge> after.")).toBe("Before after.");
  });

  it("decodes entities, and is null for a body with no paragraph of text", () => {
    expect(firstParagraph("Fish &amp; chips")).toBe("Fish & chips");
    expect(firstParagraph("## Only a heading\n\n```\ncode\n```\n")).toBeNull();
    expect(firstParagraph("")).toBeNull();
  });

  it("is never shortened", () => {
    const long = "word ".repeat(400).trim();
    expect(firstParagraph(long)).toBe(long);
  });
});

// What is never taken, the one list in teaser.ts (STRUCTURAL). What only the workbench
// shows is gone before that (workbench-only.ts, #286).
describe("firstParagraph: structural blocks are never the text", () => {
  it("lists each kind once", () => {
    expect(STRUCTURAL.map(r => r.name)).toEqual([
      "a definition list",
      "an import note (a source path on a line of its own, under a label at most)", "a notice or an admonition",
    ]);
  });

  it("skips an import note: a line that is only a source path, after a hard break or alone", () => {
    expect(firstParagraph("**Main Component**\\\n@n8d/htwoo-core/components/base\n\nThe prose.")).toBe("The prose.");
    expect(firstParagraph("Import\n`./button.scss`\n\nThe prose.")).toBe("The prose.");
    // A path inside prose is taken off; the prose stays.
    expect(firstParagraph("Styles for the button (./button.scss), as shipped.")).toBe("Styles for the button, as shipped.");
  });

  it("skips a notice or an admonition, in a quote or not, but not prose that starts with the same word", () => {
    for (const notice of ["> [!WARNING]\n> Breaks in v3.", "::: tip\nA tip.\n:::", "**Status:** beta", "> **Note**\n> Read this.",
      "Note: this page moves.", "Under construction", "Work in progress, come back soon.", "Deprecated - use the card."]) {
      expect(firstParagraph(`${notice}\n\nThe prose.`), notice).toBe("The prose.");
    }
    expect(firstParagraph("Note that the button grows with its label.")).toBe("Note that the button grows with its label.");
    expect(firstParagraph("**Status** bars show progress.")).toBe("Status bars show progress.");
  });

  it("skips what lies between the workbench markers, each on a line of its own; inside a code fence a marker is text", () => {
    expect(firstParagraph("<!-- pd:workbench -->\nOpen it in the workbench.\n<!-- /pd:workbench -->\n\nThe prose.")).toBe("The prose.");
    expect(firstParagraph("<!-- pd:workbench -->\n\nOne.\n\nTwo.\n\n<!-- /pd:workbench -->\nThe prose.")).toBe("The prose.");
    // In a fence, the markers are the fence's text: the region never opens.
    expect(firstParagraph("```html\n<!-- pd:workbench -->\n```\n\nThe prose.")).toBe("The prose.");
    // Inside a line, a marker is no marker.
    expect(firstParagraph("Before <!-- pd:workbench --> after.")).toBe("Before after.");
  });

  it("skips all of a notice over several paragraphs: a quote that starts with one, a ::: block to its close (review 1)", () => {
    expect(firstParagraph("> [!NOTE]\n> First.\n>\n> Second.\n\nThe prose.")).toBe("The prose.");
    expect(firstParagraph("> **Note**\n>\n> Read this first.\n\nThe prose.")).toBe("The prose.");
    expect(firstParagraph("::: warning\n\nThe API changes in 2.0.\n\n:::\n\nThe prose.")).toBe("The prose.");
    // A quote that starts with prose is prose.
    expect(firstParagraph("> A quoted lead.\n>\n> Note: more.")).toBe("A quoted lead.");
  });

  it("reads a marker on a line of its own inside a larger HTML block (review 2)", () => {
    expect(firstParagraph("<!-- pd:workbench -->\n<div>Only here</div>\n<!-- /pd:workbench -->\n\nThe prose.")).toBe("The prose.");
    expect(firstParagraph("<div>Here</div>\n<!-- pd:workbench -->\n\nHidden.\n\n<!-- /pd:workbench -->\n\nThe prose.")).toBe("The prose.");
  });

  it("keeps prose that starts with a label word: hyphenated, or a phrase that runs on (review 3)", () => {
    for (const prose of ["Todo-list items can be checked off.", "Status-bar colours follow the theme.", "Work in progress indicators show how far a task is.", "Coming soon labels mark new parts."]) {
      expect(firstParagraph(prose), prose).toBe(prose);
    }
    expect(firstParagraph("Draft - not reviewed yet.\n\nThe prose.")).toBe("The prose.");
  });

  it("reads a paragraph written as HTML (review 4)", () => {
    expect(firstParagraph(`<p class="lead">Buttons let users <em>act</em> &amp; go.</p>\n\nMore.`)).toBe("Buttons let users act & go.");
    expect(firstParagraph("<div>Not a paragraph.</div>\n\nThe prose.")).toBe("The prose.");
  });

  it("keeps prose wrapped around a path on a line of its own (review 5)", () => {
    expect(firstParagraph("Import the base styles from\n`@n8d/htwoo-core/components/base`\nbefore the component's own.")).toBe(
      "Import the base styles from before the component's own.");
    expect(firstParagraph("Styles:\n./button.scss\n\nThe prose.")).toBe("The prose.");
  });

  it("never a heading, code, a table or a pattern fence", () => {
    expect(firstParagraph("# Title\n\n```hbs\n{{> atoms-button}}\n```\n\n    indented code\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n***\n\nThe prose.")).toBe("The prose.");
  });
});

describe("teaserOf: cached by the body's hash", () => {
  it("parses a body once, and an edited body again", () => {
    const body = `A body seen first in this test ${Math.random()}.`;
    const before = teaserStats.parses;
    expect(teaserOf(body)).toBe(body);
    expect(teaserOf(body)).toBe(body);
    expect(teaserStats.parses - before).toBe(1);
    expect(teaserOf(`${body} Edited.`)).toBe(`${body} Edited.`);
    expect(teaserStats.parses - before).toBe(2);
  });
});

describe("readPages: what a listing shows of each page", () => {
  it("reads description, date, image, tags and draft, and falls back to the first paragraph", async () => {
    const root = await pages({
      "index.md": page("Home"),
      "articles/index.md": page("Articles", "sort: date\n"),
      "articles/one.md": page("One", "description: Its own\ndate: 2026-11-02\nimage: /assets/images/one.png\ntags: [css, html]\ndraft: true\n"),
      "articles/two.md": page("Two", "", "![x](/assets/a.png)\n\nThe *first* words."),
      "articles/bad.md": page("Bad", "date: 2026-02-30\ntags: [Nope]\nimage: one.png\ndraft: maybe\n"),
    });
    const model = await readPages(root);
    expect(model.entries.get("/articles/one/")).toEqual({ description: "Its own", date: "2026-11-02", updated: null, image: "/assets/images/one.png", tags: [{ key: "css", label: "css", description: null, route: null }, { key: "html", label: "html", description: null, route: null }], categories: [], draft: true, scheduled: false });
    expect(model.entries.get("/articles/two/")).toEqual({ description: "The first words.", date: null, updated: null, image: null, tags: [], categories: [], draft: false, scheduled: false });
    // A value that fails its check is left out; the page's own check reports it.
    expect(model.entries.get("/articles/bad/")).toEqual({ description: "Body of Bad.", date: null, updated: null, image: null, tags: [], categories: [], draft: false, scheduled: false });
    expect(model.folders.get("/articles/")).toEqual({ sort: "date", children: ["/articles/bad/", "/articles/one/", "/articles/two/"], all: ["/articles/bad/", "/articles/one/", "/articles/two/"] });
  });

  it("lists a folder's direct pages and its subfolders by their index.md, in the folder's order", async () => {
    const root = await pages({
      "index.md": page("Home"),
      "docs/index.md": page("Docs", "order: [zeta, guides, ...]\n"),
      "docs/alpha.md": page("Alpha"),
      "docs/zeta.md": page("Zeta"),
      "docs/guides/index.md": page("Guides"),
      "docs/guides/deep.md": page("Deep"),
    });
    const model = await readPages(root);
    expect(model.folders.get("/docs/")).toEqual({ sort: "order", children: ["/docs/zeta/", "/docs/guides/", "/docs/alpha/"], all: ["/docs/zeta/", "/docs/guides/", "/docs/alpha/"] });
    expect(model.folders.get("/docs/guides/")?.children).toEqual(["/docs/guides/deep/"]);
    expect(model.folders.get("/")?.children).toEqual(["/docs/"]);
  });
});

describe("entriesOf", () => {
  const site = {
    "index.md": page("Home"),
    "articles/index.md": page("Articles", "sort: date\n"),
    "articles/a.md": page("A", "date: 2026-10-01\n"),
    "articles/b.md": page("B", "date: 2026-11-02\n"),
    "articles/c.md": page("C", "date: 2026-10-01\n"),
    "articles/d.md": page("D"),
  };

  it("sorts newest first, ties by route, and takes git's created day where a page has no date", async () => {
    const model = await readPages(await pages(site));
    const r = await entriesOf("/articles/", model, { dates: fakeDates({ "articles/d.md": "2026-10-15T09:00:00+02:00" }), mode: "build" });
    expect(r.problems).toEqual([]);
    expect(r.entries.map(e => [e.route, e.date])).toEqual([
      ["/articles/b/", "2026-11-02"], ["/articles/d/", "2026-10-15"], ["/articles/a/", "2026-10-01"], ["/articles/c/", "2026-10-01"]]);
    expect(r.entries[0]).toEqual({ route: "/articles/b/", title: "B", description: "Body of B.", date: "2026-11-02", dateText: "November 2, 2026", updated: null, updatedText: null, image: null, tags: [], categories: [], draft: false, scheduled: false });
  });

  it("keeps the folder's order without sort: date", async () => {
    const model = await readPages(await pages({ ...site, "articles/index.md": page("Articles") }));
    const r = await entriesOf("/articles/", model, { mode: "build" });
    expect(r.entries.map(e => e.route)).toEqual(["/articles/a/", "/articles/b/", "/articles/c/", "/articles/d/"]);
    expect(r.entries.find(e => e.route === "/articles/d/")?.date).toBeNull();
    expect(r.problems).toEqual([]);
  });

  it("a page with no date at all: a problem in pd build, a note in pd dev, where it is listed last", async () => {
    const model = await readPages(await pages(site));
    const text = "articles/index.md: sort: date, but articles/d.md has no date: give it one (date: YYYY-MM-DD), or commit it so git dates it";
    const built = await entriesOf("/articles/", model, { dates: fakeDates({}), mode: "build" });
    expect(built.problems).toEqual([text]);
    const dev = await entriesOf("/articles/", model, { dates: fakeDates({}), mode: "dev" });
    expect(dev.problems).toEqual([]);
    expect(dev.notes).toEqual(["articles/d.md: not committed yet, so it has no dates", `${text}; it is listed last`]);
    expect(dev.entries.at(-1)?.route).toBe("/articles/d/");
  });

  it("refuses, in pd build, a date that would come from a shallow clone; a page's own date needs no git", async () => {
    const model = await readPages(await pages(site));
    const r = await entriesOf("/articles/", model, { dates: fakeDates({ "articles/d.md": "2026-10-15T09:00:00Z" }, { shallow: true }), mode: "build" });
    expect(r.problems).toContain("articles/d.md: the repository is a shallow clone");
    expect(r.problems.filter(p => p.includes("shallow"))).toHaveLength(1);
  });

  it("is empty for a route that is not a folder", async () => {
    const model = await readPages(await pages(site));
    expect((await entriesOf("/articles/a/", model, { mode: "build" })).entries).toEqual([]);
  });
});

describe("assemblePage: page.children, page.date, page.tags, and datePublished", () => {
  /** A project whose one layout declares `page` with `declared`, and its pages; assembles `route`. */
  async function assemble(route: string, files: Record<string, string>, declared: string[], extra: Partial<PageAssembly> = {}) {
    const root = await pages({});
    const patterns = join(root, "patterns");
    const props = Object.fromEntries(declared.map(k => [k, {}]));
    for (const [rel, body] of Object.entries({
      "layouts/page/page.hbs": "<main><h1>{{title}}</h1>{{{body}}}<ul>{{#each page.children}}<li>{{title}}: {{description}}</li>{{/each}}</ul></main>",
      "layouts/page/page.schema.json": JSON.stringify({ properties: { title: { type: "string" }, description: { type: "string" }, page: { type: "object", properties: props } } }),
    })) await save(join(patterns, ...rel.split("/")), body);
    for (const [rel, body] of Object.entries(files)) await save(join(root, "pages", ...rel.split("/")), body);
    const { discoveryMap, handleMap } = await buildDiscoveryMap(patterns);
    const render = createRenderer({ patternsDir: patterns, discoveryMap, handleMap });
    const inputs: RenderInput[] = [];
    const page = await assemblePage(route, await readPages(join(root, "pages")), {
      discoveryMap, handleMap, composition: await buildCompositionRegistry(patterns, handleMap, discoveryMap),
      site: undefined, workbenchUrl: "https://wb.example/", shown: p => p, head: async () => "",
      image: async () => ({ ok: false, message: "no images here" }),
      render: input => { inputs.push(input); return render(input); }, ...extra,
    } as PageAssembly);
    return { page, data: (inputs.at(-1)?.data as { page?: Record<string, unknown> } | undefined)?.page };
  }
  const site = {
    "index.md": page("Home"),
    "articles/index.md": page("Articles", "sort: date\n"),
    "articles/old.md": page("Old", "date: 2026-01-05\ntags: [css]\n", "The *old* one."),
    "articles/new.md": page("New", "date: 2026-11-02\ndescription: Newest\n"),
  };

  it("a folder's index.md gets its pages, sorted, in the entry shape", async () => {
    const { page: p, data } = await assemble("/articles/", site, ["children"]);
    expect(p.problems).toEqual([]);
    expect(data).toEqual({ children: [
      { route: "/articles/new/", title: "New", description: "Newest", date: "2026-11-02", dateText: "November 2, 2026", updated: null, updatedText: null, image: null, tags: [], categories: [], draft: false, scheduled: false },
      { route: "/articles/old/", title: "Old", description: "The old one.", date: "2026-01-05", dateText: "January 5, 2026", updated: null, updatedText: null, image: null, tags: [{ key: "css", label: "css", description: null, route: null }], categories: [], draft: false, scheduled: false },
    ] });
    expect(p.html).toContain("<li>New: Newest</li><li>Old: The old one.</li>");
  });

  it("any other page gets no children", async () => {
    expect((await assemble("/articles/old/", site, ["children"])).data).toEqual({ children: [] });
  });

  it("a page gets its own date and tags, the date from git where it has none", async () => {
    expect((await assemble("/articles/old/", site, ["date", "tags"])).data).toEqual({ date: "2026-01-05", tags: [{ key: "css", label: "css", description: null, route: null }] });
    const fromGit = await assemble("/", site, ["date", "tags"], { dates: fakeDates({ "index.md": "2025-12-24T08:00:00+01:00" }) });
    expect(fromGit.data).toEqual({ date: "2025-12-24", tags: [] });
  });

  it("a page gets its dates as text for readers, in the site's language and style, null without a date", async () => {
    const files = { ...site, "articles/later.md": page("Later", "date: 2026-11-02\nupdated: 2026-11-20\n") };
    const keys = ["date", "dateText", "updated", "updatedText", "created", "createdText"];
    // Git's created is a date-time in the author's zone: its text is the author's day, not the machine's.
    const dates = fakeDates({ "articles/later.md": "2026-11-01T23:30:00-08:00" });
    expect((await assemble("/articles/later/", files, keys, { dates })).data).toEqual({
      date: "2026-11-02", dateText: "November 2, 2026", updated: "2026-11-20", updatedText: "November 20, 2026",
      created: "2026-11-01T23:30:00-08:00", createdText: "November 1, 2026",
    });
    expect((await assemble("/articles/later/", files, keys, { dates, lang: "de-AT" })).data).toMatchObject({
      dateText: "2. November 2026", updatedText: "20. November 2026", createdText: "1. November 2026",
    });
    const style = dateFormatter("en-GB", { day: "numeric", month: "short", year: "numeric" });
    expect((await assemble("/articles/later/", files, keys, { dates, lang: "en-GB", dateFormat: style })).data).toMatchObject({
      dateText: "2 Nov 2026", updatedText: "20 Nov 2026", createdText: "1 Nov 2026",
    });
    // Each text key alone is enough: page.dateText without page.date.
    expect((await assemble("/articles/later/", files, ["dateText", "createdText"], { dates })).data).toEqual({
      dateText: "November 2, 2026", createdText: "November 1, 2026",
    });
    // No date of its own, nothing from git: null, as the ISO key is.
    expect((await assemble("/", files, keys)).data).toEqual({
      date: null, dateText: null, updated: null, updatedText: null, created: null, createdText: null,
    });
  });

  it("an entry gets its dates as text, a git-dated one too, in the site's style", async () => {
    const files = { ...site, "articles/later.md": page("Later", "updated: 2026-11-20\n") };
    const dates = fakeDates({ "articles/later.md": "2026-11-14T00:30:00+13:00" });
    const { data } = await assemble("/articles/", files, ["children"], { dates, lang: "en-GB" });
    expect((data?.["children"] as Array<{ route: string; dateText: unknown; updatedText: unknown }>).map(e => [e.route, e.dateText, e.updatedText])).toEqual([
      ["/articles/later/", "14 November 2026", "20 November 2026"],
      ["/articles/new/", "2 November 2026", null],
      ["/articles/old/", "5 January 2026", null],
    ]);
  });

  it("datePublished is the page's date, else git's first commit of it", async () => {
    const ld = (html: string) => JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1]!)["@graph"][1];
    const own = await assemble("/articles/old/", site, [], { siteUrl: "https://example.com/", dates: fakeDates({ "articles/old.md": "2026-03-01T10:00:00Z" }) });
    expect(ld(own.page.html)).toMatchObject({ datePublished: "2026-01-05" });
    // Git's last commit is no page's dateModified (storefront-updated.spec.ts).
    expect(Object.hasOwn(ld(own.page.html), "dateModified")).toBe(false);
    const git = await assemble("/", site, [], { siteUrl: "https://example.com/", dates: fakeDates({ "index.md": "2026-03-01T10:00:00Z" }) });
    expect(ld(git.page.html)).toMatchObject({ datePublished: "2026-03-01T10:00:00Z" });
    const none = await assemble("/", site, [], { siteUrl: "https://example.com/" });
    expect(Object.hasOwn(ld(none.page.html), "datePublished")).toBe(false);
  });

  it("pd dev lists a draft with draft: true, and says once that pd build leaves it out", async () => {
    const files = { ...site, "articles/wip.md": page("Wip", "date: 2026-11-10\ndraft: true\n") };
    const { page: p, data } = await assemble("/articles/", files, ["children"], { live: { wsPort: 1, generation: "" } });
    expect((data?.["children"] as Array<{ route: string; draft: boolean }>).map(e => [e.route, e.draft])).toEqual([
      ["/articles/wip/", true], ["/articles/new/", false], ["/articles/old/", false]]);
    expect(p.notes).toContain("articles/wip.md is a draft: pd build leaves it out");
  });

  it("pd dev lists a scheduled page with scheduled: true, and says once until when pd build leaves it out", async () => {
    const files = { ...site, "articles/later.md": page("Later", "date: 2999-01-01\n") };
    const { page: p, data } = await assemble("/articles/", files, ["children"], { live: { wsPort: 1, generation: "" } });
    expect((data?.["children"] as Array<{ route: string; scheduled: boolean }>).map(e => [e.route, e.scheduled])).toEqual([
      ["/articles/later/", true], ["/articles/new/", false], ["/articles/old/", false]]);
    expect(p.notes.filter(n => n.includes("scheduled"))).toEqual(["articles/later.md is scheduled for 2999-01-01: pd build leaves it out until then"]);
  });

  it("a listing with a page that has no date stops pd build, and the page names why", async () => {
    const { page: p } = await assemble("/articles/", { ...site, "articles/undated.md": page("Undated") }, ["children"]);
    expect(p.status).toBe(500);
    expect(p.problems).toEqual(["articles/index.md: sort: date, but articles/undated.md has no date: give it one (date: YYYY-MM-DD), or commit it so git dates it"]);
  });
});

describe("collectionsRemoved: site.collections is gone in 1.0 (#235)", () => {
  const owner = "partials/document";
  it("refuses a skin that still lists it, naming the query to declare", () => {
    expect(collectionsRemoved({ properties: { articles: {} } }, owner, undefined)).toEqual([
      `partials/document lists site.collections, which is gone in 1.0: remove it from the schema, and declare a query on the layouts `
        + `that show the list instead (x-pd-query on a sub-key of page, such as page.latest with { "collections": ["articles"], "sort": "date", "limit": 3 })`,
    ]);
  });

  it("refuses a config that sets it, and says nothing when neither does", () => {
    expect(collectionsRemoved(undefined, owner, { collections: {} })).toEqual([
      `site.globals.collections is gone in 1.0: remove it from the config, and declare a query on the layouts that show a list of pages `
        + `(x-pd-query on a sub-key of page)`,
    ]);
    expect(collectionsRemoved(undefined, owner, { title: "S" })).toEqual([]);
  });
});

describe("assemblePage: a skin that still lists site.collections", () => {
  async function assemble(route: string, files: Record<string, string>, base: unknown, site?: Record<string, unknown>) {
    const root = await pages({});
    const patterns = join(root, "patterns");
    for (const [rel, body] of Object.entries({
      "layouts/page/page.hbs": "{{#> partials-document}}<main><h1>{{title}}</h1>{{{body}}}</main>{{/partials-document}}",
      "layouts/page/page.schema.json": JSON.stringify({ properties: { title: { type: "string" } } }),
      "partials/document/document.hbs": "<div>{{> @partial-block}}<ol>{{#each site.collections.articles}}<li>{{title}}</li>{{/each}}</ol></div>",
      "partials/document/document.schema.json": JSON.stringify(base),
    })) await save(join(patterns, ...rel.split("/")), body);
    for (const [rel, body] of Object.entries(files)) await save(join(root, "pages", ...rel.split("/")), body);
    const { discoveryMap, handleMap } = await buildDiscoveryMap(patterns);
    const render = createRenderer({ patternsDir: patterns, discoveryMap, handleMap });
    const inputs: RenderInput[] = [];
    const p = await assemblePage(route, await readPages(join(root, "pages")), {
      discoveryMap, handleMap, composition: await buildCompositionRegistry(patterns, handleMap, discoveryMap),
      site, workbenchUrl: "https://wb.example/", shown: x => x, head: async () => "",
      image: async () => ({ ok: false, message: "no images here" }),
      render: input => { inputs.push(input); return render(input); },
    } as PageAssembly);
    return { page: p, site: (inputs.at(-1)?.data as { site?: Record<string, unknown> } | undefined)?.site };
  }
  const files = {
    "index.md": page("Home"),
    "articles/index.md": page("Articles", "sort: date\n"),
    "articles/a.md": page("A", "date: 2026-01-01\n"),
    "articles/b.md": page("B", "date: 2026-02-01\n"),
  };
  const base = { properties: { site: { properties: { title: { type: "string" }, collections: { properties: { articles: {} } } } } } };

  it("fails every page with the problem that names the query, and a template's site.collections is empty", async () => {
    const { page: p, site } = await assemble("/", files, base, { title: "S" });
    expect(p.status).toBe(500);
    expect(p.problems).toEqual([
      `partials/document lists site.collections, which is gone in 1.0: remove it from the schema, and declare a query on the layouts `
        + `that show the list instead (x-pd-query on a sub-key of page, such as page.latest with { "collections": ["articles"], "sort": "date", "limit": 3 })`,
    ]);
    expect(Object.hasOwn(site ?? {}, "collections")).toBe(false);
  });

  it("a skin that lists none renders as before", async () => {
    const { page: p, site } = await assemble("/", files, { properties: { site: { properties: { title: { type: "string" } } } } }, { title: "S" });
    expect(p.problems).toEqual([]);
    expect(Object.hasOwn(site ?? {}, "collections")).toBe(false);
    expect(p.html).toContain("<ol></ol>");
  });
});
