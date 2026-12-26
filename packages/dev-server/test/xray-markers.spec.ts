// X-ray markers (site.xray): a site page's parts carry data-pd-xray="<component id>" on their root element, by depth:
// the components the page places and the layout's direct includes, nothing deeper unless its .md says `xray: true`.
// `xray: false` and private components are never marked; several roots or only text are skipped; a hand-written
// marker wins. Without the setting nothing is marked, and the page is the marked one with the markers taken out.
// With it, the page also gets the switch's loader, the skin's switch (site.xray in the template), and the build writes
// the overlay it loads (xray-overlay.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { buildStaticSite } from "../src/static-build.js";
import { runDiagnosticsAudit } from "../src/audit.js";
import { formatAudit } from "../src/audit-format.js";
import { pdScratchDir } from "../src/scratch.js";
import { markXrayRoot, xrayRootProblem } from "../src/storefront/xray.js";
import { XRAY_OVERLAY_JS } from "../src/storefront/xray-overlay.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-xray-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const schema = (props: Record<string, unknown>, required: string[] = []) => JSON.stringify({ type: "object", required, properties: props });
const FILES: Record<string, string> = {
  "src/styles/.keep": "",
  "src/patterns/layouts/page/page.hbs": `<div class="site">{{> organisms-header }}<main><h1>{{title}}</h1>{{{body}}}</main>`
    + `{{> molecules-pair }}{{> atoms-words }}{{> atoms-secret }}{{> atoms-quiet }}{{> atoms-hand }}`
    + `{{#> partials-frame }}{{> atoms-pager }}{{/partials-frame}}`
    + `{{#if site.xray}}<button type="button" data-pd-xray-switch hidden>X-ray</button>{{/if}}</div>\n`,
  // A frame the layout fills, as the starter's partials-document: what the layout puts in it is the layout's own.
  "src/patterns/partials/frame/frame.hbs": `<section class="frame">{{> @partial-block }}</section>`,
  "src/patterns/partials/frame/frame.md": "---\ntitle: Frame\nxray: false\n---\n",
  "src/patterns/atoms/pager/pager.hbs": `<nav class="pager" aria-label="Pages">1</nav>`,
  "src/patterns/layouts/page/page.schema.json": schema({ title: { type: "string" } }, ["title"]),
  // A direct include, with one include inside it (not marked) and one that asks to be (xray: true).
  "src/patterns/organisms/header/header.hbs": `<header class="header">\n  {{> atoms-logo }}{{> atoms-badge }}\n</header>\n`,
  "src/patterns/atoms/logo/logo.hbs": `<span class="logo">Logo</span>`,
  "src/patterns/atoms/badge/badge.hbs": `<span class="badge">New</span>`,
  "src/patterns/atoms/badge/badge.md": "---\ntitle: Badge\nxray: true\n---\n",
  "src/patterns/molecules/pair/pair.hbs": `<p class="one">One</p>\n<p class="two">Two</p>\n`,
  "src/patterns/atoms/words/words.hbs": `Just words`,
  "src/patterns/atoms/secret/secret.hbs": `<span class="secret">Secret</span>`,
  "src/patterns/atoms/secret/secret.md": "---\ntitle: Secret\nvisibility: private\n---\n",
  "src/patterns/atoms/quiet/quiet.hbs": `<span class="quiet">Quiet</span>`,
  "src/patterns/atoms/quiet/quiet.md": "---\ntitle: Quiet\nxray: false\n---\n",
  "src/patterns/atoms/hand/hand.hbs": `<aside data-pd-xray="the aside" class="hand">Hand</aside>`,
  // Placed on the page: its root is marked, its include isn't.
  "src/patterns/molecules/pill/pill.hbs": `<span class="pill">{{label}}{{> atoms-dot }}</span>`,
  "src/patterns/molecules/pill/pill.schema.json": schema({ label: { type: "string" } }, ["label"]),
  "src/patterns/atoms/dot/dot.hbs": `<i class="dot"></i>`,
  "pages/index.md": "---\ntitle: Home\n---\n\nHello.\n\n<pd-molecules-pill label=\"Pill\"></pd-molecules-pill>\n",
};

let n = 0;
const roots: string[] = [];
afterAll(async () => { for (const root of roots) await rm(pdScratchDir(root), { recursive: true, force: true }); });
const configOf = (xray: boolean): PatternDumpConfig => validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", styles: { dir: "./src/styles" },
  site: { pagesDir: "./pages", outDir: "./site", workbenchUrl: "https://wb.example/", ...(xray ? { xray: true } : {}) },
}), "test");
async function project(): Promise<string> {
  const root = join(tmp, `p${n++}`);
  roots.push(root);
  for (const [rel, body] of Object.entries(FILES)) await save(join(root, rel), body);
  return root;
}
let siteOn = "";
async function built(xray: boolean): Promise<string> {
  const root = await project();
  const cfg = configOf(xray);
  await buildStaticSite(cfg, root, { outDir: join(root, "dist"), pdVersion: "0.0.0-test", audit: false });
  if (xray) siteOn = join(root, "site");
  return readFile(join(root, "site", "index.html"), "utf8");
}

