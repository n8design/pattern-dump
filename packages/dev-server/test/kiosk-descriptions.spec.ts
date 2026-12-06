// The meta descriptions of the component pages (site.kiosk), as pd build writes them (FEAT-META-DESCRIPTIONS issue 1).
// The overview's is the template, worded from site.kiosk.product (else site.globals.title) and
// site.kiosk.descriptionSuffix, naming the first three sections, or components when there are no sections. A component
// page's is its .md's seo.description, else its description, else its lead's first sentence, else the template; never
// the site's, and whatever the layout declares. A page left to the template is a warning, or a stop with
// site.requireDescription.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig, type SiteConfig, type SiteKiosk } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-kiosk-descriptions-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const json = (v: unknown) => JSON.stringify(v);
const md = (lines: string[], body = "") => `---\n${lines.join("\n")}\n---\n\n${body}`;
const SUFFIX = "plain HTML and CSS for intranets.";
const LONG = `A note${", with more to say".repeat(9)}.`;

// The component layouts declare no description: a component page's meta description doesn't need one.
const LAYOUT = json({ type: "object", required: ["title"], properties: { title: { type: "string" } } });
const FILES: Record<string, string> = {
  "pages/index.md": md(["title: Home", "description: The start."]),
  "src/patterns/layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>\n`,
  "src/patterns/layouts/page/page.schema.json": json({ type: "object", required: ["title"], properties: { title: { type: "string" }, description: { type: "string" } } }),
  "src/patterns/layouts/component/component.hbs": `<main>{{{body}}}</main>\n`,
  "src/patterns/layouts/component/component.schema.json": LAYOUT,
  "src/patterns/layouts/components/components.hbs": `<main>{{{body}}}</main>\n`,
  "src/patterns/layouts/components/components.schema.json": LAYOUT,
  "src/patterns/partials/document/document.hbs": `<div>{{> @partial-block}}</div>\n`,
  "src/patterns/partials/document/document.schema.json": json({ properties: { site: { type: "object", properties: {
    title: { type: "string" }, description: { type: "string" } } } } }),
  "src/styles/.keep": "",
  // An authored description; seo.description over a description; a lead only; a description too long for search.
  "src/patterns/atoms/button/button.hbs": `<button type="button">Save</button>\n`,
  "src/patterns/atoms/button/button.md": md(["title: Button", "kiosk: true", "description: Starts an action."], "Lead that loses.\n"),
  "src/patterns/atoms/chip/chip.hbs": `<span class="chip">x</span>\n`,
  "src/patterns/atoms/chip/chip.md": md(["title: Chip", "kiosk: true", "description: A chip.", "seo:", "  title: Chips for search", "  description: A chip, for search."]),
  "src/patterns/atoms/badge/badge.hbs": `<span class="badge">New</span>\n`,
  "src/patterns/atoms/badge/badge.md": md(["title: Badge", "kiosk: true"], "### Usage\n\n**Marks** something new. Then more.\n"),
  "src/patterns/molecules/note/note.hbs": `<p class="note">n</p>\n`,
  "src/patterns/molecules/note/note.md": md(["title: Note", "kiosk: true", `description: ${LONG}`]),
  // Nothing of its own: no .md at all, or a .md with no description and no lead.
  "src/patterns/molecules/card/card.hbs": `<article class="card">c</article>\n`,
  "src/patterns/templates/shell/shell.hbs": `<div class="shell">s</div>\n`,
  "src/patterns/organisms/panel/panel.hbs": `<section class="panel">p</section>\n`,
  "src/patterns/organisms/panel/panel.md": md(["title: Panel", "kiosk: true"], "## When to use\n\n- Often.\n"),
};
const ALL = ["atoms/button", "atoms/chip", "atoms/badge", "molecules/note", "molecules/card", "templates/shell", "organisms/panel"];

let n = 0;
async function built(kiosk: Partial<SiteKiosk>, site: Partial<SiteConfig> = {}, extra: Record<string, string> = {}) {
  const root = join(tmp, `p${n++}`);
  for (const [rel, text] of Object.entries({ ...FILES, ...extra })) await save(join(root, rel), text);
  const config = validateConfig(defineConfig({ sourceDir: "./src", patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./.out/workbench",
    site: { pagesDir: "./pages", outDir: "./.out/site", url: "https://kiosk.test/", workbenchUrl: "https://wb.test/",
      globals: { title: "Bench", description: "The site's own line." }, kiosk: { path: "/components/", components: ALL, ...kiosk }, ...site } }), "test");
  const report = buildStaticSite(config, root, { outDir: join(root, ".out", "workbench"), pdVersion: "0.0.0-test", audit: false });
  const page = (route: string): Promise<string> => readFile(join(root, ".out", "site", route, "index.html"), "utf8");
  const meta = async (route: string): Promise<string | undefined> =>
    /<meta name="description" content="([^"]*)">/.exec(await page(route))?.[1]?.replace(/&amp;/g, "&").replace(/&quot;/g, "\"");
  return { root, report, meta, page };
}

