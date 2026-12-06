// What only the workbench shows (#286): a .md's part between <!-- pd:workbench --> and <!-- /pd:workbench -->, each
// marker on a line of its own. One pass (workbench-only.ts) before any Markdown is rendered or read: the site never
// shows the part (its pages, search, llms.txt, the component pages, descriptions), the workbench shows it without the
// markers, a marker inside a code fence is the fence's text, and a marker without its pair stops pd build at its file
// and line and is a diagnostic in pd dev.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig, type SiteConfig } from "@pattern-dump/config";
import type { ComponentDetailResponse } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildStaticSite, startDevServer } from "../src/index.js";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { llmsTxt } from "../src/storefront/site-files.js";
import { workbenchOnly } from "../src/workbench-only.js";
import { readProjectGraph } from "../src/graph/project.js";
import { contractOf, usageOf } from "../src/graph/answers.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-workbench-only-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const json = (v: unknown) => JSON.stringify(v);
const md = (lines: string[], body: string) => `---\n${lines.join("\n")}\n---\n\n${body}`;
const OPEN = "<!-- pd:workbench -->";
const CLOSE = "<!-- /pd:workbench -->";
/** A body with a part only the workbench shows, between two paragraphs the site shows. */
const BODY = `Shown first.\n\n${OPEN}\nOnly in the workbench: open atoms/x in the X-ray.\n\n\`\`\`pattern\natoms/button\n\`\`\`\n${CLOSE}\n\nShown last.\n`;

const UNCLOSED = `${OPEN} opens a workbench-only part that is never closed: add ${CLOSE} where it ends`;
const UNOPENED = `${CLOSE} closes a workbench-only part, but none is open: add ${OPEN} where the part starts, or remove this line`;
const NESTED = (opened: number) => `${OPEN} opens a workbench-only part inside the one opened at line ${opened}: close that one with ${CLOSE} first`;