describe("X-ray markers", () => {
  let on = "";
  let off = "";
  beforeAll(async () => { [on, off] = [await built(true), await built(false)]; }, 240_000);

  it("mark the layout's direct includes and the placed components, by depth", () => {
    expect(on).toContain(`<header data-pd-xray="organisms/header" class="header">`);
    expect(on).toContain(`<span data-pd-xray="molecules/pill" class="pill">Pill<i class="dot"></i></span>`);
    expect(on).toContain(`<span class="logo">Logo</span>`);
    // Deeper, but its .md says xray: true.
    expect(on).toContain(`<span data-pd-xray="atoms/badge" class="badge">New</span>`);
    // Inside the frame's block: the layout's own include, so a direct one; the frame says xray: false.
    expect(on).toContain(`<section class="frame"><nav data-pd-xray="atoms/pager" class="pager" aria-label="Pages">1</nav></section>`);
  });

  it("never mark xray: false or a private component; skip several roots and text; keep a hand-written marker", () => {
    expect(on).toContain(`<span class="quiet">Quiet</span>`);
    expect(on).toContain(`<span class="secret">Secret</span>`);
    expect(on).toContain(`<p class="one">One</p>`);
    expect(on).toContain(`<aside data-pd-xray="the aside" class="hand">`);
    expect(on.match(/data-pd-xray=/g)).toHaveLength(5);
    // The layout's own root is not a part.
    expect(on).toContain(`<div class="site">`);
  });

  it("without the setting, nothing is marked: the page is the marked one without its markers, switch and loader", () => {
    expect(off.match(/data-pd-xray=/g)).toHaveLength(1);
    expect(off).not.toContain("data-pd-xray-switch");
    expect(off).not.toContain("data-pd-xray-loader");
    expect(on.replace(/ data-pd-xray="(organisms\/header|molecules\/pill|atoms\/badge|atoms\/pager)"/g, "")
      .replace(`<button type="button" data-pd-xray-switch hidden>X-ray</button>`, "")
      .replace(/\n<script data-pd-xray-loader>.*?<\/script>/, "")).toBe(off);
  });

  it("give the skin site.xray for its switch, add the loader, and write the overlay it imports", async () => {
    expect(on).toContain(`<button type="button" data-pd-xray-switch hidden>X-ray</button>`);
    const loader = /<script data-pd-xray-loader>(.*?)<\/script>/.exec(on)?.[1] ?? "";
    // The module under the site's base path, with its hash; labels link into the workbench.
    expect(loader).toMatch(/base\+"_pd\/xray\.js\?v=[0-9a-f]{10}"/);
    expect(loader).toContain(`wb="https://wb.example/"`);
    expect(await readFile(join(siteOn, "_pd", "xray.js"), "utf8")).toBe(XRAY_OVERLAY_JS);
  });
});

describe("pd audit with site.xray", () => {
  it("lists the components X-ray can't mark: several roots or only text, never the private or xray: false ones", async () => {
    const root = await project();
    const { graph, xraySkipped } = await runDiagnosticsAudit(configOf(true), root);
    expect(xraySkipped).toEqual([
      { component: "atoms/words", file: "src/patterns/atoms/words/words.hbs", problem: "text-only" },
      { component: "molecules/pair", file: "src/patterns/molecules/pair/pair.hbs", problem: "several-roots" },
    ]);
    expect(formatAudit(graph, "text", { xraySkipped })).toContain("2 components X-ray can't mark, as their root isn't one element (site.xray):\n"
      + "  atoms/words · text only · src/patterns/atoms/words/words.hbs\n  molecules/pair · several roots · src/patterns/molecules/pair/pair.hbs\n");
    expect((await runDiagnosticsAudit(configOf(false), root)).xraySkipped).toBeUndefined();
  }, 240_000);
});

describe("the root of a part", () => {
  it("is one element, after any comments and whitespace", () => {
    expect(markXrayRoot(`\n<!-- c -->\n<nav class="n"><a>x</a></nav>\n`, "molecules/nav")).toBe(`\n<!-- c -->\n<nav data-pd-xray="molecules/nav" class="n"><a>x</a></nav>\n`);
    expect(markXrayRoot(`<img src="a.png" alt="">`, "atoms/img")).toBe(`<img data-pd-xray="atoms/img" src="a.png" alt="">`);
    expect(xrayRootProblem(`<p>a</p><p>b</p>`)).toBe("several-roots");
    expect(xrayRootProblem(`<p>a</p> and text`)).toBe("several-roots");
    expect(xrayRootProblem(`only text`)).toBe("text-only");
    expect(xrayRootProblem(`<div>one</div>`)).toBeUndefined();
  });
});
