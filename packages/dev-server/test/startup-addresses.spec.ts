// pd dev's startup lines name the addresses to open: the website (with a storefront) and the workbench, on the
// port the server is bound to. `Ready in …` stays the last startup line, as scripts wait for it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { startDevServer } from "@pattern-dump/dev-server";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { freePort } from "./free-ports.js";

const here = dirname(fileURLToPath(import.meta.url));
const testBench = join(here, "../../../test-bench");
const storefrontBench = join(here, "../../../storefront-bench");

const plain = defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
  themes: { dir: "./themes", default: "light", switch: "attribute" },
  assets: { strategy: "central", dir: "./assets" }, scriptsDir: "./src/scripts",
});

let servers: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => { await Promise.all(servers.map(s => s.close())); servers = []; vi.restoreAllMocks(); });

/** The start line and the labelled lines a start prints (`[pd]`, `[site]`, …), through `Ready in …`. */
async function startupLines(...args: Parameters<typeof startDevServer>): Promise<{ lines: string[]; port: number }> {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(" ")); });
  const server = await startDevServer(...args);
  servers.push(server);
  vi.restoreAllMocks();
  const startup = lines.filter(l => /^(\[[a-z]+\]|<pd>) /.test(l));
  return { lines: startup.slice(0, startup.findIndex(l => l.startsWith("[pd] Ready in ")) + 1), port: server.port };
}

describe("pd dev's startup addresses", () => {
  it("with a storefront: the website on its host, the workbench on pd.localhost, at the bound port, before Ready", async () => {
    const config = validateConfig({ ...benchConfig, site: { ...benchConfig.site!, host: "docs.localhost" } }, "test");
    const { lines, port } = await startupLines(config, storefrontBench, { port: 0, wsPort: 0, startLine: true });
    expect(port).toBeGreaterThan(0);
    const at = lines.findIndex(l => l.startsWith("<pd> "));
    expect(lines.slice(at, at + 3)).toEqual([
      `<pd> pattern-dump 0.0.0-dev \u00b7 http://127.0.0.1:${port}`,
      `[site] Website:   http://docs.localhost:${port}/`,
      `[pd] Workbench: http://pd.localhost:${port}/`,
    ]);
    expect(lines.at(-1)).toMatch(/^\[pd\] Ready in \d+ms, \d+ components$/);
  }, 60_000);

  it("says that search works in pd build only: with Pagefind (the repository's), not with search: false", async () => {
    const note = "[site] Search: the index is built by pd build, so the site's search finds nothing in pd dev";
    const on = await startupLines(validateConfig(benchConfig, "storefront-bench"), storefrontBench, { port: 0, wsPort: 0 });
    expect(on.lines).toContain(note);
    const off = validateConfig({ ...benchConfig, site: { ...benchConfig.site!, search: false } }, "test");
    expect((await startupLines(off, storefrontBench, { port: 0, wsPort: 0 })).lines).not.toContain(note);
  }, 60_000);

  it("without a storefront: one workbench line, on localhost", async () => {
    const { lines, port } = await startupLines(plain, testBench, { port: 0, wsPort: 0 });
    expect(lines.filter(l => /\] (Website|Workbench):/.test(l))).toEqual([`[pd] Workbench: http://localhost:${port}/`]);
  }, 60_000);

  it("prints no addresses for a server that is not live (pd build's own)", async () => {
    const { lines } = await startupLines(validateConfig(benchConfig, "storefront-bench"), storefrontBench, { port: 0, wsPort: 0, live: false });
    expect(lines.filter(l => /\] (Website|Workbench):/.test(l))).toEqual([]);
    // No start line: pd build says where its server listens.
    expect(lines.filter(l => /^<pd>|Listening at/.test(l))).toEqual([expect.stringMatching(/^\[pd\] Listening at http:\/\/127\.0\.0\.1:\d+$/)]);
  }, 60_000);

  it("pd dev's start line comes first, before what the start finds, when the port is the one asked for", async () => {
    // Everything printed, on any stream, in order: test-bench's start warns of a handle collision.
    const printed: string[] = [];
    const keep = (...a: unknown[]): void => { printed.push(a.map(String).join(" ")); };
    for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(keep);
    const port = await freePort();
    servers.push(await startDevServer(plain, testBench, { port, wsPort: 0, startLine: true }));
    vi.restoreAllMocks();
    const startup = printed.filter(l => /^(\[[a-z]+\]|<pd>) /.test(l));
    expect(startup[0]).toBe(`<pd> pattern-dump 0.0.0-dev \u00b7 http://127.0.0.1:${port}`);
    expect(startup.filter(l => l.startsWith("<pd> "))).toHaveLength(1);
    expect(startup.some(l => l.startsWith("[components] HANDLE_COLLISION"))).toBe(true);
    expect(startup.at(-1)).toMatch(/^\[pd\] Ready in /);
  }, 60_000);

  it("a live server without pd dev's start line (pd mcp's) says where it listens, with no <pd> line", async () => {
    const { lines } = await startupLines(plain, testBench, { port: 0, wsPort: 0 });
    expect(lines.filter(l => /^<pd>|Listening at/.test(l))).toEqual([expect.stringMatching(/^\[pd\] Listening at http:\/\/127\.0\.0\.1:\d+$/)]);
  }, 60_000);
});