describe("the pass", () => {
  it("the site gets the text without the part, the workbench with it, both without the markers, every line kept", () => {
    const site = workbenchOnly(BODY, "site"), wb = workbenchOnly(BODY, "workbench");
    expect(site.problems).toEqual([]);
    expect(site.text).toContain("Shown first.");
    expect(site.text).toContain("Shown last.");
    expect(site.text).not.toMatch(/Only in the workbench|pattern|pd:workbench/);
    expect(wb.text).toContain("Only in the workbench");
    expect(wb.text).not.toContain("pd:workbench");
    for (const r of [site, wb]) expect(r.text.split("\n").length).toBe(BODY.split("\n").length);
  });

  it("inside a code fence a marker is the fence's text; a fence inside a part goes with it", () => {
    for (const fence of ["```", "~~~", "````"]) {
      const text = `${fence}html\n${OPEN}\n${fence}\n\nAfter.\n`;
      expect(workbenchOnly(text, "site")).toEqual({ text, problems: [] });
    }
    // A shorter fence of the same kind doesn't close a longer one.
    const long = "````\n```\n" + OPEN + "\n````\n";
    expect(workbenchOnly(long, "site")).toEqual({ text: long, problems: [] });
    // A close marker inside a fence inside a part: the part goes on to the real one.
    const inPart = `${OPEN}\n\`\`\`\n${CLOSE}\n\`\`\`\n${CLOSE}\nShown.\n`;
    expect(workbenchOnly(inPart, "site")).toEqual({ text: "\n\n\n\n\nShown.\n", problems: [] });
  });

  it("a marker is a line of its own, indented three spaces at most; inside a line, or as indented code, it is text", () => {
    expect(workbenchOnly(`   ${OPEN}\nHidden.\n${CLOSE}\n`, "site").text).toBe("\n\n\n");
    expect(workbenchOnly(`Before ${OPEN} after.\n`, "site")).toEqual({ text: `Before ${OPEN} after.\n`, problems: [] });
    // In a quote: text too, left as it is, and a problem, since the site would show it (#301, below).
    const quoted = workbenchOnly(`> ${OPEN}\n`, "site");
    expect(quoted.text).toBe(`> ${OPEN}\n`);
    expect(quoted.problems).toHaveLength(1);
    // Indented four spaces at the start: indented code, its text, no problem.
    expect(workbenchOnly(`    ${OPEN}\n`, "site")).toEqual({ text: `    ${OPEN}\n`, problems: [] });
    // CRLF.
    expect(workbenchOnly(`${OPEN}\r\nHidden.\r\n${CLOSE}\r\nShown.\r\n`, "site").text).toBe("\n\n\nShown.\r\n");
  });

  it("names a marker it reads as text: indented, in a list item or a quote, so the site would show it (#301)", () => {
    const LOOKS = (m: string) => `${m} here is indented or inside a list or quote, so it is text the site shows, not a marker: `
      + "start it at the beginning of a line of its own, three spaces in at most";
    for (const [text, line, marker] of [
      // Right under a paragraph's line: the paragraph's text, shown.
      [`One.\n    ${OPEN}\n`, 2, OPEN],
      [`- item\n  - nested\n      ${CLOSE}\n`, 3, CLOSE],
      [`> ${OPEN}\n`, 1, OPEN],
      [`1. ${OPEN}\n`, 1, OPEN],
    ] as const) {
      expect(workbenchOnly(text, "site", 4).problems, text).toEqual([{ line: line + 4, message: LOOKS(marker) }]);
    }
    // Inside a line it is text, and says so in no problem; nor does one in a closed fence.
    expect(workbenchOnly(`Write ${OPEN} on its own line.\n\n\`\`\`md\n    ${OPEN}\n\`\`\`\n`, "site").problems).toEqual([]);
  });

  it("skips a marker in an indented code block, four spaces in and not in a list: it is code, no problem", () => {
    const text = `Example:\n\n    ${OPEN}\n    Hidden\n    ${CLOSE}\n\nAfter.\n`;
    expect(workbenchOnly(text, "site")).toEqual({ text, problems: [] });
    // In a list, or under a definition, the same indent is the item's text: a problem.
    expect(workbenchOnly(`- item\n\n    ${OPEN}\n`, "site").problems).toHaveLength(1);
    expect(workbenchOnly(`Term\n\n:   Definition\n\n    ${OPEN}\n`, "site").problems).toHaveLength(1);
  });

  it("names a marker an unclosed code fence swallows, with the fence's line (#301)", () => {
    // A fence that never closes runs to the end of the file in Markdown too: the part would be shown as code.
    const text = `Prose.\n\n\`\`\`js\ncode\n\n${OPEN}\nsecret\n${CLOSE}\n`;
    expect(workbenchOnly(text, "site", 4).problems).toEqual([{ line: 10, message: `${OPEN} is inside the code fence opened at line 7, `
      + "which is never closed, so it is read as code, not as a marker: close the fence with a line of ```" }]);
    // A list item's fence that never closes ends with the item, as in Markdown: the markers after it work.
    const inList = `- item\n  \`\`\`js\n  code\n\nProse.\n\n${OPEN}\nsecret\n${CLOSE}\n`;
    expect(workbenchOnly(inList, "site").problems).toEqual([]);
    expect(workbenchOnly(inList, "site").text).not.toContain("secret");
    // A fence that never closes with no marker after it: nothing to say.
    expect(workbenchOnly("```js\ncode\n", "site").problems).toEqual([]);
  });

  it("ends a list item's or a quote's fence where Markdown ends it, so a later code block can't hide a marker (#301 review 1)", () => {
    const text = `- item\n  \`\`\`js\n  code\n\nProse.\n\n${OPEN}\nsecret\n${CLOSE}\n\n\`\`\`sh\nnpm i\n\`\`\`\n`;
    const site = workbenchOnly(text, "site");
    expect(site.problems).toEqual([]);
    expect(site.text).not.toMatch(/secret|pd:workbench/);
    expect(site.text).toContain("npm i");
    const quoted = `> \`\`\`js\n> code\n\n${OPEN}\nsecret\n${CLOSE}\n`;
    expect(workbenchOnly(quoted, "site")).toEqual({ text: "> ```js\n> code\n\n\n\n\n", problems: [] });
  });

  it("reads a fence in a quote, so a marker shown in one is its text (#301 review 2)", () => {
    const text = `> \`\`\`md\n> ${OPEN}\n> \`\`\`\n\nShown.\n`;
    expect(workbenchOnly(text, "site")).toEqual({ text, problems: [] });
  });

  it("sees a fence that opens on its list item's line, so its closing line opens nothing (review 1)", () => {
    for (const item of ["- ```sh", "1. ```sh", "* ~~~"]) {
      const close = item.endsWith("~~~") ? "~~~" : "```";
      const text = `${item}\n  npm i x\n  ${close}\n\n${OPEN}\nsecret\n${CLOSE}\n\nShown.\n`;
      const site = workbenchOnly(text, "site");
      expect(site.problems, item).toEqual([]);
      expect(site.text, item).not.toMatch(/secret|pd:workbench/);
    }
    // A marker inside such a fence is its text.
    const inFence = `- \`\`\`md\n  ${OPEN}\n  \`\`\`\n`;
    expect(workbenchOnly(inFence, "site")).toEqual({ text: inFence, problems: [] });
  });

  it("names an unclosed, unopened or nested marker by its line; the site never shows an unclosed part", () => {
    const unclosed = workbenchOnly(`One.\n\n${OPEN}\nHidden.\n\nMore hidden.\n`, "site");
    expect(unclosed.problems).toEqual([{ line: 3, message: UNCLOSED }]);
    expect(unclosed.text).not.toContain("hidden");
    expect(workbenchOnly(`One.\n${CLOSE}\n`, "site").problems).toEqual([{ line: 2, message: UNOPENED }]);
    expect(workbenchOnly(`${OPEN}\nA.\n${OPEN}\nB.\n${CLOSE}\n`, "site").problems).toEqual([{ line: 3, message: NESTED(1) }]);
  });

  it("counts every line it names from the top of the file, the one in a message too, past the front matter", () => {
    // Six lines before the text: the part opens on the file's 9th line, the nested marker is on its 11th.
    expect(workbenchOnly(`One.\n\n${OPEN}\nA.\n${OPEN}\nB.\n${CLOSE}\n`, "site", 6).problems).toEqual([{ line: 11, message: NESTED(9) }]);
    expect(workbenchOnly(`${CLOSE}\n\n${OPEN}\n`, "site", 6).problems).toEqual([{ line: 7, message: UNOPENED }, { line: 9, message: UNCLOSED }]);
  });
});

