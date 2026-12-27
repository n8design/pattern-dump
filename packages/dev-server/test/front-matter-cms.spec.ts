// Front Matter CMS's configuration, generated (pd front-matter, front-matter-cms.ts): a content type per layout a
// page can use, a snippet per component with a schema, a page folder, each a pd-*.json file of Front Matter's split
// configuration. A page written as Front Matter writes it (its layout and fmContentType, the build's keys, an empty
// list), with a component inserted from its snippet, builds without a problem.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { buildStaticSite } from "../src/static-build.js";
import { pdScratchDir } from "../src/scratch.js";
import { FRONT_MATTER_DIRS, writeFrontMatterConfig } from "../src/storefront/front-matter-cms.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
let root = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-front-matter-")); });
afterAll(async () => {
  if (root) await rm(pdScratchDir(root), { recursive: true, force: true });
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

const schema = (props: Record<string, unknown>, required: string[] = [], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: "object", required, properties: props, ...extra });
const FILES: Record<string, string> = {
  "src/styles/.keep": "",
  "src/patterns/layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{#if lead}}<p>{{lead}}</p>{{/if}}{{{body}}}</main>\n`,
  "src/patterns/layouts/page/page.schema.json": schema({
    title: { type: "string", description: "The page's heading" },
    lead: { type: "string" },
    perView: { type: "integer" },
    tone: { enum: ["calm", "loud"] },
    wide: { type: "boolean" },
    keywords: { type: "array", items: { type: "string" } },
    hero: { type: "object", properties: { src: { type: "string" } } },
  }, ["title"]),
  // The layout of the pages the build writes per tag: no page is written with it.
  "src/patterns/layouts/tag/tag.hbs": `<main><h1>{{title}}</h1></main>\n`,
  "src/patterns/layouts/tag/tag.schema.json": schema({ title: { type: "string" } }, ["title"]),
  "src/patterns/molecules/pill/pill.hbs": `<span class="pill">{{label}}</span>`,
  "src/patterns/molecules/pill/pill.schema.json": schema({ label: { type: "string" }, size: { type: "number" } }, ["label"]),
  "src/patterns/atoms/note/note.hbs": `<aside class="note note-{{tone}}">{{{text}}}</aside>`,
  "src/patterns/atoms/note/note.schema.json": schema({
    tone: { enum: ["tip", "warning"], description: "How it reads" },
    text: { type: "string", contentMediaType: "text/markdown" },
  }, ["tone"], { "x-pd-content": "text", description: "A short aside" }),
  "src/patterns/atoms/secret/secret.hbs": `<span class="secret">{{word}}</span>`,
  "src/patterns/atoms/secret/secret.schema.json": schema({ word: { type: "string" } }, ["word"]),
  "src/patterns/atoms/secret/secret.md": "---\ntitle: Secret\nvisibility: private\n---\n",
  "src/patterns/atoms/plain/plain.hbs": `<hr class="plain">`,
  "src/patterns/organisms/slider/slider.hbs": `<div class="slider">{{#each slides}}{{> molecules-pill label=this.label }}{{/each}}</div>`,
  "src/patterns/organisms/slider/slider.schema.json": schema({
    slides: { type: "array", items: { "x-pd-component": "molecules/pill" } },
  }, ["slides"]),
  "pages/index.md": "---\ntitle: Home\nlayout: page\n---\n\nHello.\n",
  // The project's own split file, which pd front-matter leaves alone, and one of its own from a layout since removed.
  [`${FRONT_MATTER_DIRS.contentTypes}/mine.json`]: `{ "name": "mine" }\n`,
  [`${FRONT_MATTER_DIRS.contentTypes}/pd-gone.json`]: `{ "name": "gone" }\n`,
};
const config = (): PatternDumpConfig => validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", styles: { dir: "./src/styles" },
  site: { pagesDir: "./pages", outDir: "./site", workbenchUrl: "https://wb.example/", categories: { notes: { label: "Notes" } } },
}), "test");
const json = async (rel: string) => JSON.parse(await readFile(join(root, rel), "utf8")) as Record<string, unknown>;

