// The shipped starter, held to the bar a new project deserves: it scaffolds, boots, renders every
// component without a diagnostic, and audits with ZERO defects. The teaching set shows how Pattern
// Dump works — not what it catches.
//
// Scaffolded INSIDE this package (not the OS tmpdir) so the generated config's import resolves:
// the config is bundled by esbuild from its own location, and here it imports the in-repo
// @pattern-dump/config instead of the not-yet-installed distributable.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { request } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { crc32, deflateSync } from "node:zlib";
import { componentCssUrl, componentUrl, PD_ROUTES, type ComponentDetailResponse, type ComponentTree, type TreeNode } from "@pattern-dump/contracts";
import { loadConfig } from "@pattern-dump/core";
import { runDiagnosticsAudit, startDevServer } from "@pattern-dump/dev-server";
import { applyPlan, readTemplates } from "./files.js";
import { manifestOf } from "./manifest.js";
import { planInit } from "./plan.js";
import { save } from "../../../../test-support/save.js";

const cliDir = fileURLToPath(new URL("../../", import.meta.url));
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
let dir = "";
let bareDir = "";
let siteDir = "";

async function scaffold(examples: boolean, storefront = false): Promise<string> {
  const target = await mkdtemp(join(cliDir, ".test-scaffold-"));
  const templates = await readTemplates(join(cliDir, "templates"));
  const r = planInit(
    templates,
    { name: "starter-check", brand: "Starter Check", examples, storefront, search: storefront, systemTheme: storefront, dependency: "0.0.0" },
    { packageJson: null, exists: () => false },
    "@pattern-dump/config",
  );
  if (!r.ok) throw new Error(r.reason);
  await applyPlan(target, r.plan);
  return target;
}

/** `tsc --noEmit` against the scaffold's own tsconfig — what `npm run typecheck` runs. */
const typecheck = (project: string) =>
  promisify(execFile)(process.execPath, [tsc, "--noEmit", "-p", project]).then(
    () => ({ code: 0, output: "" }),
    (e: { code?: number; stdout?: string }) => ({ code: e.code ?? 1, output: e.stdout ?? "" }),
  );

beforeAll(async () => {
  dir = await scaffold(true);
  bareDir = await scaffold(false);
  siteDir = await scaffold(false, true);
}, 60_000);

afterAll(async () => {
  for (const d of [dir, bareDir, siteDir]) if (d) await rm(d, { recursive: true, force: true });
});

/** A GET on a named host of the server (fetch ignores an overridden Host header). */
/** A PNG of one flat colour, made here: the starter ships no image, so its spec makes the one it needs. */
function flatPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3);
  const chunk = (type: string, data: Buffer) => {
    const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    typed.copy(out, 4);
    out.writeUInt32BE(crc32(typed), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits per channel, RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk("IEND", Buffer.alloc(0))]);
}

const onHost = (port: number, host: string, path: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
  request({ host: "127.0.0.1", port, path, headers: { host: `${host}:${port}` } }, res => {
    let body = "";
    res.setEncoding("utf8");
    res.on("data", d => { body += d; });
    res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
  }).on("error", reject).end();
});

const components = (nodes: TreeNode[]): TreeNode[] =>
  nodes.flatMap(n => [...(n.kind === "component" ? [n] : []), ...components(n.children ?? [])]);