const FOUR = [{ title: "Basics", folders: ["atoms"] }, { title: "Patterns", folders: ["molecules"] }, { title: "Layouts", folders: ["templates"] },
  { title: "Panels", folders: ["organisms"] }];
const TEMPLATE_WARNING = (id: string, route: string, text: string, hasMd: boolean) => `warning: ${id}: `
  + `${hasMd ? "its .md has no description, seo.description or lead paragraph" : "it has no .md"}, so the meta description of its page ${route} `
  + `is made up from site.kiosk ("${text}"): ${hasMd ? "give it a description or a lead" : "give it a .md with a description or a lead"}`;

describe("the overview's meta description", () => {
  it("with sections of folders: the product, the count and the first three sections, then the suffix", async () => {
    const b = await built({ sections: FOUR, product: "Acme", descriptionSuffix: SUFFIX });
    await b.report;
    expect(await b.meta("components")).toBe(`Browse 7 Acme components, including Basics, Patterns and Layouts: ${SUFFIX}`);
  }, 90_000);

  it("with no sections: the first three components A to Z, the site's title for the product, a full stop without a suffix", async () => {
    const b = await built({});
    await b.report;
    expect(await b.meta("components")).toBe("Browse 7 Bench components, including Badge, Button and Card.");
  }, 90_000);

  it("with sections that hold none of the pages: the first three components, as with none", async () => {
    const b = await built({ sections: [{ title: "Elsewhere", folders: ["nothing"] }] });
    await b.report;
    expect(await b.meta("components")).toBe("Browse 7 Bench components, including Badge, Button and Card.");
  }, 90_000);

  it("with two sections: both, and no third", async () => {
    const b = await built({ product: "Acme", sections: [{ title: "Basics", folders: ["atoms"] }, { title: "Everything else", folders: ["molecules", "templates", "organisms"] }] });
    await b.report;
    expect(await b.meta("components")).toBe("Browse 7 Acme components, including Basics and Everything else.");
  }, 90_000);
});

