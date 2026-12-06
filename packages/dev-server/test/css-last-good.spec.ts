// After a save that breaks a stylesheet, a reload keeps the last good CSS and still shows the error (#166). The save
// drops the style data, so the reload's request builds it again from disk: an entry that fails to compile is built
// from its last good compile, and the page that connects is told the stylesheet is broken until it compiles. Two
// layouts: a stylesheet per component, and one entry bundle for every component.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import WebSocket from "ws";
import { defineConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { Bench, closeAll } from "./watch-harness.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-css-last-good-")); });
afterAll(async () => {
  await closeAll();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

/** A server on `files`, with the workbench open on atoms/btn unless `open` is null (a step then asks for nothing
 *  after its save, so no full build runs until the test asks). */
async function bench(name: string, files: Array<[string, string]>, config: PatternDumpConfig, open: string | null = "atoms/btn"): Promise<Bench> {
  const root = join(tmp, name);
  for (const [rel, text] of files) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  const b = new Bench(root, open);
  await b.start(config);
  return b;
}

/** A reload of the workbench on `id`: its detail (which builds the style data a save dropped), then its stylesheet. */
async function reload(b: Bench, id: string): Promise<string> {
  const detail = await fetch(`${b.origin}/api/component/${id}`);
  expect(detail.status).toBe(200);
  return (await fetch(`${b.origin}/_pd/components/${id}.css`)).text();
}

/** The messages a page that connects now is sent after hello: read up to the pong of a ping sent once open, which
 *  the server can only answer after the frames it sent on connecting. */
function standing(b: Bench): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${b.wsPort}`);
    const got: string[] = [];
    ws.on("message", d => { got.push(String(d)); });
    ws.once("open", () => ws.ping());
    ws.once("pong", () => { ws.close(); resolve(got.filter(m => !m.startsWith('{"type":"hello"'))); });
    ws.once("error", reject);
  });
}
const scssErrors = (messages: string[]): string[] => messages.filter(m => m.includes('"type":"error"') && m.includes("SCSS "));

const parallel = defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
});
const bundle = defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles", entry: "main.scss" },
});
const btnFiles: Array<[string, string]> = [
  ["src/patterns/atoms/btn/btn.hbs", `<button class="btn">x</button>\n`],
  ["src/styles/atoms/btn.scss", `.btn { color: red; }\n`],
];
const bundleFiles: Array<[string, string]> = [
  ["src/patterns/atoms/btn/btn.hbs", `<button class="btn">x</button>\n`],
  ["src/patterns/atoms/chip/chip.hbs", `<span class="chip">x</span>\n`],
  ["src/styles/main.scss", `@use "atoms/btn";\n@use "atoms/chip";\n`],
  ["src/styles/atoms/_btn.scss", `.btn { color: red; }\n`],
  ["src/styles/atoms/_chip.scss", `.chip { color: green; }\n`],
];

describe("a reload after a stylesheet fails to compile", () => {
  it("a stylesheet per component: its last good CSS, and the error, until it compiles again", async () => {
    const b = await bench("parallel", btnFiles, parallel);
    const rel = "src/styles/atoms/btn.scss";
    await b.step(() => save(b.at(rel), `.btn { color: ; }\n`), [["change", rel]]);
    expect(await reload(b, "atoms/btn")).toContain("color: red");
    expect(scssErrors(await standing(b))).toEqual([
      JSON.stringify({ type: "error", scope: "build", message: "SCSS btn.scss: Expected expression." }),
    ]);

    await b.step(() => save(b.at(rel), `.btn { color: blue; }\n`), [["change", rel]]);
    const css = await reload(b, "atoms/btn");
    expect(css).toContain("color: blue");
    expect(css).not.toContain("color: red");
    expect(scssErrors(await standing(b))).toEqual([]);
  }, 60_000);

  it("one entry bundle: every component keeps its last good CSS, and the bundle's error shows", async () => {
    const b = await bench("bundle", bundleFiles, bundle);
    expect(await reload(b, "atoms/chip")).toContain("color: green");
    const rel = "src/styles/atoms/_btn.scss";
    await b.step(() => save(b.at(rel), `.btn { color: ;\n`), [["change", rel]]);
    expect(await reload(b, "atoms/btn")).toContain("color: red");
    expect(await reload(b, "atoms/chip")).toContain("color: green");
    expect(scssErrors(await standing(b))).toEqual([
      JSON.stringify({ type: "error", scope: "build", message: "SCSS main.scss: Expected expression." }),
    ]);

    await b.step(() => save(b.at(rel), `.btn { color: blue; }\n`), [["change", rel]]);
    expect(await reload(b, "atoms/btn")).toContain("color: blue");
    expect(await reload(b, "atoms/chip")).toContain("color: green");
    expect(scssErrors(await standing(b))).toEqual([]);
  }, 60_000);

  it("a preview document as the first request: it builds with the last good CSS too", async () => {
    const b = await bench("preview-first", btnFiles, parallel);
    const rel = "src/styles/atoms/btn.scss";
    await b.step(() => save(b.at(rel), `.btn { color: ; }\n`), [["change", rel]]);
    expect((await fetch(`${b.origin}/preview/atoms/btn`)).status).toBe(200);
    expect(await (await fetch(`${b.origin}/_pd/components/atoms/btn.css`)).text()).toContain("color: red");
  }, 60_000);

  it("the last good CSS is the last save that compiled, not the one at the start", async () => {
    // No workbench open: nothing builds the style data between the saves, so only the save's own compile is kept.
    const b = await bench("patched", btnFiles, parallel, null);
    const rel = "src/styles/atoms/btn.scss";
    await b.step(() => save(b.at(rel), `.btn { color: green; }\n`), [["change", rel]]);
    await b.step(() => save(b.at(rel), `.btn { color: ; }\n`), [["change", rel]]);
    const css = await reload(b, "atoms/btn");
    expect(css).toContain("color: green");
    expect(css).not.toContain("color: red");
  }, 60_000);

  it("a stylesheet removed and created again broken: no CSS from before the removal", async () => {
    const b = await bench("recreated", btnFiles, parallel);
    const rel = "src/styles/atoms/btn.scss";
    await b.step(() => b.remove(rel), [["unlink", rel]]);
    await b.step(() => save(b.at(rel), `.btn { color: ; }\n`), [["add", rel]]);
    expect(await reload(b, "atoms/btn")).not.toContain("color: red");
    expect(scssErrors(await standing(b))).toEqual([
      JSON.stringify({ type: "error", scope: "build", message: "SCSS btn.scss: Expected expression." }),
    ]);
  }, 60_000);

  it("a bundle fixed by creating the partial it was missing: the error goes", async () => {
    const b = await bench("missing-partial", bundleFiles, bundle);
    await b.step(() => save(b.at("src/styles/main.scss"), `@use "atoms/btn";\n@use "atoms/chip";\n@use "atoms/new";\n`),
      [["change", "src/styles/main.scss"]]);
    const broken = scssErrors(await standing(b));
    expect(broken).toHaveLength(1);
    expect(broken[0]).toContain("SCSS main.scss: ");

    const rel = "src/styles/atoms/_new.scss";
    await b.step(() => save(b.at(rel), `.new { color: blue; }\n`), [["add", rel]]);
    expect(scssErrors(await standing(b))).toEqual([]);
    expect(await reload(b, "atoms/chip")).toContain("color: green");
  }, 60_000);
});

// The test-only hook that runs in place of a handler: here it drops a file's unlink, as chokidar may when the folder
// is moved away whole.
const hooks = globalThis as { __testOnly_handler?: (event: string, path: string) => Promise<void> | undefined };
afterEach(() => { delete hooks.__testOnly_handler; });

describe("the stylesheets that fail, kept for every page that connects", () => {
  it("a stylesheet broken when pd dev starts is one of them from the start, until it compiles (#174)", async () => {
    const rel = "src/styles/atoms/btn.scss";
    const b = await bench("broken-at-start", [btnFiles[0], [rel, `.btn { color: ; }\n`]], parallel);
    expect(scssErrors(await standing(b))).toEqual([
      JSON.stringify({ type: "error", scope: "build", message: "SCSS btn.scss: Expected expression." }),
    ]);
    await b.step(() => save(b.at(rel), `.btn { color: blue; }\n`), [["change", rel]]);
    expect(await reload(b, "atoms/btn")).toContain("color: blue");
    expect(scssErrors(await standing(b))).toEqual([]);
  }, 60_000);

  it("a failing stylesheet whose folder is removed with no event for the file itself leaves them (#173)", async () => {
    const rel = "src/styles/atoms/btn.scss";
    const b = await bench("folder-gone", btnFiles, parallel);
    await b.step(() => save(b.at(rel), `.btn { color: ; }\n`), [["change", rel]]);
    expect(scssErrors(await standing(b))).toHaveLength(1);
    hooks.__testOnly_handler = (event, path) => (event === "unlink" && path.endsWith("btn.scss") ? Promise.resolve() : undefined);
    await b.step(() => b.remove("src/styles/atoms"), [["unlinkDir", "src/styles/atoms"]]);
    expect(scssErrors(await standing(b))).toEqual([]);
  }, 60_000);
});

// #272 and #266: the Sass tracker after a compile that fails, and a stylesheet folder moved away.
const withBase = defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
  documentBase: ["base"],
});
const css = async (b: Bench, path: string): Promise<string> => (await fetch(`${b.origin}${path}`)).text();
const sent = (messages: string[]): string[] => messages.filter(m => m.includes('"type":"error"'));

describe("a stylesheet that fails, and the saves around it (#272, #266)", () => {
  it("a base partial saved while another stylesheet stays broken: the base reaches the preview", async () => {
    const b = await bench("base-while-broken", [
      btnFiles[0], ["src/styles/atoms/btn.scss", `@use "missing";\n.btn { color: red; }\n`],
      ["src/styles/base/base.scss", `@use "tokens";\nbody { margin: 0; }\n`],
      ["src/styles/base/_tokens.scss", `:root { --gap: 1rem; }\n`],
    ], withBase);
    expect(scssErrors(await standing(b))).toHaveLength(1);
    await b.step(() => save(b.at("src/styles/base/_tokens.scss"), `:root { --gap: 2rem; }\n`),
      [["change", "src/styles/base/_tokens.scss"]]);
    expect(await css(b, "/_pd/base.css")).toContain("--gap: 2rem");
    expect(scssErrors(await standing(b))).toHaveLength(1);
  }, 60_000);

  it("a bundle broken from the start by a partial, the partial fixed: the error goes and its CSS comes back", async () => {
    const b = await bench("bundle-partial-start", [
      ...bundleFiles.filter(([rel]) => rel !== "src/styles/atoms/_btn.scss"),
      ["src/styles/atoms/_btn.scss", `.btn { color: ; }\n`],
    ], bundle);
    expect(scssErrors(await standing(b))).toHaveLength(1);
    await b.step(() => save(b.at("src/styles/atoms/_btn.scss"), `.btn { color: purple; }\n`),
      [["change", "src/styles/atoms/_btn.scss"]]);
    expect(scssErrors(await standing(b))).toEqual([]);
    expect(await reload(b, "atoms/btn")).toContain("color: purple");
  }, 60_000);

  it("a stylesheet folder moved away with no event for its files: a later save doesn't compile them", async () => {
    const b = await bench("folder-moved", [
      btnFiles[0],
      ["src/patterns/molecules/card/card.hbs", `<div class="card">x</div>\n`],
      ["src/styles/atoms/btn.scss", `@use "../shared/tokens";\n.btn { margin: tokens.$gap; }\n`],
      ["src/styles/molecules/card.scss", `@use "../shared/tokens";\n.card { margin: tokens.$gap; }\n`],
      ["src/styles/shared/_tokens.scss", `$gap: 1rem;\n`],
    ], parallel, "molecules/card");
    hooks.__testOnly_handler = (event, path) => (event === "unlink" && path.endsWith("btn.scss") ? Promise.resolve() : undefined);
    await b.step(() => b.remove("src/styles/atoms"), [["unlinkDir", "src/styles/atoms"]]);
    delete hooks.__testOnly_handler;
    const { messages } = await b.step(() => save(b.at("src/styles/shared/_tokens.scss"), `$gap: 2rem;\n`),
      [["change", "src/styles/shared/_tokens.scss"]]);
    expect(sent(messages)).toEqual([]);
    expect(scssErrors(await standing(b))).toEqual([]);
    expect(await reload(b, "molecules/card")).toContain("margin: 2rem");
    // Its last good CSS went with it: made again broken at the same path, it has none from before.
    await b.step(() => save(b.at("src/styles/atoms/btn.scss"), `.btn { color: ; }\n`), [["add", "src/styles/atoms/btn.scss"]]);
    expect(await reload(b, "atoms/btn")).not.toContain("margin");
  }, 60_000);

  it("a stylesheet that couldn't find a file, the file added: the error goes and its new CSS reaches the preview", async () => {
    const b = await bench("retry-fixed", [btnFiles[0], ["src/styles/atoms/btn.scss", `@use "extra";
.btn { color: extra.$ink; }
`]], parallel);
    expect(scssErrors(await standing(b))).toHaveLength(1);
    await b.step(() => save(b.at("src/styles/atoms/_extra.scss"), `$ink: olive;\n`),
      [["add", "src/styles/atoms/_extra.scss"]]);
    expect(scssErrors(await standing(b))).toEqual([]);
    expect(await reload(b, "atoms/btn")).toContain("color: olive");
  }, 60_000);

  it("a stylesheet retried on an add that fails again: nothing new is said, and the add's restyle goes on", async () => {
    const b = await bench("retry-fails-again", [
      btnFiles[0], ["src/styles/atoms/btn.scss", `@use "missing";\n.btn { color: red; }\n`],
      ["src/styles/base/base.scss", `body { margin: 0; }\n`],
    ], withBase);
    const before = scssErrors(await standing(b));
    expect(before).toHaveLength(1);
    const { messages } = await b.step(() => save(b.at("src/styles/base/extra.scss"), `body { padding: 0.5rem; }\n`),
      [["add", "src/styles/base/extra.scss"]]);
    expect(sent(messages)).toEqual([]);
    expect(scssErrors(await standing(b))).toEqual(before);
    expect(await css(b, "/_pd/base.css")).toContain("padding: 0.5rem");
  }, 60_000);
});
