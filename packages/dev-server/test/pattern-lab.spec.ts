// Pattern Lab compatibility (#417) in pd audit and the preview: the audit lists each place that relies on it, by
// component, behaviour and the file to change; a component whose markup is random each render is listed as unchecked;
// the preview puts the body class on <body>. Without the setting, none of it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { runDiagnosticsAudit } from "../src/audit.js";
import { formatAudit, patternLabHeadline } from "../src/audit-format.js";
import { buildPreviewDocument } from "../src/preview-document.js";
import { pdScratchDir } from "../src/scratch.js";
import { patternLabBySource } from "../src/pattern-lab.js";
import { save } from "../../../test-support/save.js";

let root = "";
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-pattern-lab-audit-"));
  const files: Record<string, string> = {
    "src/patterns/atoms/item/item.hbs": `<a href="{{ url }}">{{ headline }}</a>\n`,
    "src/patterns/atoms/item/item.json": `{ "headline": "Item own", "url": "/item" }\n`,
    // Relies on both: its empty items inherit the list's headline, and the item's own data would otherwise show.
    "src/patterns/molecules/list/list.hbs": `<ul>{{# items }}<li>{{> atoms-item }}</li>{{/ items }}</ul>\n`,
    "src/patterns/molecules/list/list.json": `{ "url": "/root", "headline": "Root", "items": [{}] }\n`,
    // Relies on the lookup alone.
    "src/patterns/atoms/quote/quote.hbs": `<p>{{# source }}<cite>{{ source }}</cite>{{/ source }}</p>\n`,
    "src/patterns/atoms/quote/quote.json": `{ "source": "Ada" }\n`,
    // The body class, set by a variant.
    "src/patterns/organisms/dialog/dialog.hbs": `<div class="dialog">Hi</div>\n`,
    "src/patterns/organisms/dialog/dialog~open.json": `{ "bodyClass": "dlg-background" }\n`,
    // The list merge (#504): the variant sets a modifier on the first post only, and keeps both posts' titles.
    "src/patterns/molecules/posts/posts.hbs": `{{# posts }}<h3 class="{{ mod }}">{{ title }}</h3>{{/ posts }}\n`,
    "src/patterns/molecules/posts/posts.json": `{ "posts": [{ "title": "One", "mod": "" }, { "title": "Two", "mod": "" }] }\n`,
    "src/patterns/molecules/posts/posts~small.json": `{ "posts": [{ "mod": "small" }] }\n`,
    // A random id each render: whether it relies on anything can't be told.
    "src/patterns/atoms/random/random.hbs": `<p id="{{ randomId }}">{{# source }}{{ source }}{{/ source }}</p>\n`,
    "src/patterns/atoms/random/random.json": `{ "source": "x" }\n`,
    "helpers/random.cjs": `module.exports = hb => hb.registerHelper("randomId", () => "r" + Math.random().toString(36).slice(2));\n`,
  };
  for (const [rel, text] of Object.entries(files)) await save(join(root, rel), text);
});
afterAll(async () => {
  if (!root) return;
  await rm(pdScratchDir(root), { recursive: true, force: true });
  await rm(root, { recursive: true, force: true });
});

type Compat = "pattern-lab-handlebars" | "pattern-lab-mustache";
const config = (compat?: Compat) => validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", helpers: "./helpers",
  styles: { strategy: "parallel", dir: "./src/styles" },
  ...(compat ? { compat } : {}),
}), "audit");

