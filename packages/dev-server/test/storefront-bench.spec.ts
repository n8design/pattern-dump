// The storefront bench's skin — its layouts and partials — and the component its pages embed are
// ordinary patterns: the workbench lists each one, documents it, and renders a preview with real content
// from its sample data. Read from the bench as committed, with its own config.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { parse } from "node-html-parser";
import { validateConfig } from "@pattern-dump/config";
import { componentUrl, previewUrl, type ComponentDetailResponse, type ComponentTree, type TreeNode } from "@pattern-dump/contracts";
import { startDevServer, type DevServer } from "@pattern-dump/dev-server";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";

const bench = fileURLToPath(new URL("../../../storefront-bench/", import.meta.url));

let server: DevServer;
let origin = "";

beforeAll(async () => {
  server = await startDevServer(validateConfig(benchConfig, "storefront-bench"), bench, { port: 0, live: false });
  origin = `http://127.0.0.1:${server.port}`;
}, 120_000);

afterAll(async () => { await server?.close(); });

/** The preview's visible text (scripts removed, whitespace collapsed) and its element count. */
async function preview(id: string): Promise<{ status: number; text: string; elements: number }> {
  const res = await fetch(origin + previewUrl(id));
  const body = parse(await res.text()).querySelector("body");
  body?.querySelectorAll("script").forEach(s => s.remove());
  return {
    status: res.status,
    text: (body?.textContent ?? "").replace(/\s+/g, " ").trim(),
    elements: body?.querySelectorAll("*").length ?? 0,
  };
}

// id → its docs title and description, its preview layout, and text its sample data must put on screen.
const SKIN: Array<[id: string, title: string, description: string, layout: string, shows: string[]]> = [
  ["layouts/page", "Page", "The default layout — a heading, an optional description, and the page's body.", "full",
    ["Storefront bench", "A small website rendered from markdown", "This is the body of a page", "Built with Pattern Dump"]],
  ["layouts/article", "Article", "A longer text — a heading, a lede, and the page's body.", "full",
    ["Setup", "Three folders make a site", "Each markdown file in pages/ is a page", "Guides"]],
  ["layouts/doc", "Doc", "A page with a sidebar region beside it, for its table of contents; one column when the page puts nothing there.", "full",
    ["Setup", "Three folders make a site", "Pages", "Layouts", "Each markdown file in pages/ is a page"]],
  // The generated pages' layouts: a tag's or category's page, and the index of each.
  ["layouts/tag", "Tag", "The page of one tag, with every published page that has it.", "full", ["Images", "1 page", "A harbour of cable cars"]],
  ["layouts/category", "Category", "The page of one category, with every published page in it.", "full", ["Guides", "1 page", "Setup"]],
  ["layouts/tags", "Tags", "The index of the tags, each linked to its page, with its count.", "full", ["Tags", "Design (2)", "Images (1)"]],
  ["layouts/categories", "Categories", "The index of the categories, each linked to its page, with its count.", "full", ["Categories", "Guides (1)"]],
  ["layouts/home", "Home", "The front page — the site's name as its heading, an optional description, and the page's body.", "full",
    ["Storefront bench", "A small website rendered from markdown", "The home page: the site’s name", "Guides", "Setup", "About"]],
  ["layouts/listing", "Listing", "A folder's index.md that lists the folder's pages, each as a card.", "full",
    ["Articles", "Everything written for the bench, newest first.", "A harbour of cable cars", "Plain on purpose"]],
  // A card is included by a layout, so it has no sample data of its own (its article variant has).
  ["components/card", "Card", "One entry of a listing (layouts/listing, page.children): a title linking to the page, its date, its lede, its teaser and its image.", "centered", []],
  ["partials/document", "Document", "The frame every layout fills — header, navigation, the page's content, footer.", "centered",
    ["Storefront bench", "Guides", "Built with Pattern Dump from the storefront bench."]],
  ["partials/header", "Header", "The site title and tagline, linking home.", "centered",
    ["Storefront bench", "A website written in markdown"]],
  ["partials/nav", "Nav", "The site navigation, one level deep, with the current page marked by aria-current.", "centered",
    ["Home", "Guides", "Setup", "About"]],
  // Its sample-free markup is all head elements, so the preview shows no text.
  ["partials/head", "Head", "The site's icon and theme colour, in every page's head.", "centered", []],
  ["partials/footer", "Footer", "The footer navigation, the line at the bottom of every page, and the year.", "centered",
    ["Built with Pattern Dump from the storefront bench.", "© 2026"]],
  ["components/callout", "Callout", "A short note set apart from the text around it.", "centered",
    ["Good to know", "A callout sets a short note apart"]],
  // The view the layouts' queries show related pages in (page.related), and its card.
  ["views/compact", "Compact", "A list of pages as titles and dates, each a compact card.", "centered",
    ["A harbour of cable cars", "November 1, 2026", "Plain on purpose"]],
  // The table of contents (toc.ts), in the doc layout's sidebar region.
  ["components/toc", "Table of contents", "The page's table of contents, in the doc layout's sidebar region.", "centered",
    ["Pages", "Layouts", "Live examples"]],
  ["components/compact-card", "Compact card", "One page in the compact view, its title as a link and its date.", "centered",
    ["A harbour of cable cars", "November 1, 2026"]],
];
/** The components pages place with values (pd- tags): the guides page's slider and its slides, the about page's icon
 *  label (the bench's symbol set). */
