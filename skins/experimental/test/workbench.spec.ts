// The experimental skin — its layouts and partials, from its pattern package — and the component the
// demo's pages embed are ordinary patterns: the workbench lists each one, documents it, and renders a
// preview with real content from its sample data. Read from the demo as committed, with its own config.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { parse } from "node-html-parser";
import { validateConfig } from "@pattern-dump/config";
import { componentUrl, previewUrl, type ComponentDetailResponse, type ComponentTree, type TreeNode } from "@pattern-dump/contracts";
import { startDevServer, type DevServer } from "@pattern-dump/dev-server";
import benchConfig from "../demo/pattern-dump.config.js";

const bench = fileURLToPath(new URL("../demo/", import.meta.url));

let server: DevServer;
let origin = "";

beforeAll(async () => {
  server = await startDevServer(validateConfig(benchConfig, "skin-experimental demo"), bench, { port: 0, live: false });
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
  ["layouts/home", "Home", "The front page — the hero with the site's name, the marquee of its sections, the page's body, and a chapter row for each section.", "full",
    ["Storefront bench", "A small website rendered from markdown", "The home page: the hero", "Guides", "Setup", "About"]],
  ["partials/rows", "Rows", "Chapter rows for a part of the site, built from the navigation.", "centered",
    ["Setup", "How the bench is put together.", "Writing pages"]],
  ["partials/document", "Document", "The frame every layout fills — header, navigation, the page's content, footer.", "centered",
    ["Storefront bench", "Guides", "Built with Pattern Dump from the storefront bench."]],
  ["partials/header", "Header", "The site title with its year, the sections, and the tagline, in one row of labels.", "centered",
    ["Storefront bench", "©2026", "(01) Guides", "(02) About", "A website written in markdown"]],
  ["partials/nav", "Nav", "The site's sections, numbered from 01, with the current one marked by aria-current.", "centered",
    ["(01) Guides", "(02) About"]],
  ["partials/marquee", "Marquee", "A band in the accent that scrolls a page's section headings, or the site's sections on the home page.", "centered",
    ["Pages", "Layouts", "Components"]],
  ["partials/footer", "Footer", "The next chapter, as a giant outlined link, then the line at the bottom of every page.", "centered",
    ["Next chapter", "About", "Built with Pattern Dump from the storefront bench."]],
  ["components/callout", "Callout", "A short note set apart from the text around it.", "centered",
    ["Good to know", "A callout sets a short note apart"]],
];

describe("the skin in the demo's workbench", () => {
  it("lists the skin's layouts and partials and the embedded component, and nothing else", async () => {
    const tree = await (await fetch(origin + "/api/tree")).json() as ComponentTree;
    const ids: string[] = [];
    const walk = (nodes: TreeNode[]): void => nodes.forEach(n => { if (n.kind === "component") ids.push(n.path); walk(n.children ?? []); });
    walk(tree.roots);
    expect(ids.sort()).toEqual(SKIN.map(([id]) => id).sort());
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

  it("renders the callout's warning variant from its own data", async () => {
    const p = await preview("components/callout~warning");
    expect(p.status).toBe(200);
    expect(p.text).toContain("Careful");
    expect(p.text).toContain("A warning callout marks something that can go wrong.");
  });
});
