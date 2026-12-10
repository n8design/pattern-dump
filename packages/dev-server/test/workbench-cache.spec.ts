// pd dev serves the workbench's own files at one address for every version of Pattern Dump, so it answers them with
// Cache-Control: no-cache: a browser asks again on each load and never runs a script kept from an earlier version
// with the stylesheet of this one. A static build links them with their content hash instead (static-build.spec.ts).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { startDevServer } from "@pattern-dump/dev-server";
import { defineConfig } from "@pattern-dump/config";
import { PD_ROUTES } from "@pattern-dump/contracts";

const here      = dirname(fileURLToPath(import.meta.url));
const testBench = join(here, "../../../test-bench");

const config = defineConfig({
  sourceDir:   "./src",
  patternsDir: "./src/patterns",
  outDir:      "./dist",
  styles:      { strategy: "parallel", dir: "./src/styles" },
  themes:      { dir: "./themes", default: "light", switch: "attribute" },
  assets:      { strategy: "central", dir: "./assets" },
  scriptsDir:  "./src/scripts",
});

describe("pd dev — the workbench's own files are never kept by a browser", () => {
  let server: { port: number; close: () => Promise<void> };
  const get = (path: string) => fetch(`http://127.0.0.1:${server.port}${path}`, { headers: { accept: "text/html" } });

  beforeAll(async () => {
    server = await startDevServer(config, testBench, { port: 0, wsPort: 0 });
  }, 60_000);
  afterAll(async () => { await server?.close(); });

  const FILES = ["/", "/atoms/button", PD_ROUTES.mainJs, PD_ROUTES.mainCss, PD_ROUTES.codeCss, PD_ROUTES.shikiCss,
    PD_ROUTES.axeCore, PD_ROUTES.ruleTiers];

  it("the shell page and its script, stylesheets, axe-core and rule tiers say no-cache, with an ETag", async () => {
    for (const path of FILES) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      // no-cache, not no-store: a browser keeps the file and asks whether it changed.
      expect(res.headers.get("cache-control"), path).toBe("no-cache");
      expect(res.headers.get("etag"), path).toMatch(/^"[0-9a-f]{10}"$/);
    }
  });

  it("an unchanged file is a 304 with no body; another ETag gets the file", async () => {
    for (const path of FILES) {
      const etag = (await get(path)).headers.get("etag")!;
      const again = await fetch(`http://127.0.0.1:${server.port}${path}`, { headers: { accept: "text/html", "if-none-match": etag } });
      expect(again.status, path).toBe(304);
      expect(await again.text(), path).toBe("");
      expect(again.headers.get("etag"), path).toBe(etag);
      const stale = await fetch(`http://127.0.0.1:${server.port}${path}`, { headers: { accept: "text/html", "if-none-match": `"0000000000"` } });
      expect(stale.status, path).toBe(200);
    }
  });

  it("the shell links its files without a stamp: no-cache keeps them current", async () => {
    const html = await (await get("/")).text();
    expect(html).toContain(`src="${PD_ROUTES.mainJs}"`);
    expect(html).toContain(`href="${PD_ROUTES.mainCss}"`);
  });
});