describe("pd front-matter", () => {
  let report: Awaited<ReturnType<typeof writeFrontMatterConfig>>;
  beforeAll(async () => {
    root = join(tmp, "p");
    for (const [rel, body] of Object.entries(FILES)) await save(join(root, rel), body);
    report = await writeFrontMatterConfig(config(), root);
  }, 120_000);

  it("writes a content type per layout a page can use, a snippet per public component with a schema, and the page folder", () => {
    expect([...report.written].sort()).toEqual([
      `${FRONT_MATTER_DIRS.snippets}/pd-atoms-note.json`,
      `${FRONT_MATTER_DIRS.snippets}/pd-molecules-pill.json`,
      `${FRONT_MATTER_DIRS.pageFolders}/pd-pages.json`,
      `${FRONT_MATTER_DIRS.contentTypes}/pd-page.json`,
    ].sort());
  });

  it("removes its own files of what is gone, and leaves the project's own alone", () => {
    expect(report.removed).toEqual([`${FRONT_MATTER_DIRS.contentTypes}/pd-gone.json`]);
    expect(existsSync(join(root, FRONT_MATTER_DIRS.contentTypes, "mine.json"))).toBe(true);
  });

  it("gives a content type the layout's fields, the build's date, draft, tags and categories, and the layout it uses", async () => {
    const type = await json(`${FRONT_MATTER_DIRS.contentTypes}/pd-page.json`);
    expect(type["name"]).toBe("page");
    expect(type["fields"]).toEqual([
      { title: "Title", name: "title", description: "The page's heading", required: true, type: "string", single: true },
      { title: "Lead", name: "lead", type: "string", single: true },
      { title: "Per view", name: "perView", type: "number", numberOptions: { isDecimal: false } },
      { title: "Tone", name: "tone", type: "choice", choices: ["calm", "loud"] },
      { title: "Wide", name: "wide", type: "boolean" },
      { title: "Keywords", name: "keywords", type: "list" },
      { title: "Date", name: "date", type: "datetime", dateFormat: "yyyy-MM-dd", isPublishDate: true },
      { title: "Draft", name: "draft", type: "boolean" },
      { title: "Tags", name: "tags", type: "tags" },
      { title: "Categories", name: "categories", type: "choice", multiple: true, choices: [{ id: "notes", title: "Notes" }] },
      { title: "Layout", name: "layout", type: "string", default: "page", hidden: true },
      { title: "Content type", name: "fmContentType", type: "string", default: "page", hidden: true },
    ]);
    expect(report.skipped).toContain(`layout "page": "hero" has no form in Front Matter, set it in the file`);
  });

  it("gives a snippet the component's tag, a field for each required value, and its content", async () => {
    expect(await json(`${FRONT_MATTER_DIRS.snippets}/pd-molecules-pill.json`)).toMatchObject({
      body: [`<pd-molecules-pill label="[[label]]"></pd-molecules-pill>`],
      fields: [{ name: "label", title: "Label", type: "string" }],
    });
    expect(await json(`${FRONT_MATTER_DIRS.snippets}/pd-atoms-note.json`)).toMatchObject({
      description: "A short aside",
      body: [`<pd-atoms-note tone="[[tone]]">`, "[[&text]]", "</pd-atoms-note>"],
      fields: [
        { name: "tone", title: "Tone", description: "How it reads", type: "choice", choices: ["tip", "warning"] },
        { name: "text", title: "Content", type: "string", default: "FM_SELECTED_TEXT" },
      ],
    });
    expect(report.skipped).toContain(`component "organisms/slider": "slides" is required and has no form in a snippet (children or an object): no snippet`);
  });

  it("lists the site's pages folder with its content types", async () => {
    expect(await json(`${FRONT_MATTER_DIRS.pageFolders}/pd-pages.json`)).toMatchObject({ title: "Pages", path: "[[workspace]]/pages", contentTypes: ["page"] });
  });

  it("builds a page written as Front Matter writes it, with a component inserted from its snippet", async () => {
    await save(join(root, "pages", "made.md"), [
      "---", `title: "Made in Front Matter"`, "date: 2026-12-20", "draft: false", "tags: []", "categories:", "  - notes",
      "layout: page", "fmContentType: page", "---", "", "Some text.", "",
      `<pd-atoms-note tone="tip">`, "Selected **text**.", "</pd-atoms-note>", "",
      `<pd-molecules-pill label="A pill"></pd-molecules-pill>`, "",
    ].join("\n"));
    await buildStaticSite(config(), root, { outDir: join(root, "dist"), pdVersion: "0.0.0-test", audit: false, skipChecks: ["a11y"] });
    const html = await readFile(join(root, "site", "made", "index.html"), "utf8");
    expect(html).toContain(`<aside class="note note-tip"><p>Selected <strong>text</strong>.</p>`);
    expect(html).toContain(`<span class="pill">A pill</span>`);
    expect(html).not.toContain("fmContentType");
  }, 240_000);
});
