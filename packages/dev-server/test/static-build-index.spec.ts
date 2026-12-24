// build.index: false keeps a workbench out of search engines without a site: every HTML file pd build writes for it
// says noindex (shell pages, previews, and the source views, which have no head of their own), and its robots.txt
// disallows everything under the base path. pd dev's robots.txt says the same. By default, only the previews are out.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { PD_ROUTES } from "@pattern-dump/contracts";
import { buildStaticSite, startDevServer } from "@pattern-dump/dev-server";
import { save } from "../../../test-support/save.js";

let root = "";
const config = (build: PatternDumpConfig["build"] = {}): PatternDumpConfig => defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" }, build,
});
const htmlFiles = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true })).map(String).filter(f => f.endsWith(".html")).sort();
const NOINDEX = `<meta name="robots" content="noindex">`;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-build-index-"));
  for (const [rel, body] of Object.entries({
    "src/patterns/atoms/button/button.hbs": `<button class="button">{{label}}</button>\n`,
    "src/patterns/atoms/button/button.json": `{ "label": "Go" }\n`,
  })) await save(join(root, rel), body);
});
afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

describe("build.index", () => {
  it("false: every HTML file of the workbench says noindex, and robots.txt keeps out the whole base path", async () => {
    const out = join(root, "out-noindex");
    const report = await buildStaticSite(config({ index: false }), root, { outDir: out, basePath: "/ui/", pdVersion: "0.0.0-test", audit: false });
    const files = await htmlFiles(out);
    // Shell pages, a preview, and the source views (rendered markup and data, without a head).
    expect(files).toContain("index.html");
    expect(files.some(f => f.startsWith("preview/"))).toBe(true);
    const sources = files.filter(f => f.startsWith("source/"));
    expect(sources.length).toBeGreaterThan(0);
    for (const f of files) expect(await readFile(join(out, f), "utf8"), f).toContain(NOINDEX);
    // A source view gets the tag first, where a parser puts it in the head it makes; its <pre> stays as it was.
    for (const f of sources) {
      const html = await readFile(join(out, f), "utf8");
      expect(html.startsWith(NOINDEX), f).toBe(true);
      expect(html.split(NOINDEX).length, f).toBe(2);
      expect(html, f).toContain("<pre");
    }
    expect(await readFile(join(out, "robots.txt"), "utf8")).toBe("User-agent: *\nDisallow: /ui/\n");
    expect(report.notes).toContain("robots.txt is written to the workbench's root, but crawlers read it only at a host's root: "
      + "with the base path /ui/, every HTML file carries a robots noindex tag instead; where you can, also add its rule "
      + "(Disallow: /ui/) to the robots.txt the host serves at /");
  }, 120_000);

  it("by default: the shell pages carry no noindex, the source views do, and robots.txt keeps out the previews only", async () => {
    const out = join(root, "out-index");
    await buildStaticSite(config(), root, { outDir: out, pdVersion: "0.0.0-test", audit: false });
    expect(await readFile(join(out, "index.html"), "utf8")).not.toContain(NOINDEX);
    // A source view is a fragment the workbench shows, never a page for a search result: the tag on its first line.
    // Not in robots.txt, which would keep crawlers from ever reading it.
    const sources = (await htmlFiles(out)).filter(f => f.startsWith("source/"));
    expect(sources.length).toBeGreaterThan(0);
    for (const f of sources) {
      const html = await readFile(join(out, f), "utf8");
      expect(html.startsWith(`${NOINDEX}\n`), f).toBe(true);
      expect(html.split(NOINDEX).length, f).toBe(2);
    }
    expect(await readFile(join(out, "robots.txt"), "utf8")).toBe("User-agent: *\nDisallow: /preview/\n");
  }, 120_000);

  it("pd dev's robots.txt follows it", async () => {
    for (const [build, expected] of [[{ index: false }, "Disallow: /\n"], [{}, "Disallow: /preview/\n"]] as const) {
      const server = await startDevServer(config(build), root, { port: 0, wsPort: 0 });
      try {
        expect(await (await fetch(`http://127.0.0.1:${server.port}${PD_ROUTES.robots}`)).text()).toBe(`User-agent: *\n${expected}`);
      } finally { await server.close(); }
    }
  }, 120_000);
});
