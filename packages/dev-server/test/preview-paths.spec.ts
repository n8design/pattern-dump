// One address for every preview, in pd dev and in pd build (FEAT-PREVIEW-URLS-1.0): `/preview/<id>/` for a component,
// `/preview/<id>~<variant>/` for a variant. The built preview is that folder's index.html, so a static host serves it
// with no rewrite rule; here the built output is served by a plain file server that knows nothing but "a path ending
// in / is its folder's index.html". The parameter contract: `theme=` renders that theme in pd dev (an unknown name, the
// default), and a parameter Pattern Dump doesn't know changes nothing, in pd dev or on a built file.
//
// The same bytes from dev and build hold without a base path only: under one, a built preview gets a noindex tag and
// every root-relative reference gets the path in front, on purpose (base-path.ts), so the build here has none.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@pattern-dump/config";
import { save } from "../../../test-support/save.js";
import { previewUrl, type ProjectGraphJson } from "@pattern-dump/contracts";
import { buildStaticSite, startDevServer, type DevServer } from "@pattern-dump/dev-server";

const testBench = fileURLToPath(new URL("../../../test-bench/", import.meta.url));
const config = defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
  themes: { dir: "./themes", default: "light", switch: "attribute" },
  assets: { strategy: "central", dir: "./assets" },
  scriptsDir: "./src/scripts",
  helpers: "./src/helpers",
  dataDir: "./src/_data",
  packages: ["pd-fixture-ui"],
});
// test-bench's deliberately broken template renders nothing, in dev or build.
const BROKEN = "atoms/broken-template";

let tmp = "";
let dev: DevServer;
let files: Server;
let filesPort = 0;
let ids: string[] = [];

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-preview-paths-"));
  const out = join(tmp, "out");
  await buildStaticSite(config, testBench, { outDir: out, pdVersion: "0.0.0-test", audit: false });
  // A plain static host: a file by its path, a path ending in / as its folder's index.html, nothing else.
  files = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    const file = normalize(join(out, path.endsWith("/") ? `${path}index.html` : path));
    if (!file.startsWith(out)) { res.writeHead(403).end(); return; }
    readFile(file).then(b => { res.writeHead(200, { "content-type": "text/html" }).end(b); }, () => { res.writeHead(404).end(); });
  });
  await new Promise<void>(r => files.listen(0, "127.0.0.1", r));
  filesPort = (files.address() as { port: number }).port;
  dev = await startDevServer(config, testBench, { port: 0, wsPort: 0, live: false });
  const graph = await (await fetch(`http://127.0.0.1:${dev.port}/api/graph`)).json() as ProjectGraphJson;
  // Node ids carry their kind ("component:atoms/chip", "variant:atoms/chip~danger"); the preview path is the id after it.
  ids = graph.nodes.filter(n => n.kind === "component" || n.kind === "variant").map(n => n.id.slice(n.id.indexOf(":") + 1))
    .filter(id => id !== BROKEN);
}, 180_000);

afterAll(async () => {
  await dev?.close();
  await new Promise<void>(r => files ? files.close(() => r()) : r());
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

const get = async (port: number, path: string): Promise<{ status: number; text: string }> => {
  const res = await fetch(`http://127.0.0.1:${port}${path}`);
  return { status: res.status, text: await res.text() };
};

describe("one preview path in pd dev and pd build", () => {
  it("every component and variant of the graph: 200 at /preview/<id>/ from pd dev and from the built files, the same bytes", async () => {
    expect(ids.some(id => id.includes("~"))).toBe(true);
    const wrong: string[] = [];
    for (const id of ids) {
      const live = await get(dev.port, `/preview/${id}/`);
      const built = await get(filesPort, `/preview/${id}/`);
      if (live.status !== 200 || built.status !== 200) wrong.push(`${id}: dev ${live.status}, build ${built.status}`);
      else if (live.text !== built.text) wrong.push(`${id}: dev and build differ`);
    }
    expect(wrong).toEqual([]);
  }, 180_000);

  it("pd dev answers without the slash too, the same document", async () => {
    for (const id of ["atoms/button", "atoms/chip~danger"]) {
      expect((await get(dev.port, `/preview/${id}`)).text).toBe((await get(dev.port, `/preview/${id}/`)).text);
    }
  });

  it("the document names what the path names: data-component-id is the variant's own id, as the graph's node", async () => {
    expect((await get(dev.port, "/preview/atoms/chip~danger/")).text).toContain('data-component-id="atoms/chip~danger"');
    expect((await get(filesPort, "/preview/atoms/chip~danger/")).text).toContain('data-component-id="atoms/chip~danger"');
    expect((await get(dev.port, "/preview/atoms/chip/?variant=danger")).text).toContain('data-component-id="atoms/chip~danger"');
  });
});

describe("the parameter contract", () => {
  it("pd dev: ?theme=<name> renders that theme, an unknown name the default", async () => {
    expect((await get(dev.port, "/preview/atoms/chip~danger/?theme=teams-dark")).text).toMatch(/<body[^>]* data-theme="teams-dark"/);
    expect((await get(dev.port, "/preview/atoms/chip~danger/?theme=no-such-theme")).text).toMatch(/<body[^>]* data-theme="light"/);
  });

  it("a parameter Pattern Dump doesn't know changes nothing, in pd dev and on a built file", async () => {
    for (const port of [dev.port, filesPort]) {
      const plain = await get(port, "/preview/atoms/chip~danger/");
      expect(plain.status).toBe(200);
      expect((await get(port, "/preview/atoms/chip~danger/?foo=1&scheme=dark")).text).toBe(plain.text);
    }
  });
});

// A variant's name is its file name after `~`, which may hold a space or a character a URL encodes (review 1).
describe("a variant whose name a URL encodes", () => {
  it("pd dev serves it at previewUrl's address, and the build writes it where a static host decodes that to", async () => {
    const root = join(tmp, "encoded");
    for (const [rel, text] of Object.entries({
      "src/styles/.keep": "", "src/patterns/atoms/chip/chip.hbs": "<span>{{label}}</span>\n",
      "src/patterns/atoms/chip/chip.json": '{"label":"base"}', "src/patterns/atoms/chip/chip~with space.json": '{"label":"spaced"}',
    })) await save(join(root, rel), text);
    const cfg = defineConfig({ sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", styles: { dir: "./src/styles" } });
    const out = join(root, "out");
    await buildStaticSite(cfg, root, { outDir: out, pdVersion: "0.0.0-test", audit: false });
    const built = await readFile(join(out, "preview", "atoms", "chip~with space", "index.html"), "utf8");
    const server = await startDevServer(cfg, root, { port: 0, wsPort: 0, live: false });
    try {
      const live = await get(server.port, previewUrl("atoms/chip", "with space"));
      expect(live.status).toBe(200);
      expect(live.text).toContain("spaced");
      expect(live.text).toContain('data-component-id="atoms/chip~with space"');
      expect(live.text).toBe(built);
    } finally { await server.close(); }
  }, 120_000);
});

describe("pd dev's ?variant= alias", () => {
  it("is ignored on a variant's own path: the path names the preview", async () => {
    expect((await get(dev.port, "/preview/atoms/chip~danger/?variant=save")).text).toBe((await get(dev.port, "/preview/atoms/chip~danger/")).text);
  });
});

