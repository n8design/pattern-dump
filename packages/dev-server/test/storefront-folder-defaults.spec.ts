// Folder defaults: `childDefaults:` on a folder's index.md sets frontmatter for the pages under it (folder-defaults.ts).
// Nearest folder per key, a query's options one by one, lists replaced, the page's own value first; the keys that
// can't be defaulted; and every problem about a defaulted value naming the index.md and line it came from.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages, type PageModel } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-folder-defaults-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const json = (v: unknown) => JSON.stringify(v);
const LAYOUTS: Record<string, string> = {
  "patterns/layouts/page/page.hbs": "<main><h1>{{title}}</h1>{{{body}}}</main>",
  "patterns/layouts/page/page.schema.json": json({ properties: { title: { type: "string" } } }),
  "patterns/layouts/service/service.hbs": "<main><h1>{{title}}</h1><p>{{audience}}</p>{{{body}}}{{{page.related.listing}}}</main>",
  "patterns/layouts/service/service.schema.json": json({ properties: {
    title: { type: "string" }, audience: { type: "string", enum: ["business", "public"] },
    page: { properties: { related: { "x-pd-query": { sort: "title", limit: 5 } } } },
  } }),
};

let n = 0;
async function project(files: Record<string, string>): Promise<string> {
  const root = join(tmp, `p${n++}`);
  for (const [rel, text] of Object.entries({ ...LAYOUTS, ...files })) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  return root;
}
const fm = (lines: string[], body = "Text.") => `---\n${lines.join("\n")}\n---\n\n${body}\n`;

async function assembled(root: string, model: PageModel, route: string) {
  const patterns = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(patterns);
  const a: PageAssembly = {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(patterns, handleMap, discoveryMap),
    render: createRenderer({ patternsDir: patterns, discoveryMap, handleMap }), shown: p => p, site: undefined,
    workbenchUrl: "https://wb.test/", head: async () => "", image: async () => ({ ok: true }),
  };
  return assemblePage(route, model, a);
}

const SERVICES = fm([
  "title: Services",            // 2
  "childDefaults:",             // 3
  "  layout: service",          // 4
  "  audience: business",       // 5
  "  tags: [consulting]",       // 6
  "  related:",                 // 7
  "    sort: date",             // 8
  "    limit: 2",               // 9
]);

describe("folder defaults: what a page gets", () => {
  let model: PageModel;
  beforeAll(async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/services/index.md": SERVICES,
      "pages/services/web.md": fm(["title: Web"]),
      "pages/services/own.md": fm(["title: Own", "audience: public", "tags: [setup]", "related:", "  limit: 4"]),
      "pages/services/europe/index.md": fm(["title: Europe", "childDefaults:", "  related:", "    limit: 3"]),
      "pages/services/europe/berlin.md": fm(["title: Berlin"]),
    });
    model = await readPages(join(root, "pages"));
  });
  const page = (route: string) => model.files.get(route)!;

  it("a page takes its folder's defaults, merged into its frontmatter", () => {
    const f = page("/services/web/").frontmatter;
    expect(f.values).toMatchObject({ title: "Web", audience: "business", tags: ["consulting"] });
    expect(f.maps["related"]).toEqual({ sort: "date", limit: "2" });
  });

  it("its own value wins, per key and per query option; a list is replaced, never joined", () => {
    const f = page("/services/own/").frontmatter;
    expect(f.values).toMatchObject({ audience: "public", tags: ["setup"] });
    expect(f.maps["related"]).toEqual({ limit: "4", sort: "date" });
  });

  it("the nearest folder wins per key, and a query's options merge one by one", () => {
    const f = page("/services/europe/berlin/").frontmatter;
    expect(f.maps["related"]).toEqual({ limit: "3", sort: "date" });
    expect(f.values).toMatchObject({ audience: "business" });
  });

  it("childDefaults.layout is the folder's default layout, as childLayout is", () => {
    expect(model.pages.find(p => p.route === "/services/web/")).toMatchObject({ layout: "service", layoutFrom: "services/index.md" });
  });

  it("a folder's defaults are for the pages under it: its own index.md takes its parent's", () => {
    expect(page("/services/").frontmatter.values["audience"]).toBeUndefined();
    expect(page("/services/europe/").frontmatter.values).toMatchObject({ audience: "business" });
    expect(model.pages.find(p => p.route === "/services/")?.defaultsFrom).toBeUndefined();
  });

  it("/api/pages names where each defaulted key came from, a query's options one by one", () => {
    expect(model.pages.find(p => p.route === "/services/europe/berlin/")?.defaultsFrom).toEqual({
      audience: "services/index.md", related: "services/europe/index.md",
      "related.limit": "services/europe/index.md", "related.sort": "services/index.md", tags: "services/index.md",
    });
    expect(model.pages.find(p => p.route === "/services/own/")?.defaultsFrom).toEqual({ "related.sort": "services/index.md" });
  });
});

describe("folder defaults: drafts", () => {
  it("pd build names the drafts that came from a folder's childDefaults, by that index.md", async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/beta/index.md": fm(["title: Beta", "childDefaults:", "  draft: true"]),
      "pages/beta/a.md": fm(["title: A"]),
      "pages/beta/b.md": fm(["title: B"]),
      "pages/beta/c.md": fm(["title: C", "draft: false"]),
      "pages/own.md": fm(["title: Own", "draft: true"]),
    });
    const model = await readPages(join(root, "pages"), { drafts: "leave-out" });
    expect(model.drafts).toEqual(["beta/a.md", "beta/b.md", "own.md"]);
    expect(model.draftsByDefaults).toEqual([{ path: "beta/a.md", from: "beta/index.md" }, { path: "beta/b.md", from: "beta/index.md" }]);
  });
});