// A site page, from the pages folder, as pd build and pd dev assemble it.
const SKIN: Record<string, string> = {
  "layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
  "layouts/page/page.schema.json": json({ properties: { title: { type: "string" }, description: { type: "string" } } }),
  "partials/document/document.hbs": `<div>{{> @partial-block}}</div>`,
  "partials/document/document.schema.json": json({ properties: { site: { type: "object", properties: { title: { type: "string" } } } } }),
  "atoms/button/button.hbs": `<button type="button">Save</button>`,
};
let n = 0;
async function assemble(pages: Record<string, string>, route: string) {
  const root = join(tmp, `a${n++}`);
  for (const [rel, body] of Object.entries(SKIN)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(pages)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const model = await readPages(join(root, "pages"), { layouts: new Set(["page"]) });
  const page = await assemblePage(route, model, {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    render: createRenderer({ patternsDir: dir, discoveryMap, handleMap }), shown: p => p, site: { title: "Bench" },
    workbenchUrl: "https://wb.example/", siteUrl: "https://example.test/", head: async () => "",
    image: async () => ({ ok: false, message: "no images here" }),
  } as PageAssembly);
  return { page, model };
}

describe("a site page", () => {
  it("is rendered without the part and without the markers: nothing printed as text", async () => {
    const { page } = await assemble({ "index.md": md(["title: Home"], BODY) }, "/");
    expect(page.problems).toEqual([]);
    expect(page.html).toContain("Shown first.");
    expect(page.html).toContain("Shown last.");
    expect(page.html).not.toMatch(/Only in the workbench|pd:workbench|&lt;!--/);
  });

  it("gives search its body without the part", async () => {
    const { page } = await assemble({ "index.md": md(["title: Home"], BODY) }, "/");
    expect(page.search?.body).toContain("Shown first.");
    expect(page.search?.body).not.toMatch(/Only in the workbench|pd:workbench/);
  });

  it("keeps a marker inside a code fence as the fence's text", async () => {
    const { page } = await assemble({ "index.md": md(["title: Home"], `\`\`\`html\n${OPEN}\n\`\`\`\n\n${BODY}`) }, "/");
    expect(page.problems).toEqual([]);
    expect(page.html).toContain("&lt;!-- pd:workbench --&gt;");
    expect(page.html).not.toContain("Only in the workbench");
  });

  it("fails on a marker without its pair, at its line in the file", async () => {
    // Front matter: 3 lines, then a blank one; the marker is the body's 3rd line, the file's 7th.
    const { page } = await assemble({ "index.md": md(["title: Home"], `One.\n\n${OPEN}\nHidden.\n`) }, "/");
    expect(page.problems).toContain(`index.md:7: ${UNCLOSED}`);
    expect(page.html).not.toContain("Hidden.");
  });

  it("names a part opened inside another by both lines in the file, front matter counted", async () => {
    // Front matter: 3 lines, then a blank one; the part opens on the file's 5th line, the nested marker is on its 7th.
    const { page } = await assemble({ "index.md": md(["title: Home"], `${OPEN}\nA.\n${OPEN}\nB.\n${CLOSE}\n`) }, "/");
    expect(page.problems).toContain(`index.md:7: ${NESTED(5)}`);
  });

  it("gives llms.txt and the description a teaser without the part", async () => {
    const { page, model } = await assemble({ "index.md": md(["title: Home"], "Home.\n"),
      "about.md": md(["title: About"], `${OPEN}\nOpen the workbench first.\n${CLOSE}\n\nAbout the bench.\n`) }, "/about/");
    expect(/<meta name="description" content="([^"]*)">/.exec(page.html)?.[1]).toBe("About the bench.");
    expect(llmsTxt(model, { title: "Bench", siteUrl: "https://example.test/" }).text).toContain("- [About](https://example.test/about/): About the bench.");
  });
});