describe("a component page's meta description", () => {
  it("is seo.description, else description, else the lead's first sentence, else the template; never the site's", async () => {
    const b = await built({ sections: FOUR, product: "Acme", descriptionSuffix: SUFFIX });
    const report = await b.report;
    expect(await b.meta("components/chip")).toBe("A chip, for search.");
    expect(await b.page("components/chip")).toContain("<title>Chips for search</title>");
    expect(await b.meta("components/button")).toBe("Starts an action.");
    expect(await b.meta("components/badge")).toBe("Marks something new.");
    // An authored description is never cut.
    expect(await b.meta("components/note")).toBe(LONG);
    expect(await b.meta("components/card")).toBe(`Card, one of 7 Acme components in Patterns: ${SUFFIX}`);
    expect(await b.meta("components/panel")).toBe(`Panel, one of 7 Acme components in Panels: ${SUFFIX}`);
    // The warnings: each page left to the template, once; a description too long for search results.
    const kioskWarnings = report.notes.filter(s => s.startsWith("warning: ") && /made up from site\.kiosk|characters: search results/.test(s)).sort();
    expect(kioskWarnings).toEqual([
      TEMPLATE_WARNING("molecules/card", "/components/card/", `Card, one of 7 Acme components in Patterns: ${SUFFIX}`, false),
      `warning: molecules/note: description is ${LONG.length} characters: search results show about 160, so the rest may be cut there`,
      TEMPLATE_WARNING("organisms/panel", "/components/panel/", `Panel, one of 7 Acme components in Panels: ${SUFFIX}`, true),
      TEMPLATE_WARNING("templates/shell", "/components/shell/", `Shell, one of 7 Acme components in Layouts: ${SUFFIX}`, false),
    ].sort());
  }, 90_000);

  it("is the .md's even when the layout declares description, and a long lead's first sentence is cut", async () => {
    const lead = `Marks${" something new and more".repeat(8)}. Then more.`;
    const b = await built({}, {}, {
      "src/patterns/layouts/component/component.schema.json": json({ type: "object", required: ["title"],
        properties: { title: { type: "string" }, description: { type: "string" } } }),
      "src/patterns/atoms/badge/badge.md": md(["title: Badge", "kiosk: true"], `${lead}\n`),
      // seo.description alone, longer than search results show: the meta description, never cut, a warning.
      "src/patterns/organisms/panel/panel.md": md(["title: Panel", "kiosk: true", "seo:", `  description: ${LONG}`]),
    });
    const report = await b.report;
    const sentence = lead.slice(0, lead.indexOf(".") + 1);
    expect(sentence.length).toBeGreaterThan(160);
    const meta = await b.meta("components/badge");
    expect(meta!.length).toBeLessThanOrEqual(160);
    expect(meta).toMatch(/…$/);
    expect(sentence.startsWith(meta!.slice(0, -1))).toBe(true);
    expect(await b.meta("components/button")).toBe("Starts an action.");
    // Nothing of its own: the template, not the layout's nothing and not the site's.
    expect(await b.meta("components/card")).toBe("Card, one of 7 Bench components.");
    expect(await b.meta("components/panel")).toBe(LONG);
    const panel = report.notes.filter(s => s.includes("organisms/panel"));
    expect(panel).toEqual([`warning: organisms/panel: seo.description is ${LONG.length} characters: search results show about 160, so the rest may be cut there`]);
  }, 90_000);

  it("says nothing and stops nothing when the site isn't indexed (site.index: false)", async () => {
    const b = await built({}, { index: false, requireDescription: true });
    const report = await b.report;
    expect(report.notes.filter(s => /made up from site\.kiosk|characters: search results/.test(s))).toEqual([]);
    expect(await b.meta("components/card")).toBe("Card, one of 7 Bench components.");
  }, 90_000);

  it("leaves the default group out: the overview names configured sections only, a page in no section names none", async () => {
    const b = await built({ product: "Acme", sections: [{ title: "Basics", folders: ["atoms"] }] });
    await b.report;
    expect(await b.meta("components")).toBe("Browse 7 Acme components, including Basics.");
    expect(await b.meta("components/card")).toBe("Card, one of 7 Acme components.");
  }, 90_000);

  it("names no section when there are none", async () => {
    const b = await built({});
    await b.report;
    expect(await b.meta("components/card")).toBe("Card, one of 7 Bench components.");
  }, 90_000);

  it("with site.requireDescription, a page left to the template stops the build, naming it", async () => {
    const b = await built({ sections: FOUR, product: "Acme" }, { requireDescription: true });
    await expect(b.report).rejects.toThrow(/(molecules\/card|organisms\/panel|templates\/shell): (its \.md has no description|it has no \.md)/);
    await expect(b.report).rejects.toThrow("(site.requireDescription)");
    expect(existsSync(join(b.root, ".out", "site", "components"))).toBe(false);
  }, 90_000);

  it("stops on a wrong seo: in a component's .md, naming the component and the key", async () => {
    const b = await built({}, {}, { "src/patterns/atoms/chip/chip.md": md(["title: Chip", "kiosk: true", "seo:", "  descripton: A typo."]) });
    await expect(b.report).rejects.toThrow(`atoms/chip: seo.descripton is not an SEO override: seo takes title and description: did you mean "description"?`);
  }, 90_000);
});

describe("a component page with index: false in its .md (FEAT-META-DESCRIPTIONS issue 3)", () => {
  it("carries noindex, stays out of the sitemap, and is no concern of the description warnings", async () => {
    // Panel is left to the template: with index: false, nothing warns about it.
    const b = await built({}, {}, { "src/patterns/organisms/panel/panel.md": md(["title: Panel", "kiosk: true", "index: false"], "## When to use\n\n- Often.\n") });
    const report = await b.report;
    expect(await b.page("components/panel")).toContain(`<meta name="robots" content="noindex">`);
    expect(await b.page("components/button")).not.toContain(`content="noindex"`);
    const sitemap = await readFile(join(b.root, ".out", "site", "sitemap.xml"), "utf8");
    expect(sitemap).not.toContain("/components/panel/");
    expect(sitemap).toContain("<loc>https://kiosk.test/components/button/</loc>");
    expect(sitemap).toContain("<loc>https://kiosk.test/components/</loc>");
    expect(report.notes.filter(s => s.includes("organisms/panel"))).toEqual([]);
  }, 90_000);

  it("stops the build on an index that is neither true nor false, naming the component", async () => {
    const b = await built({}, {}, { "src/patterns/atoms/chip/chip.md": md(["title: Chip", "kiosk: true", "index: no"]) });
    await expect(b.report).rejects.toThrow("atoms/chip: index must be true or false");
  }, 90_000);

  it("stops the build on an index that is a list, too", async () => {
    const b = await built({}, {}, { "src/patterns/atoms/chip/chip.md": md(["title: Chip", "kiosk: true", "index: [false]"]) });
    await expect(b.report).rejects.toThrow("atoms/chip: index must be true or false");
  }, 90_000);
});
