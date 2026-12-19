// Paths inside Pattern Dump are POSIX on every platform (paths.ts in the contracts): converted where a file is read
// from disk, never later. The server's in-memory state is where a stray `\` would show first, so this fills it
// through the routes the workbench uses, then through a save the watcher handles, and checks that every key and
// every id or path in it uses `/` (server-state.ts, nonPosixKeys). On Linux and macOS this holds trivially; it's
// the Windows CI job that makes it a check.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { startDevServer, type DevServer } from "@pattern-dump/dev-server";
import { pdScratchDir } from "../src/scratch.js";
import { save } from "../../../test-support/save.js";

const config = validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
}), "site");

const FILES: Record<string, string> = {
  "src/patterns/atoms/button/button.hbs": `<button class="button">{{label}}</button>\n`,
  "src/patterns/atoms/button/button.json": `{ "label": "Save" }\n`,
  "src/patterns/atoms/button/button~icon.json": `{ "label": "Icon" }\n`,
  "src/patterns/molecules/search-field/search-field.hbs": `<form class="search-field">{{> molecules-input}}{{> atoms-button label="Go"}}</form>\n`,
  "src/patterns/molecules/search-field/input.hbs": `<input class="input" aria-label="Search">\n`,
  "src/patterns/pages/example/example.hbs": `<main>{{> molecules-search-field}}</main>\n`,
  "src/styles/atoms/button.scss": `.button { color: rebeccapurple; }\n`,
  "src/styles/molecules/search-field.scss": `.search-field { display: flex; }\n`,
};
const IDS = ["atoms/button", "atoms/button~icon", "molecules/search-field", "molecules/search-field/input", "pages/example"];

let tmp = "";
let root = "";
let server: DevServer;
const url = (path: string) => `http://127.0.0.1:${server.port}${path}`;
const text = async (path: string) => { const r = await fetch(url(path)); return { status: r.status, body: await r.text() }; };

beforeAll(async () => {
  // A folder with a space: the form Windows users' home folders often have.
  tmp = await mkdtemp(join(tmpdir(), "pd-posix state-"));
  root = join(tmp, "my system");
  for (const [rel, body] of Object.entries(FILES)) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), body);
  }
  server = await startDevServer(config, root, { port: 0, wsPort: 0 });
}, 30_000);

afterAll(async () => {
  await server?.close();
  if (root) await rm(pdScratchDir(root), { recursive: true, force: true });
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

describe("the dev server's in-memory state is POSIX", () => {
  it("after the workbench's requests: the tree, each component, its preview, the audit", async () => {
    const tree = await text("/api/tree");
    expect(tree.status).toBe(200);
    expect(tree.body).not.toContain("\\\\");
    for (const id of IDS) {
      const detail = await text(`/api/component/${id}`);
      expect(detail.status, `/api/component/${id}: ${detail.body.slice(0, 200)}`).toBe(200);
      expect(JSON.parse(detail.body).id).toBe(id);
    }
    // The includes resolve: the page renders the field, which renders the input and the button.
    const preview = await text("/preview/pages/example/");
    expect(preview.status).toBe(200);
    expect(preview.body).toContain(`class="input"`);
    expect(preview.body).toContain(`class="button"`);
    expect((await text("/api/audit")).status).toBe(200);
    expect(await server.nonPosixKeys()).toEqual([]);
  }, 60_000);

  it("after a save the watcher handles: the edited component is found by its id again", async () => {
    await save(join(root, "src/patterns/atoms/button/button.hbs"), `<button class="button" type="button">{{label}}</button>\n`);
    const deadline = Date.now() + 10_000;
    let source = "";
    while (Date.now() < deadline) {
      const detail = await text("/api/component/atoms/button");
      source = detail.status === 200 ? JSON.stringify(JSON.parse(detail.body).source) : detail.body;
      if (source.includes(`type=\\"button\\"`)) break;
      await new Promise(r => setTimeout(r, 100));
    }
    expect(source).toContain(`type=\\"button\\"`);
    expect((await text("/api/audit")).status).toBe(200);
    expect(await server.nonPosixKeys()).toEqual([]);
  }, 60_000);
});