// The component pages (site.kiosk), built by pd build.
const LAYOUT = json({ type: "object", required: ["title"], properties: { title: { type: "string" } } });
const PROJECT: Record<string, string> = {
  "pages/index.md": md(["title: Home"], "The start.\n"),
  "src/patterns/layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>\n`,
  "src/patterns/layouts/page/page.schema.json": LAYOUT,
  "src/patterns/layouts/component/component.hbs": `<main>{{{body}}}</main>\n`,
  "src/patterns/layouts/component/component.schema.json": LAYOUT,
  "src/patterns/layouts/components/components.hbs": `<main>{{{body}}}</main>\n`,
  "src/patterns/layouts/components/components.schema.json": LAYOUT,
  "src/patterns/partials/document/document.hbs": `<div>{{> @partial-block}}</div>\n`,
  "src/patterns/partials/document/document.schema.json": json({ properties: { site: { type: "object", properties: { title: { type: "string" } } } } }),
  "src/styles/.keep": "",
  "src/patterns/atoms/button/button.hbs": `<button type="button">Save</button>\n`,
  "src/patterns/atoms/button/button~primary.hbs": `<button type="button" class="primary">Save</button>\n`,
};
const config = (site: Partial<SiteConfig> = {}) => validateConfig(defineConfig({ sourceDir: "./src", patternsDir: "./src/patterns",
  styles: { dir: "./src/styles" }, outDir: "./.out/workbench",
  site: { pagesDir: "./pages", outDir: "./.out/site", url: "https://kiosk.test/", workbenchUrl: "https://wb.test/",
    globals: { title: "Bench" }, kiosk: { path: "/components/", components: ["atoms/button"] }, ...site } }), "test");
async function project(files: Record<string, string>): Promise<string> {
  const root = join(tmp, `p${n++}`);
  for (const [rel, text] of Object.entries({ ...PROJECT, ...files })) await save(join(root, rel), text);
  return root;
}
const build = (root: string) => buildStaticSite(config(), root, { outDir: join(root, ".out", "workbench"), pdVersion: "0.0.0-test", audit: false });

