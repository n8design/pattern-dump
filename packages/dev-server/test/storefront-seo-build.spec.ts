// seo: is a site build's: the workbench never reads it, so a wrong one is no concern of a workbench build, and the site
// build stops on it, naming the file, the line and the key. A page search engines see whose meta description is the
// site's is a warning in pd build, or, with site.requireDescription, a stop.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig, type SiteConfig } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-seo-build-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const json = (v: unknown) => JSON.stringify(v);
const WRONG_SEO = ["seo:", "  descripton: A misspelt key", "  title: [a, b]"];
const md = (lines: string[], body = "Text.") => `---\n${lines.join("\n")}\n---\n\n${body}\n`;

let n = 0;
async function project(pages: Record<string, string>, files: Record<string, string> = {}): Promise<string> {
  const root = join(tmp, `p${n++}`);
  for (const [rel, text] of Object.entries({
    "src/patterns/layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>\n`,
    "src/patterns/layouts/page/page.schema.json": json({ type: "object", required: ["title"],
      properties: { title: { type: "string" }, description: { type: "string" } } }),
    "src/patterns/partials/document/document.hbs": `<div>{{> @partial-block}}</div>\n`,
    "src/patterns/partials/document/document.schema.json": json({ properties: { site: { type: "object", properties: {
      title: { type: "string" }, description: { type: "string" } } } } }),
    "src/patterns/atoms/thing/thing.hbs": `<p class="thing">A thing</p>\n`,
    // A component's .md with the same wrong seo: the workbench reads its title and description, nothing else.
    "src/patterns/atoms/thing/thing.md": md(["title: Thing", "description: A thing.", ...WRONG_SEO], "A thing to show."),
    "src/styles/.keep": "",
    ...Object.fromEntries(Object.entries(pages).map(([k, v]) => [`pages/${k}`, v])),
    ...files,
  })) await save(join(root, rel), text);
  return root;
}
const base = { sourceDir: "./src", patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./.out/workbench" };
const withSite = (site: Partial<SiteConfig> = {}) => validateConfig(defineConfig({ ...base,
  site: { pagesDir: "./pages", outDir: "./.out/site", workbenchUrl: "https://wb.test/",
    globals: { title: "Bench", description: "The site's own line." }, ...site } }), "test");
const build = (root: string, config: ReturnType<typeof withSite>) =>
  buildStaticSite(config, root, { outDir: join(root, ".out", "workbench"), pdVersion: "0.0.0-test", audit: false });

const ABOUT_SITE_DESCRIPTION = "about.md: no description of its own and no paragraph of prose, so its meta description is the site's "
  + "(site.globals.description), the same as every other such page: give it a description, or seo.description for search "
  + "results only";

describe("pd build — seo: in the workbench and in the site", () => {
  it("the workbench build reads no seo:, so a wrong one there is neither an error nor a warning", async () => {
    // No site: only the component's .md, which the workbench reads, carries the wrong seo:.
    const root = await project({});
    const report = await build(root, validateConfig(defineConfig(base), "test"));
    expect(report.components).toBeGreaterThan(0);
    expect([...report.warnings, ...report.notes].filter(s => /seo/i.test(s))).toEqual([]);
    expect(existsSync(join(root, ".out", "workbench", "index.html"))).toBe(true);
  }, 60_000);

  it("the site build stops on it, naming the file, line and key", async () => {
    const root = await project({ "index.md": md(["title: Home", "description: The start.", ...WRONG_SEO]) });
    const built = build(root, withSite());
    await expect(built).rejects.toThrow(`index.md:5: seo.descripton is not an SEO override: seo takes title, description and titleTemplate: did you mean "description"?`);
    await expect(built).rejects.toThrow("index.md:6: seo.title must be a text, not a list");
  }, 60_000);
});

describe("pd build — a page on the site's description", () => {
  // A body with no prose: no description can be made of it.
  const pages = { "index.md": md(["title: Home", "description: The start."]), "about.md": md(["title: About"], "## Only a heading") };

  it("is one warning per page, and the page is written with the site's description", async () => {
    const root = await project(pages);
    const report = await build(root, withSite());
    expect(report.notes.filter(s => s.includes("no description of its own and no paragraph of prose"))).toEqual([`warning: ${ABOUT_SITE_DESCRIPTION}`]);
    expect(existsSync(join(root, ".out", "site", "about", "index.html"))).toBe(true);
  }, 60_000);

  it("with site.requireDescription, stops the build naming the page", async () => {
    const root = await project(pages);
    await expect(build(root, withSite({ requireDescription: true })))
      .rejects.toThrow(`${ABOUT_SITE_DESCRIPTION} (site.requireDescription)`);
    expect(existsSync(join(root, ".out", "site"))).toBe(false);
  }, 60_000);

  it("site.requireDescription is a boolean", () => {
    expect(() => withSite({ requireDescription: "yes" as unknown as boolean })).toThrow(`"site.requireDescription" must be true or false`);
  });
});

describe("pd build — a page with no title of its own (#281)", () => {
  // A layout that doesn't require a title: a page without one is labelled from its address.
  const OPTIONAL_TITLE = { "src/patterns/layouts/page/page.schema.json": json({ type: "object",
    properties: { title: { type: "string" }, description: { type: "string" } } }) };
  const pages = {
    "index.md": md(["title: Home", "description: The start."]),
    "quick-links.md": md(["description: Links to the tokens."]),
    "hidden.md": md(["index: false", "description: Kept out of search engines."]),
    "404.md": md(["description: Not here."]),
  };
  const untitled = (notes: readonly string[]) => notes.filter(s => s.includes("no title of its own"));

  it("is one warning, naming the file and the label it gets from its address", async () => {
    const root = await project(pages, OPTIONAL_TITLE);
    const report = await build(root, withSite());
    expect(untitled(report.notes)).toEqual([
      `warning: quick-links.md: no title of its own, so it is labelled "Quick links" from its address: give it a title`]);
    expect(await readFile(join(root, ".out", "site", "quick-links", "index.html"), "utf8")).toContain("<title>Quick links");
  }, 60_000);

  it("says nothing when the layout doesn't declare title, which would refuse one", async () => {
    const root = await project({ ...pages, "index.md": md(["description: The start."]) }, {
      "src/patterns/layouts/page/page.schema.json": json({ type: "object",
        properties: { description: { type: "string" } } }) });
    const report = await build(root, withSite());
    expect(untitled(report.notes)).toEqual([]);
  }, 60_000);

  it("says nothing on a site kept out of search engines", async () => {
    const root = await project(pages, OPTIONAL_TITLE);
    const report = await build(root, withSite({ index: false }));
    expect(untitled(report.notes)).toEqual([]);
  }, 60_000);

  it("leaves it to the layout's own problem when the layout requires a title", async () => {
    const root = await project({ "index.md": md(["title: Home", "description: The start."]), "about.md": md(["description: About us."]) });
    const error = await build(root, withSite()).then(() => null, (e: Error) => e);
    expect(error?.message).toMatch(/about\.md.*title/);
    expect(error?.message).not.toMatch(/no title of its own/);
  }, 60_000);
});