describe("the starter project", () => {
  it("brands the shell with the chosen title", async () => {
    expect(await readFile(join(dir, "pattern-dump.config.ts"), "utf8")).toContain('title: "Starter Check"');
  });

  it("audits with zero static defects, and every component renders", async () => {
    const config = await loadConfig(dir);
    const { graph } = await runDiagnosticsAudit(config, dir);
    expect(graph.occurrences).toEqual([]);
    expect(graph.components.map(c => [c.id, c.render])).toEqual(
      graph.components.map(c => [c.id, "ok"]),
    );
    expect(graph.components.map(c => c.id).sort()).toEqual([
      "atoms/button", "atoms/button~icon", "atoms/button~secondary", "molecules/search-field", "molecules/search-field/input",
      "pages/example",
    ]);
  }, 120_000);

  it("boots, shows the teaching set in order, and every component and variant is diagnostic-free", async () => {
    const config = await loadConfig(dir);
    const server = await startDevServer(config, dir, { port: 0, wsPort: 0 });
    try {
      const get = (p: string) => fetch(`http://127.0.0.1:${server.port}${p}`);
      const tree = await (await get("/api/tree")).json() as ComponentTree;
      expect(tree.roots.map(r => [r.path, r.title, r.hasOverview])).toEqual([
        ["atoms", "Atoms", true], ["molecules", "Molecules", true], ["pages", "Pages", true],
      ]);
      expect(components(tree.roots).find(c => c.path === "molecules/search-field/input")?.visibility).toBe("private");

      for (const [id, variant] of [
        ["atoms/button"], ["atoms/button", "secondary"], ["atoms/button", "icon"],
        ["molecules/search-field"], ["molecules/search-field/input"], ["pages/example"],
      ] as Array<[string, string?]>) {
        const d = await (await get(`/api/component/${id}${variant ? `?variant=${variant}` : ""}`)).json() as ComponentDetailResponse;
        expect(d.diagnostics, `${id}${variant ? `~${variant}` : ""}`).toEqual([]);
      }

      const search = await (await get("/api/component/molecules/search-field")).json() as ComponentDetailResponse;
      expect(search.relationships.uses.sort()).toEqual(["atoms/button", "molecules/search-field/input"]);

      // Behaviour: the search field's script is required by the component, reaches every preview that
      // shows one (the example page includes it), and compiles.
      for (const id of ["molecules/search-field", "pages/example"]) {
        const d = await (await get(`/api/component/${id}`)).json() as ComponentDetailResponse;
        expect(d.document, id).toMatch(/<script type="module" src="\/_pd\/scripts\/search-field\.js[?"]/);
      }
      const script = await get("/_pd/scripts/search-field.js");
      expect(script.status).toBe(200);
      expect(script.headers.get("content-type")).toContain("javascript");
      const js = await script.text();
      expect(js).toContain("form.search-field");
      expect(js).not.toContain("HTMLFormElement>"); // types stripped

      const themes = await (await get("/api/themes")).json() as Array<{ name: string; tokens?: Record<string, string | null> }>;
      expect(themes.map(t => t.name).sort()).toEqual(["dark", "light"]);
      for (const t of themes) expect(Object.values(t.tokens ?? {}).every(v => v !== null), t.name).toBe(true);
    } finally {
      await server.close();
    }
  }, 120_000);

  it("type-checks with its own tsconfig", async () => {
    expect(await typecheck(dir)).toEqual({ code: 0, output: "" });
  }, 60_000);

  it("type-checks without the examples too (src/scripts is never empty)", async () => {
    expect(await typecheck(bareDir)).toEqual({ code: 0, output: "" });
  }, 60_000);
});

// A design system init makes is a pattern package: its package.json's patternDump field names the folders of the config
// it writes. Loading the config applies the field (a folder named in both must be the same, or loading fails), and the
// field names exactly the config's folders.
describe("the starter project's patternDump field", () => {
  it("names the config's folders, with and without the examples and the website", async () => {
    for (const project of [dir, bareDir, siteDir]) {
      const pkg = JSON.parse(await readFile(join(project, "package.json"), "utf8")) as { patternDump?: unknown };
      expect(pkg.patternDump, project).toBeDefined();
      expect(manifestOf(await loadConfig(project)), project).toEqual(pkg.patternDump);
    }
  });
});