const PLACED = ["components/icon-label", "components/slide", "components/slider"];

describe("storefront bench in the workbench", () => {
  it("lists the skin's layouts and partials, the embedded component and the placed ones, and nothing else", async () => {
    const tree = await (await fetch(origin + "/api/tree")).json() as ComponentTree;
    const ids: string[] = [];
    const walk = (nodes: TreeNode[]): void => nodes.forEach(n => { if (n.kind === "component") ids.push(n.path); walk(n.children ?? []); });
    walk(tree.roots);
    expect(ids.sort()).toEqual([...SKIN.map(([id]) => id), ...PLACED].sort());
  });

  for (const [id, title, description, layout, shows] of SKIN) {
    it(`documents ${id}, with no diagnostics`, async () => {
      const detail = await (await fetch(origin + componentUrl(id))).json() as ComponentDetailResponse;
      expect(detail.title).toBe(title);
      expect(detail.description).toBe(description);
      expect((detail.doc ?? "").trim()).not.toBe("");
      expect(detail.layout).toBe(layout);
      expect(detail.diagnostics ?? []).toEqual([]);
    });

    it(`renders ${id}'s preview with its sample content`, async () => {
      const p = await preview(id);
      expect(p.status).toBe(200);
      expect(p.elements).toBeGreaterThan(0);
      for (const text of shows) expect(p.text, `${id} shows "${text}"`).toContain(text);
    });
  }

  it("renders the card's article variant from its own data", async () => {
    const p = await preview("components/card~article");
    expect(p.status).toBe(200);
    expect(p.text).toContain("A harbour of cable cars");
    expect(p.text).toContain("November 1, 2026");
  });

  it("renders the callout's warning variant from its own data", async () => {
    const p = await preview("components/callout~warning");
    expect(p.status).toBe(200);
    expect(p.text).toContain("Careful");
    expect(p.text).toContain("A warning callout marks something that can go wrong.");
  });

  // Which pages render with a layout, and how each got it: its own layout:, a folder's childLayout, or the default.
  it("lists, on each layout, the pages that use it and where each got it from", async () => {
    const pagesOf = async (id: string) => ((await (await fetch(origin + componentUrl(id))).json()) as ComponentDetailResponse).relationships.pages;
    expect(await pagesOf("layouts/article")).toEqual([
      { route: "/articles/harbour/", path: "pages/articles/harbour.md", source: "folder", from: "pages/articles/index.md" },
    ]);
    expect(await pagesOf("layouts/doc")).toEqual([
      { route: "/about/", path: "pages/about.md", source: "own" },
      { route: "/articles/plain/", path: "pages/articles/plain.md", source: "own" },
      { route: "/guides/setup/", path: "pages/guides/setup.md", source: "own" },
    ]);
    expect(await pagesOf("layouts/page")).toEqual([{ route: "/guides/", path: "pages/guides/index.md", source: "default" }]);
    // A generated page: by route, with what generated it (a term's page, or the index of its kind).
    expect(await pagesOf("layouts/tag")).toEqual(["design", "images", "layout"].map(t =>
      ({ route: `/tags/${t}/`, source: "generated", generated: { kind: "tag", term: t } })));
    expect(await pagesOf("layouts/tags")).toEqual([{ route: "/tags/", source: "generated", generated: { kind: "tag" } }]);
    // Not a layout: no pages at all.
    expect(await pagesOf("components/card")).toBeUndefined();
  });
});