describe("a component page", () => {
  it("is built without the part, in the component's .md and a variant's, and its description skips it", async () => {
    const root = await project({
      "src/patterns/atoms/button/button.md": md(["title: Button", "kiosk: true"],
        `${OPEN}\nOpen the button in the workbench.\n${CLOSE}\n\nStarts an action.\n\n## When to use\n\n${OPEN}\n- Only in the workbench.\n${CLOSE}\n- To save.\n`),
      "src/patterns/atoms/button/button~primary.md": md(["title: Primary"], `${OPEN}\nA workbench note.\n${CLOSE}\n\nThe main action.\n`),
    });
    await build(root);
    const html = await readFile(join(root, ".out", "site", "components", "button", "index.html"), "utf8");
    expect(html).toContain("Starts an action.");
    expect(html).toContain("To save.");
    expect(html).toContain("The main action.");
    expect(html).not.toMatch(/in the workbench\.|A workbench note|pd:workbench|&lt;!--/);
    expect(/<meta name="description" content="([^"]*)">/.exec(html)?.[1]).toBe("Starts an action.");
  }, 120_000);

  it("stops pd build on a marker without its pair, naming the file and the line, in a variant's .md too", async () => {
    const root = await project({
      "src/patterns/atoms/button/button.md": md(["title: Button", "kiosk: true"], `Starts an action.\n\n${CLOSE}\n`),
      "src/patterns/atoms/button/button~primary.md": md(["title: Primary"], `${OPEN}\nA note.\n`),
    });
    const built = build(root);
    await expect(built).rejects.toThrow(`src/patterns/atoms/button/button.md:8: ${UNOPENED}`);
    await expect(built).rejects.toThrow(`src/patterns/atoms/button/button~primary.md:5: ${UNCLOSED}`);
    expect(existsSync(join(root, ".out", "site"))).toBe(false);
  }, 120_000);

  it("names a part opened inside another by both lines in the file, front matter counted", async () => {
    // Six lines of front matter with its --- lines, as in [docs-1.0]'s button.md, then a blank one: the part opens on the
    // file's 10th line, the nested marker is on its 12th.
    const root = await project({
      "src/patterns/atoms/button/button.md": md(["title: Button", "kiosk: true", "status: ready", "description: Starts an action."],
        `Starts an action.\n\n${OPEN}\nA.\n${OPEN}\nB.\n${CLOSE}\n`),
    });
    await expect(build(root)).rejects.toThrow(`src/patterns/atoms/button/button.md:12: ${NESTED(10)}`);
    expect(existsSync(join(root, ".out", "site"))).toBe(false);
  }, 120_000);
});

describe("the project graph and the MCP", () => {
  it("count no placement inside a part on a site page, and give the docs as the workbench shows them (review 4, 5)", async () => {
    const root = await project({
      "pages/about.md": md(["title: About"], `About.\n\n${OPEN}\n\`\`\`pattern\natoms/button\n\`\`\`\n${CLOSE}\n`),
      "src/patterns/atoms/button/button.md": md(["title: Button"], `Starts an action.\n\n${OPEN}\nOpen it in the X-ray.\n${CLOSE}\n`),
    });
    const { graph, discoveryMap } = await readProjectGraph(config(), root);
    expect(JSON.stringify(usageOf(graph, "atoms/button"))).not.toContain("/about/");
    const docs = (await contractOf(graph, "atoms/button", discoveryMap)).docs;
    expect(docs).toContain("Open it in the X-ray.");
    expect(docs).not.toContain("pd:workbench");
  }, 120_000);
});

describe("the workbench (pd dev)", () => {
  it("shows the part in the Docs tab without the markers, and a marker without its pair as a diagnostic at its file and line", async () => {
    const root = await project({
      "src/patterns/atoms/button/button.md": md(["title: Button"], `Starts an action.\n\n${OPEN}\nOpen it in the X-ray.\n${CLOSE}\n\n${CLOSE}\n`),
    });
    const server = await startDevServer(config(), root, { port: 0, live: false });
    try {
      const detail = await (await fetch(`http://127.0.0.1:${server.port}/api/component/atoms/button`)).json() as ComponentDetailResponse;
      expect(detail.doc).toContain("Open it in the X-ray.");
      expect(detail.doc).not.toMatch(/pd:workbench|&lt;!--/);
      expect((detail.diagnostics ?? []).filter(d => d.kind === "WORKBENCH_MARKER")).toEqual([{ kind: "WORKBENCH_MARKER", severity: "error",
        source: "render", message: UNOPENED, location: { file: "src/patterns/atoms/button/button.md", line: 11 } }]);
    } finally { await server.close(); }
  }, 120_000);

  it("names a part opened inside another by both lines in the file in its diagnostic", async () => {
    const root = await project({
      "src/patterns/atoms/button/button.md": md(["title: Button", "status: ready"], `Starts an action.\n\n${OPEN}\nA.\n${OPEN}\nB.\n${CLOSE}\n`),
    });
    const server = await startDevServer(config(), root, { port: 0, live: false });
    try {
      const detail = await (await fetch(`http://127.0.0.1:${server.port}/api/component/atoms/button`)).json() as ComponentDetailResponse;
      // Front matter: 4 lines, then a blank one; the part opens on the file's 8th line, the nested marker is on its 10th.
      expect((detail.diagnostics ?? []).filter(d => d.kind === "WORKBENCH_MARKER").map(d => [d.location?.line, d.message]))
        .toEqual([[10, NESTED(8)]]);
    } finally { await server.close(); }
  }, 120_000);
});
