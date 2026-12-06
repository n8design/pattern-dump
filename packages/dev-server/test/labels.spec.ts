// A label from a slug (label.ts): the one rule for a name made up from a file or folder name. On the site, a page
// without a title of its own is labelled from its route, and that label is its <title>, its nav entry, its place in
// another page's breadcrumbs and its name in the JSON-LD. A title in front matter always wins.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { buildCompositionRegistry } from "../src/composition.js";
import { readPages } from "../src/storefront/pages.js";
import { assemblePage, type PageAssembly } from "../src/storefront/page.js";
import { routeLabel, slugLabel } from "@pattern-dump/contracts";
import { folderTitle } from "../src/component-tree.js";
import { sectionOf } from "../src/storefront/social-images.js";
import type { PageModel } from "../src/storefront/pages.js";
import { save } from "../../../test-support/save.js";

describe("slugLabel and routeLabel", () => {
  it("make a slug readable: separators to one space, the first letter capitalised, the rest as written", () => {
    expect(slugLabel("design-tokens")).toBe("Design tokens");
    expect(slugLabel("quick-links")).toBe("Quick links");
    expect(slugLabel("form_fields")).toBe("Form fields");
    expect(slugLabel("SPFx-react")).toBe("SPFx react");
    expect(slugLabel("2-col")).toBe("2 col");
    expect(routeLabel("/design-tokens/quick-links/")).toBe("Quick links");
    expect(routeLabel("/")).toBe("Home");
  });

  it("is the workbench tree's folder title too: one rule", () => {
    expect(folderTitle).toBe(slugLabel);
  });

  it("is a social image's section when the top-level folder's index.md has no title", () => {
    const file = (path: string, values: Record<string, string>) => ({ path, frontmatter: { values, maps: {}, errors: [], lines: {} } });
    const model = { files: new Map([
      ["/design-tokens/", file("design-tokens/index.md", {})], ["/guides/", file("guides/index.md", { title: "The guides" })],
    ]) } as unknown as Pick<PageModel, "files">;
    expect(sectionOf("/design-tokens/quick-links/", model)).toBe("Design tokens");
    expect(sectionOf("/guides/setup/", model)).toBe("The guides");
    expect(sectionOf("/loose/page/", model)).toBeUndefined();
  });
});

const roots: string[] = [];
afterAll(async () => { await Promise.all(roots.map(r => rm(r, { recursive: true, force: true }))); });
const json = (v: unknown) => JSON.stringify(v);
const SKIN: Record<string, string> = {
  // A layout that doesn't require a title, so a page may go without one.
  "layouts/page/page.hbs": `<main><nav>{{#each nav}}[{{title}}{{#each children}} [{{title}}]{{/each}}]{{/each}}</nav>`
    + `<ol>{{#each page.breadcrumbs}}<li>{{title}}</li>{{/each}}</ol>{{{body}}}</main>`,
  "layouts/page/page.schema.json": json({ properties: { title: { type: "string" }, page: { type: "object", properties: { breadcrumbs: { type: "array" } } } } }),
  "partials/document/document.hbs": `<div>{{> @partial-block}}</div>`,
  "partials/document/document.schema.json": json({ properties: { site: { type: "object", properties: { title: { type: "string" } } } } }),
};
const PAGES: Record<string, string> = {
  "index.md": "---\ntitle: Home\n---\n\nStart.\n",
  "design-tokens/index.md": "Tokens.\n",
  "design-tokens/quick-links.md": "Links.\n",
  "design-tokens/setup-guide.md": "---\ntitle: Setting up\n---\n\nSetup.\n",
};

async function assemble(route: string) {
  const root = await mkdtemp(join(tmpdir(), "pd-labels-"));
  roots.push(root);
  for (const [rel, body] of Object.entries(SKIN)) await save(join(root, "patterns", ...rel.split("/")), body);
  for (const [rel, body] of Object.entries(PAGES)) await save(join(root, "pages", ...rel.split("/")), body);
  const dir = join(root, "patterns");
  const { discoveryMap, handleMap } = await buildDiscoveryMap(dir);
  const model = await readPages(join(root, "pages"), { layouts: new Set(["page"]) });
  const page = await assemblePage(route, model, {
    discoveryMap, handleMap, composition: await buildCompositionRegistry(dir, handleMap, discoveryMap),
    render: createRenderer({ patternsDir: dir, discoveryMap, handleMap }), shown: p => p, site: { title: "Bench" },
    workbenchUrl: "https://wb.example/", siteUrl: "https://example.test/", head: async () => "",
    image: async () => ({ ok: false, message: "no images here" }),
  } as PageAssembly);
  const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page.html)?.[1] ?? "{}") as { "@graph"?: Array<Record<string, unknown>> };
  const webPage = ld["@graph"]?.find(n => n["@type"] === "WebPage");
  const crumbs = webPage?.["breadcrumb"] as { itemListElement: Array<{ name: string }> } | undefined;
  return {
    ...page,
    title: /<title>([^<]*)<\/title>/.exec(page.html)?.[1],
    nav: /<nav>(.*?)<\/nav>/.exec(page.html)?.[1],
    breadcrumbs: [...(/<ol>(.*?)<\/ol>/.exec(page.html)?.[1] ?? "").matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]),
    ldPage: webPage?.["name"],
    ldCrumbs: crumbs?.itemListElement.map(i => i.name),
  };
}

describe("a site page without a title of its own", () => {
  it("is labelled from its route in <title>, the nav, the breadcrumbs and the JSON-LD; a title in front matter wins", async () => {
    const p = await assemble("/design-tokens/quick-links/");
    expect(p.problems).toEqual([]);
    expect(p.title).toBe("Quick links · Bench");
    expect(p.nav).toBe("[Design tokens [Quick links] [Setting up]][Home]");
    expect(p.breadcrumbs).toEqual(["Home", "Design tokens"]);
    expect(p.ldPage).toBe("Quick links");
    expect(p.ldCrumbs).toEqual(["Home", "Design tokens", "Quick links"]);
    const titled = await assemble("/design-tokens/setup-guide/");
    expect(titled.title).toBe("Setting up · Bench");
    expect(titled.ldCrumbs).toEqual(["Home", "Design tokens", "Setting up"]);
  });
});
