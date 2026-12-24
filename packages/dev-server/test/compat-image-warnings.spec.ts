// With compat (a Pattern Lab engine), a migrated site builds first: in pd build, a page image without a width and
// height, and a raster image served as it is, are warnings, as in pd dev, and the report counts them. Without compat
// each stops the build, as before. An accessibility error (an image without alt) stops it either way.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { buildStaticSite } from "../src/static-build.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-compat-images-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

let n = 0;
async function project(layout: string): Promise<string> {
  const root = join(tmp, `p${n++}`);
  const schema = JSON.stringify({ type: "object", required: ["title"], properties: { title: { type: "string" } } });
  for (const [rel, body] of Object.entries({
    "src/styles/.keep": "",
    "src/assets/images/logo.png": "png",
    "src/patterns/layouts/page/page.hbs": layout,
    "src/patterns/layouts/page/page.schema.json": schema,
    "pages/index.md": "---\ntitle: Home\n---\n\nHello.\n",
  })) await save(join(root, rel), body);
  return root;
}
const config = (compat?: PatternDumpConfig["compat"]): PatternDumpConfig => validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", styles: { dir: "./src/styles" }, assets: { dir: "./src/assets" },
  site: { pagesDir: "./pages", outDir: "./site", workbenchUrl: "https://wb.example/" }, ...(compat ? { compat } : {}),
}), "test");
const build = (root: string, cfg: PatternDumpConfig) =>
  buildStaticSite(cfg, root, { outDir: join(root, "dist"), pdVersion: "0.0.0-test", audit: false });

const LAYOUT = `<header><img src="/assets/images/logo.png" alt="Logo"></header><main><h1>{{title}}</h1>{{{body}}}</main>\n`;

describe("page image checks with compat", () => {
  it("are warnings in pd build, counted for the report's end", async () => {
    const root = await project(LAYOUT);
    const report = await build(root, config("pattern-lab-mustache"));
    const images = report.notes.filter(note => note.includes(`<img src="/assets/images/logo.png">`));
    expect(images).toEqual([
      `warning: layouts/page: <img src="/assets/images/logo.png"> has no width and height, so the page shifts when it loads: give both, or place it with {{pd-image}}`,
      `warning: layouts/page: <img src="/assets/images/logo.png"> is a raster image served as it is: place it with {{pd-image}} in a template, `
        + "or as a markdown image in a page, so it gets its WebP variants",
    ]);
    expect(report.compatImageWarnings).toBe(2);
  }, 120_000);

  it("stop the build without compat, as before", async () => {
    const root = await project(LAYOUT);
    await expect(build(root, config())).rejects.toThrow(`<img src="/assets/images/logo.png"> has no width and height`);
  }, 120_000);

  it("leave accessibility errors errors: an image without alt stops the build with compat too", async () => {
    const root = await project(`<header><img src="/assets/images/logo.png" width="40" height="40"></header><main><h1>{{title}}</h1>{{{body}}}</main>\n`);
    await expect(build(root, config("pattern-lab-mustache"))).rejects.toThrow(/image-alt|alt/);
  }, 120_000);
});