describe("Pattern Lab compatibility (compat)", () => {
  it("takes the two engines' values only", () => {
    expect(() => validateConfig(defineConfig({
      sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", compat: "pattern-lab" as Compat,
    }), "audit")).toThrow(`"compat"`);
  });

  it("pd audit lists each place that relies on it, and what it couldn't check", async () => {
    const { patternLab, graph } = await runDiagnosticsAudit(config("pattern-lab-mustache"), root);
    expect(patternLab).toEqual({
      compat: "pattern-lab-mustache",
      places: [
        { component: "atoms/quote", behaviour: "lookup", file: "src/patterns/atoms/quote/quote.hbs" },
        { component: "molecules/list", behaviour: "lookup", file: "src/patterns/molecules/list/list.hbs" },
        { component: "molecules/list", behaviour: "includeData", file: "src/patterns/molecules/list/list.hbs" },
        { component: "molecules/posts~small", behaviour: "mergeLists", file: "src/patterns/molecules/posts/posts~small.json" },
        { component: "organisms/dialog~open", behaviour: "bodyClass", file: "src/patterns/organisms/dialog/dialog~open.json" },
      ],
      unchecked: ["atoms/random"],
      previews: 8,
    });
    const text = formatAudit(graph, "text", { patternLab: patternLab! });
    expect(text).toContain(`5 places rely on Pattern Lab compatibility (compat: "pattern-lab-mustache"), in 7 of 8 previews; 1 couldn't be checked:\n`
      + `  atoms/quote · name lookup · src/patterns/atoms/quote/quote.hbs\n`);
    expect(text).toContain(`  organisms/dialog~open · body class · src/patterns/organisms/dialog/dialog~open.json\n`
      + `  Not checked, their markup differs on each render (a random id?): atoms/random\n`);
    const json = JSON.parse(formatAudit(graph, "json", { patternLab: patternLab! })).patternLab;
    expect(text).toContain(`  molecules/posts~small · list merge · src/patterns/molecules/posts/posts~small.json\n`);
    expect([json.places.length, json.unchecked.length, json.previews]).toEqual([5, 1, 8]);
  }, 60_000);

  it("with Pattern Lab's Handlebars engine, checks no Mustache lookup", async () => {
    const { patternLab } = await runDiagnosticsAudit(config("pattern-lab-handlebars"), root);
    expect(patternLab).toEqual({
      compat: "pattern-lab-handlebars",
      places: [
        { component: "molecules/list", behaviour: "includeData", file: "src/patterns/molecules/list/list.hbs" },
        { component: "organisms/dialog~open", behaviour: "bodyClass", file: "src/patterns/organisms/dialog/dialog~open.json" },
      ],
      unchecked: ["atoms/random"],
      previews: 8,
    });
  }, 60_000);

  it("the headline says what the count is out of, so two runs compare like with like", () => {
    const p = (unchecked: string[]) => ({ compat: "pattern-lab-handlebars" as const, places: [], unchecked, previews: 40 });
    expect(patternLabHeadline(p([]))).toBe(`0 places rely on Pattern Lab compatibility (compat: "pattern-lab-handlebars"), in all 40 previews`);
    expect(patternLabHeadline(p(["a", "b"]))).toBe(
      `0 places rely on Pattern Lab compatibility (compat: "pattern-lab-handlebars"), in 38 of 40 previews; 2 couldn't be checked`);
  });

  it("is not in pd audit without the setting", async () => {
    const { patternLab, graph } = await runDiagnosticsAudit(config(), root);
    expect(patternLab).toBeUndefined();
    expect(formatAudit(graph, "md")).not.toContain("Pattern Lab");
  }, 60_000);

  it("puts the body class on the preview's <body>", () => {
    const doc = buildPreviewDocument("<div></div>", [], "full", ["light"], "light", undefined, undefined, undefined,
      "organisms/dialog~open", undefined, undefined, false, "attribute", 0, "Dialog", `dlg-background "x"`);
    expect(doc).toContain(`<body class="dlg-background &quot;x&quot;" data-theme="light" data-component-id="organisms/dialog~open">`);
    expect(buildPreviewDocument("<div></div>", [], "full", ["light"], "light")).toContain(`<body data-theme="light">`);
  });
});

// A pattern package that declares its own `compat` (patternDump.compat): its components keep it, and pd audit lists only
// what the project's own setting covers, since the project can't change the package's.
describe("Pattern Lab compatibility a package declares", () => {
  let pkgRoot = "";
  beforeAll(async () => {
    pkgRoot = await mkdtemp(join(tmpdir(), "pd-pattern-lab-package-"));
    const files: Record<string, string> = {
      "node_modules/@acme/ui/package.json": JSON.stringify({
        name: "@acme/ui", version: "1.0.0", patternDump: { patterns: "patterns", compat: "pattern-lab-mustache" },
      }),
      // Relies on both, in the package.
      "node_modules/@acme/ui/patterns/atoms/ui-item/ui-item.hbs": `<a href="{{ url }}">{{ headline }}</a>\n`,
      "node_modules/@acme/ui/patterns/atoms/ui-item/ui-item.json": `{ "headline": "Item own" }\n`,
      "node_modules/@acme/ui/patterns/molecules/ui-list/ui-list.hbs": `<ul>{{# items }}<li>{{> atoms-ui-item }}</li>{{/ items }}</ul>\n`,
      "node_modules/@acme/ui/patterns/molecules/ui-list/ui-list.json": `{ "url": "/root", "headline": "Root", "items": [{}] }\n`,
      // Relies on the lookup, in the project.
      "src/patterns/atoms/quote/quote.hbs": `<p>{{# source }}<cite>{{ source }}</cite>{{/ source }}</p>\n`,
      "src/patterns/atoms/quote/quote.json": `{ "source": "Ada" }\n`,
    };
    for (const [rel, text] of Object.entries(files)) await save(join(pkgRoot, rel), text);
  });
  afterAll(async () => {
    if (!pkgRoot) return;
    await rm(pdScratchDir(pkgRoot), { recursive: true, force: true });
    await rm(pkgRoot, { recursive: true, force: true });
  });
  const withPackage = (compat?: Compat) => validateConfig(defineConfig({
    sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", packages: ["@acme/ui"],
    styles: { strategy: "parallel", dir: "./src/styles" },
    ...(compat ? { compat } : {}),
  }), "audit");

  it("pd audit lists the project's places only", async () => {
    const { patternLab } = await runDiagnosticsAudit(withPackage("pattern-lab-mustache"), pkgRoot);
    expect(patternLab?.places.map(p => `${p.component} ${p.behaviour}`)).toEqual(["atoms/quote lookup"]);
    // Out of the project's own previews: the package's two aren't counted, nor rendered.
    expect(patternLab?.previews).toBe(1);
  });

  it("is not in pd audit when only the package declares it", async () => {
    expect((await runDiagnosticsAudit(withPackage(), pkgRoot)).patternLab).toBeUndefined();
  });

  it("gives the renderer each declaring package's behaviours by its name", () => {
    expect(patternLabBySource([
      { name: "@acme/ui", manifest: { compat: "pattern-lab-handlebars" } }, { name: "@acme/plain", manifest: {} },
    ])).toEqual({ patternLabBySource: { "@acme/ui": { lookup: false, includeData: true, bodyClass: true, links: true, mergeLists: false } } });
    expect(patternLabBySource([{ name: "@acme/plain", manifest: {} }])).toEqual({});
  });
});

