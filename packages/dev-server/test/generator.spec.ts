// How Pattern Dump names itself (config `generator`, `shell.credit`): `<meta name="generator">` on every page of the
// site and on the workbench, the feeds' `<generator>`, and the workbench's credit at the foot of the Nav Rail.
// "version" (the default) names Pattern Dump with its version, "name" without, false not at all; a generator tag of
// the site's own wins. A component's preview and a redirect stub get none.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { PD_ROUTES, staticPathFor, type ShellClientConfig } from "@pattern-dump/contracts";
import { buildStaticSite, startDevServer } from "@pattern-dump/dev-server";
import { generatorMeta, generatorOf, hasGeneratorMeta } from "../src/generator.js";
import { atomXml, rssXml, type Feed } from "../src/storefront/feeds.js";
import { save } from "../../../test-support/save.js";

const TAG = (content: string) => `<meta name="generator" content="${content}">`;
let tmp = "";
let n = 0;

beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-generator-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

async function project(head?: string): Promise<string> {
  const root = join(tmp, `p${n++}`);
  for (const [rel, text] of Object.entries({
    "src/patterns/layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>\n`,
    "src/patterns/layouts/page/page.schema.json": JSON.stringify({ type: "object", properties: { title: { type: "string" }, description: { type: "string" } } }),
    "src/patterns/atoms/badge/badge.hbs": `<span class="badge">New</span>\n`,
    "src/styles/atoms/badge.scss": ".badge {\n  margin: 0;\n}\n",
    "pages/index.md": "---\ntitle: Home\n---\n\nHi.\n",
    "pages/news/index.md": "---\ntitle: News\ndescription: What is new.\nsort: date\n---\n\nNews.\n",
    "pages/news/one.md": "---\ntitle: One\ndate: 2026-12-01\nredirectFrom: [/old-news/]\n---\n\nThe first.\n",
    ...(head !== undefined ? { "head.hbs": head } : {}),
  })) await save(join(root, rel), text);
  return root;
}

const config = (over: Partial<PatternDumpConfig> = {}, head = false): PatternDumpConfig => validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", styles: { strategy: "parallel", dir: "./src/styles" },
  site: { pagesDir: "./pages", outDir: "./.out/site", workbenchUrl: "https://wb.test/", url: "https://example.test/",
    feeds: { author: { name: "The bench" } }, ...(head ? { head: "./head.hbs" } : {}) },
  ...over,
} as never), "test");

async function build(over: Partial<PatternDumpConfig> = {}, head?: string) {
  const root = await project(head);
  const wb = join(root, ".out", "wb");
  await buildStaticSite(config(over, head !== undefined), root, { outDir: wb, pdVersion: "1.2.0", audit: false });
  const site = join(root, ".out", "site");
  const text = (dir: string, path: string) => readFile(join(dir, path), "utf8");
  return {
    page: (path: string) => text(site, path),
    shell: () => text(wb, "index.html"),
    credit: async () => (JSON.parse(await text(wb, staticPathFor(PD_ROUTES.config))) as ShellClientConfig).credit,
    previews: async () => {
      const dir = join(wb, "preview");
      const files = (await readdir(dir, { recursive: true })).filter(f => f.endsWith(".html"));
      return Promise.all(files.map(f => text(dir, f)));
    },
  };
}

describe("generator", () => {
  it("names Pattern Dump and its version on every page of the site, the 404 page and the workbench", async () => {
    const b = await build();
    for (const path of ["index.html", "news/index.html", "news/one/index.html", "404.html"]) expect(await b.page(path), path).toContain(TAG("Pattern Dump 1.2.0"));
    expect(await b.shell()).toContain(TAG("Pattern Dump 1.2.0"));
    // A redirect stub sends its visitor on at once; a component's preview is the component's own document.
    expect(await b.page("old-news/index.html")).not.toContain(`name="generator"`);
    const previews = await b.previews();
    expect(previews.length).toBeGreaterThan(0);
    for (const html of previews) expect(html).not.toContain(`name="generator"`);
    // The feeds name it too, with its version.
    expect(await b.page("news/feed.xml")).toContain(`<generator uri="https://pattern-dump.design/" version="1.2.0">Pattern Dump</generator>`);
  }, 120_000);

  it(`"name" leaves the version out; false writes none, in pages and feeds`, async () => {
    const named = await build({ generator: "name" });
    expect(await named.page("news/index.html")).toContain(TAG("Pattern Dump"));
    expect(await named.shell()).toContain(TAG("Pattern Dump"));
    expect(await named.page("news/feed.xml")).toContain(`<generator uri="https://pattern-dump.design/">Pattern Dump</generator>`);
    const none = await build({ generator: false });
    for (const path of ["index.html", "404.html", "news/feed.xml"]) expect(await none.page(path), path).not.toContain("generator");
    expect(await none.shell()).not.toContain(`name="generator"`);
  }, 120_000);

  it("of the site's own head wins: the page has that one only", async () => {
    const b = await build({}, `<meta name="generator" content="Our CMS">\n`);
    const html = await b.page("news/index.html");
    expect(html).toContain(TAG("Our CMS"));
    expect(html.match(/name="generator"/g)).toHaveLength(1);
  }, 120_000);

  it("is named by these, in pages, the shell and feeds", () => {
    expect(generatorMeta(generatorOf(undefined, "1.2.0"))).toBe(TAG("Pattern Dump 1.2.0"));
    expect(generatorMeta(generatorOf("name", "1.2.0"))).toBe(TAG("Pattern Dump"));
    expect(generatorMeta(generatorOf(false, "1.2.0"))).toBe("");
    for (const own of [`<meta name="generator" content="x">`, `<META content='x' NAME='Generator'>`, `<meta name=generator content=x>`]) {
      expect(hasGeneratorMeta(own), own).toBe(true);
    }
    expect(hasGeneratorMeta(`<meta name="generator-ish" content="x">`)).toBe(false);
    const feed: Feed = { source: "site.feeds", id: "https://example.test/", title: "T", subtitle: "S", home: "https://example.test/",
      updated: "2026-12-01", entries: [] };
    expect(rssXml(feed, "https://example.test/rss.xml", generatorOf("version", "1.2.0"))).toContain(`<generator>Pattern Dump 1.2.0</generator>`);
    expect(rssXml(feed, "https://example.test/rss.xml", null)).not.toContain("<generator");
    expect(atomXml(feed, "https://example.test/feed.xml", null)).not.toContain("<generator");
  });
});

describe("shell.credit", () => {
  it("is Pattern Dump and its version, linking to its website, unless turned off", async () => {
    expect(await (await build()).credit()).toEqual({ text: "Pattern Dump 1.2.0", href: "https://pattern-dump.design/" });
    expect(await (await build({ shell: { credit: false }, generator: false })).credit()).toBeNull();
  }, 120_000);

  it("names pd dev's version, and pd dev's workbench names its generator", async () => {
    const root = await project();
    const server = await startDevServer(config(), root, { port: 0, wsPort: 0, live: false, version: "1.2.0" });
    try {
      const c = await (await fetch(`http://127.0.0.1:${server.port}${PD_ROUTES.config}`)).json() as ShellClientConfig;
      expect(c.credit).toEqual({ text: "Pattern Dump 1.2.0", href: "https://pattern-dump.design/" });
      const shell = await (await fetch(`http://127.0.0.1:${server.port}/`, { headers: { accept: "text/html" } })).text();
      expect(shell).toContain(TAG("Pattern Dump 1.2.0"));
    } finally { await server.close(); }
  });
});