describe("the starter project with a website (--with-site, no examples)", () => {
  it("has a config that validates: a same-host workbench at /workbench/, built for that path", async () => {
    const config = await loadConfig(siteDir);
    // lang written out, though it is the default: it decides how dates are written, so it is where people look.
    expect(config.site).toMatchObject({ pagesDir: "./pages", outDir: "./site", workbenchUrl: "/workbench/", lang: "en",
      globals: { title: "Starter Check", footer: "Made with Pattern Dump." } });
    expect(config.build?.basePath).toBe("/workbench/");
  });

  it("audits with zero static defects, and its skin and component render", async () => {
    const config = await loadConfig(siteDir);
    const { graph } = await runDiagnosticsAudit(config, siteDir);
    expect(graph.occurrences).toEqual([]);
    expect(graph.components.map(c => [c.id, c.render]).sort()).toEqual(
      [["components/compact-card", "ok"], ["components/feature-card", "ok"], ["components/grid-card", "ok"], ["components/listing-card", "ok"], ["components/note", "ok"], ["components/note~warning", "ok"], ["components/search", "ok"], ["components/toc", "ok"],
        ["layouts/article", "ok"], ["layouts/categories", "ok"], ["layouts/category", "ok"], ["layouts/component", "ok"], ["layouts/components", "ok"], ["layouts/doc", "ok"], ["layouts/home", "ok"], ["layouts/listing", "ok"], ["layouts/page", "ok"],
        ["layouts/tag", "ok"], ["layouts/tags", "ok"], ["partials/document", "ok"], ["partials/head", "ok"], ["partials/pagination", "ok"],
        ["partials/term-index", "ok"], ["partials/term-listing", "ok"], ["views/compact", "ok"], ["views/featured", "ok"], ["views/grid", "ok"], ["views/list", "ok"]]);
  }, 120_000);

  // The tag and category layouts share their markup through two partials, so the flattening pass, which pd dev runs
  // at start, finds no copies in the starter's own files (DIA-034, CLI-116).
  it("starts without a FLATTENED warning about its own layouts", async () => {
    const config = await loadConfig(siteDir);
    const warn = vi.spyOn(console, "warn");
    const server = await startDevServer(config, siteDir, { port: 0, wsPort: 0 });
    try {
      expect(warn.mock.calls.map(c => c.map(String).join(" ")).filter(l => l.includes("FLATTENED"))).toEqual([]);
    } finally {
      warn.mockRestore();
      await server.close();
    }
  }, 60_000);

  it("serves the website: the home page with its placed note, the about page, the 404 page and robots.txt", async () => {
    const config = await loadConfig(siteDir);
    const server = await startDevServer(config, siteDir, { port: 0, wsPort: 0 });
    try {
      const home = await onHost(server.port, "live.localhost", "/");
      expect(home.status).toBe(200);
      expect(home.body).toContain("<title>Home · Starter Check</title>");
      expect(home.body).toContain(`<aside class="note note-tip" role="note">`);
      expect(home.body).toContain(`<iframe src="/preview/components/note/"`);
      expect(home.body).toContain(`<a rel="next" href="/about/">Next: About</a>`);
      // The latest articles: a query of the home layout (articles, newest first, three), in the list view.
      expect(home.body).toMatch(/<h2 id="home-latest-title">Latest articles<\/h2>\s*<ul class="view-list" role="list">\s*<li>\s*<article class="listing-card">\s*<h2 class="listing-card-title"><a href="\/articles\/related\/">Related articles<\/a><\/h2>/);
      expect([...home.body.matchAll(/<h2 class="listing-card-title"><a href="([^"]+)"/g)].map(m => m[1])).toEqual(["/articles/related/", "/articles/hello/"]);
      expect((await onHost(server.port, "live.localhost", "/about/")).status).toBe(200);
      // The articles collection: its listing names the example article with its date, and the article shows its tags.
      const articles = await onHost(server.port, "live.localhost", "/articles/");
      expect(articles.status).toBe(200);
      // Shown through the list view its index.md names: one listing card per page, and the view's and card's styles.
      expect(articles.body).toMatch(/<ul class="view-list" role="list">\s*<li>\s*<article class="listing-card">\s*<h2 class="listing-card-title"><a href="\/articles\/related\/">Related articles<\/a><\/h2>\s*<p class="listing-card-date"><time datetime="2026-11-15">November 15, 2026<\/time><\/p>/);
      expect(articles.body).toContain(`<a href="/articles/hello/">Hello, articles</a></h2>\n  <p class="listing-card-date"><time datetime="2026-11-14">November 14, 2026</time></p>`);
      expect(articles.body).toContain(`href="${componentCssUrl("views/list").replace(/\.css$/, "")}`);
      expect(articles.body).toContain(`href="${componentCssUrl("components/listing-card").replace(/\.css$/, "")}`);
      const hello = await onHost(server.port, "live.localhost", "/articles/hello/");
      expect(hello.status).toBe(200);
      // Its date as text for readers, the day in the machine-readable datetime.
      expect(hello.body).toContain(`<div class="page-meta"><time datetime="2026-11-14">November 14, 2026</time>`);
      // Each tag by its label, linked to its tag page.
      expect(hello.body).toContain(`<ul class="page-tags" aria-label="Tags"><li><a href="/tags/getting-started/">getting-started</a></li><li><a href="/tags/notes/">notes</a></li></ul>`);
      // The tag and category pages, and their indexes, through the starter's plain layouts.
      // Regions: the doc layout's sidebar. About asks for the derived table of contents; the guide lists its own links
      // and places a note there; the search page has neither, so it has no sidebar.
      const about = await onHost(server.port, "live.localhost", "/about/");
      expect(about.body).toContain(`<body data-pd-regions="sidebar">`);
      expect(about.body).toMatch(/<div class="doc-sidebar"><nav class="toc" aria-label="On this page">\s*<ul class="toc-list">\s*<li class="toc-level-2"><a href="#what-is-where">What is where<\/a><\/li>\s*<li class="toc-level-2"><a href="#settings">Settings<\/a><\/li>/);
      const guide = await onHost(server.port, "live.localhost", "/guide/");
      expect(guide.status).toBe(200);
      expect([...guide.body.matchAll(/<li class="toc-level-(\d)"><a href="([^"]+)">/g)].map(m => `${m[1]} ${m[2]}`))
        .toEqual(["2 #write-a-page", "2 #place-a-component", "3 #in-the-sidebar", "2 /about/"]);
      expect(guide.body).toMatch(/<div class="doc-sidebar"><nav class="toc"[\s\S]*<\/nav>\s*<aside class="note"[^>]*>[\s\S]*This note is in the sidebar/);
      expect(guide.body).not.toMatch(/<div class="page-body">[\s\S]*This note is in the sidebar[\s\S]*<\/article>/);
      // The search page: the search component, its script, and a link to it in the navigation.
      const search = await onHost(server.port, "live.localhost", "/search/");
      expect(search.status).toBe(200);
      expect(search.body).toContain(`<body data-pd-regions="">`);
      expect(search.body).not.toContain(`class="doc-sidebar"`);
      expect(search.body).toMatch(/<search class="search" data-search data-search-per-page="20">\s*<form class="search-form" method="get">\s*<label class="search-label" for="search-input">Search this site<\/label>/);
      expect(search.body).toMatch(/<script type="module" src="\/_pd\/scripts\/site-search\.js[^"]*"><\/script>/);
      // Twenty results at a time; Show more, hidden until there are more (site-search.ts).
      expect(search.body).toContain(`<button class="search-more" type="button" data-search-more hidden>Show more</button>`);
      expect(home.body).toContain(`<a href="/search/">Search</a>`);
      const notes = await onHost(server.port, "live.localhost", "/tags/notes/");
      expect(notes.status).toBe(200);
      expect(notes.body).toContain(`<h1 class="term-title">notes</h1>`);
      expect([...notes.body.matchAll(/<h2 class="listing-card-title"><a href="([^"]+)"/g)].map(m => m[1])).toEqual(["/articles/related/", "/articles/hello/"]);
      const tags = await onHost(server.port, "live.localhost", "/tags/");
      expect(tags.body).toContain(`<li><a href="/tags/getting-started/">getting-started</a> (1)</li>`);
      expect(tags.body).toContain(`<li><a href="/tags/notes/">notes</a> (2)</li>`);
      const category = await onHost(server.port, "live.localhost", "/categories/notes/");
      expect(category.status).toBe(200);
      expect(category.body).toContain(`<h1 class="term-title">Notes</h1>`);
      expect(category.body).toContain(`<p class="term-description">Short articles about this site</p>`);
      expect((await onHost(server.port, "live.localhost", "/categories/")).body).toContain(`<li><a href="/categories/notes/">Notes</a> (2)</li>`);
      // Its related articles: the article layout's query (the same folder, by relevance, three), in the compact view.
      expect(hello.body).toMatch(/<h2 id="article-related-title">Related articles<\/h2>\s*<ul class="view-compact" role="list">\s*<li><p class="compact-card"><a href="\/articles\/related\/">Related articles<\/a> <time class="compact-card-date" datetime="2026-11-15">/);
      expect(hello.body).toContain(`href="${componentCssUrl("views/compact").replace(/\.css$/, "")}`);
      const missing = await onHost(server.port, "live.localhost", "/no-such-page/");
      expect(missing.status).toBe(404);
      expect(missing.body).toContain("Page not found");
      expect((await onHost(server.port, "live.localhost", "/robots.txt")).body)
        .toBe("User-agent: *\nDisallow: /preview/\nDisallow: /workbench/preview/\n");
      expect((await onHost(server.port, "pd.localhost", "/components/note")).status).toBe(200);
      // The skin's page furniture is the skin's partial's, never the base layer every example links.
      expect((await onHost(server.port, "pd.localhost", "/_pd/base.css")).body).not.toContain(".page-title");
      expect((await onHost(server.port, "pd.localhost", componentCssUrl("partials/document"))).body).toContain(".page-title");
      // One root that is skin and design system at once: an example keeps its base and tokens, never the page's styles.
      const preview = (await onHost(server.port, "pd.localhost", "/preview/components/note")).body;
      expect(preview).toMatch(/<link rel="stylesheet" href="\/_pd\/base\.css[^"]*">/);
      expect(preview).not.toContain(componentCssUrl("partials/document").replace(/\.css$/, ""));
    } finally {
      await server.close();
    }
  }, 120_000);

  it("documents and previews each view and card in the workbench, diagnostic-free", async () => {
    const config = await loadConfig(siteDir);
    const server = await startDevServer(config, siteDir, { port: 0, wsPort: 0 });
    try {
      for (const id of ["layouts/article", "layouts/home", "views/list", "views/grid", "views/featured", "views/compact", "components/listing-card", "components/grid-card", "components/feature-card", "components/compact-card"]) {
        const d = await (await fetch(`http://127.0.0.1:${server.port}/api/component/${id}`)).json() as ComponentDetailResponse;
        expect(d.diagnostics, id).toEqual([]);
        expect(d.doc, id).toBeTruthy();
      }
    } finally {
      await server.close();
    }
  }, 120_000);

  it("checks each article against the view's card: the grid view reports the article without an image", async () => {
    const index = join(siteDir, "pages", "articles", "index.md");
    const before = await readFile(index, "utf8");
    const config = await loadConfig(siteDir);
    const server = await startDevServer(config, siteDir, { port: 0, wsPort: 0 });
    try {
      await save(index, before.replace("layout: listing\n", "layout: listing\nview: grid\n"));
      const page = await onHost(server.port, "live.localhost", "/articles/");
      expect(page.status).toBe(500);
      expect(page.body).toContain(`articles/index.md: articles/hello.md has no image, which the card of view "grid" (components/grid-card) requires`);
      expect(page.body).toContain(`articles/index.md: articles/related.md has no image, which the card of view "grid" (components/grid-card) requires`);
    } finally {
      await save(index, before);
      await server.close();
    }
  }, 120_000);

  it("type-checks with its own tsconfig", async () => {
    expect(await typecheck(siteDir)).toEqual({ code: 0, output: "" });
  }, 60_000);

  it("writes a photo in a page's prose with its variants, in the slot the starter's layout declares", async () => {
    await save(join(siteDir, "assets", "images", "flat.png"), flatPng(1600, 1000, [40, 90, 160]));
    await save(join(siteDir, "pages", "photo.md"), `---\ntitle: Photo\norder: 99\n---\n\n![A flat blue field](/assets/images/flat.png)\n`);
    const config = await loadConfig(siteDir);
    const server = await startDevServer(config, siteDir, { port: 0, wsPort: 0 });
    try {
      const page = await onHost(server.port, "live.localhost", "/photo/");
      expect(page.status).toBe(200);
      const img = /<img [^>]*>/.exec(page.body)?.[0] ?? "";
      expect(img).toContain(`sizes="auto, (min-width: 44rem) 42rem, calc(100vw - 2rem)"`);
      expect(img).toContain(`width="1344" height="840" alt="A flat blue field" loading="lazy" decoding="async"`);
      const srcset = /srcset="([^"]+)"/.exec(img)![1]!.split(",").map(c => c.trim().split(/\s+/));
      expect(srcset.map(([, w]) => w)).toEqual(["480w", "672w", "1344w"]);
      for (const [url] of srcset) expect((await onHost(server.port, "live.localhost", url!)).status, url).toBe(200);
    } finally {
      await server.close();
    }
  }, 120_000);
});

// The README's "Try breaking it" step, done as it says on a running server: the page then shows the
// problem with its place in the file, and comes back by itself once the value is saved back.
describe("the starter project with the examples and a website (what --with-site -y writes)", () => {
  let both = "";
  beforeAll(async () => { both = await scaffold(true, true); }, 60_000);
  afterAll(async () => { if (both) await rm(both, { recursive: true, force: true }); });

  it("no page borrows a class from the examples, and no component a style", async () => {
    const config = await loadConfig(both);
    const notes: string[] = [];
    const server = await startDevServer(config, both, { port: 0, wsPort: 0, onStorefrontNote: n => { notes.push(n); } });
    try {
      const pages = JSON.parse((await onHost(server.port, "live.localhost", PD_ROUTES.pages)).body) as { pages: { route: string }[] };
      expect(pages.pages.length).toBeGreaterThan(3);
      for (const { route } of pages.pages) expect((await onHost(server.port, "live.localhost", route)).status, route).toBe(200);
      expect(notes.filter(n => n.includes("uses class"))).toEqual([]);
      const tree = await (await fetch(`http://127.0.0.1:${server.port}${PD_ROUTES.tree}`)).json() as ComponentTree;
      for (const c of components(tree.roots)) {
        const detail = await (await fetch(`http://127.0.0.1:${server.port}${componentUrl(c.path)}`)).json() as ComponentDetailResponse;
        expect(detail.diagnostics.filter(d => d.kind === "STYLE_BORROWED"), c.path).toEqual([]);
      }
    } finally {
      await server.close();
    }
  }, 120_000);
});

describe("the website starter's README step: break a pd- tag, then fix it", () => {
  it("shows the problem on the page with file, line and column, then the note again", async () => {
    const readme = await readFile(join(cliDir, "templates", "storefront-fills", "readme.md"), "utf8");
    const step = /change `tone="(\w+)"` to `tone="(\w+)"`/.exec(readme.replace(/\s+/g, " "));
    expect(step, "the README names the value to change and the one to try").not.toBeNull();
    const [, good, bad] = step!;
    const target = await scaffold(false, true);
    try {
      const file = join(target, "pages", "index.md");
      const page = await readFile(file, "utf8");
      const lines = page.split("\n");
      const at = lines.findIndex(l => l.startsWith("<pd-components-note ") && l.includes(`tone="${good}"`));
      expect(at, `the home page places the note with tone="${good}"`).toBeGreaterThanOrEqual(0);
      const where = `index.md:${at + 1}:${lines[at].indexOf("tone=") + 1}`;

      const server = await startDevServer(await loadConfig(target), target, { port: 0, wsPort: 0 });
      try {
        const home = () => onHost(server.port, "live.localhost", "/");
        expect((await home()).body).toContain(`<aside class="note note-${good}" role="note">`);
        lines[at] = lines[at].replace(`tone="${good}"`, `tone="${bad}"`);
        await save(file, lines.join("\n"));
        await expect.poll(async () => (await home()).body, { timeout: 10_000 })
          .toContain(`${where}: &lt;pd-components-note&gt;.tone must be one of "tip", "warning" (got "${bad}")`);
        await save(file, page);
        await expect.poll(async () => (await home()).body, { timeout: 10_000 })
          .toContain(`<aside class="note note-${good}" role="note">`);
      } finally {
        await server.close();
      }
    } finally {
      await rm(target, { recursive: true, force: true });
    }
  }, 60_000);
});