describe("folder defaults: checks", () => {
  it("a defaulted value with a problem names the page, the index.md and the line it came from", async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/services/index.md": fm(["title: Services", "childDefaults:", "  layout: service", "  audience: everyone", "  related:", "    limit: two"]),
      "pages/services/web.md": fm(["title: Web"]),
    });
    const page = await assembled(root, await readPages(join(root, "pages")), "/services/web/");
    expect(page.problems).toContain(`services/web.md (from the childDefaults of services/index.md, line 5): "audience" must be one of "business", "public" (got "everyone")`);
    expect(page.problems.some(p => p.startsWith("services/web.md (from the childDefaults of services/index.md, line 7):") && p.includes("limit"))).toBe(true);
  });

  it("sitemap: true with index: false from different files: at the page's own key, naming where the other came from", async () => {
    const run = async (folder: string, page: string) => {
      const root = await project({
        "pages/index.md": fm(["title: Home"]),
        "pages/legal/index.md": fm(["title: Legal", "childDefaults:", `  ${folder}`]),
        "pages/legal/terms.md": fm(["title: Terms", page]),
      });
      return (await assembled(root, await readPages(join(root, "pages")), "/legal/terms/")).problems;
    };
    const advice = "which keeps the page out of search engines and the sitemap: leave sitemap out (or set it to false), or set index: true";
    expect(await run("index: false", "sitemap: true")).toEqual([
      `legal/terms.md:3: sitemap: true doesn't go with index: false (from the childDefaults of legal/index.md, line 4), ${advice}`]);
    expect(await run("sitemap: true", "index: false")).toEqual([
      `legal/terms.md:3: sitemap: true (from the childDefaults of legal/index.md, line 4) doesn't go with index: false, ${advice}`]);
  });

  it("a defaulted build key wrong on its own is the index.md's problem, once, never again on each page (#216)", async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/legal/index.md": fm(["title: Legal", "childDefaults:", "  index: maybe"]),
      "pages/legal/a.md": fm(["title: A"]),
      "pages/legal/b.md": fm(["title: B"]),
      "pages/legal/c.md": fm(["title: C"]),
    });
    const model = await readPages(join(root, "pages"));
    const index = (await assembled(root, model, "/legal/")).problems;
    expect(index).toHaveLength(1);
    expect(index[0]).toMatch(/^legal\/index\.md:4: childDefaults\.index/);
    for (const route of ["/legal/a/", "/legal/b/", "/legal/c/"]) {
      expect((await assembled(root, model, route)).problems, route).toEqual([]);
    }
  });

  it("two defaults from different folders that don't go together are the page's problem, as no index.md sees both", async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/legal/index.md": fm(["title: Legal", "childDefaults:", "  index: false"]),
      "pages/legal/sub/index.md": fm(["title: Sub", "childDefaults:", "  sitemap: true"]),
      "pages/legal/sub/x.md": fm(["title: X"]),
    });
    const model = await readPages(join(root, "pages"));
    expect((await assembled(root, model, "/legal/")).problems).toEqual([]);
    expect((await assembled(root, model, "/legal/sub/")).problems.filter(p => p.includes("sitemap"))).toEqual([]);
    const page = (await assembled(root, model, "/legal/sub/x/")).problems;
    expect(page).toHaveLength(1);
    expect(page[0]).toMatch(/^legal\/sub\/x\.md \(from the childDefaults of legal\/sub\/index\.md, line 4\): sitemap: true .*doesn't go with index: false/);
  });

  it("a default the page's layout doesn't declare is a problem on that page, naming where it came from", async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/services/index.md": fm(["title: Services", "childDefaults:", "  audience: business"]),
      "pages/services/web.md": fm(["title: Web"]),
    });
    const page = await assembled(root, await readPages(join(root, "pages")), "/services/web/");
    expect(page.problems.some(p => p.startsWith("services/web.md (from the childDefaults of services/index.md, line 4):") && p.includes(`"audience"`))).toBe(true);
  });

  it("on the index.md: a key that can't be defaulted, layout beside childLayout, and a bad build key, each at its line", async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/services/index.md": fm(["title: Services", "childLayout: service", "childDefaults:", "  title: Same", "  layout: service", "  toc: maybe"]),
    });
    const page = await assembled(root, await readPages(join(root, "pages")), "/services/");
    expect(page.problems).toEqual(expect.arrayContaining([
      `services/index.md:5: childDefaults.title: "title" can't be set for a folder's pages (it is one page's own): set it on each page`,
      `services/index.md:6: childDefaults.layout and childLayout both set the layout of this folder's pages: keep one`,
      `services/index.md:7: childDefaults.toc must be true or false`,
    ]));
  });

  it("refuses seo: in childDefaults, the whole block: a folder-wide seo text would be every page's, and never reaches a page", async () => {
    const root = await project({
      "pages/index.md": fm(["title: Home"]),
      "pages/services/index.md": fm(["title: Services", "childDefaults:", "  seo:", "    description: The same for all"]),
      "pages/services/web.md": fm(["title: Web"]),
    });
    const model = await readPages(join(root, "pages"));
    expect((await assembled(root, model, "/services/")).problems).toEqual([
      `services/index.md:4: childDefaults.seo: "seo" can't be set for a folder's pages (it is one page's own): set it on each page`]);
    expect(model.files.get("/services/web/")!.frontmatter.maps["seo"]).toBeUndefined();
  });
});
