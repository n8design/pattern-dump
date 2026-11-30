// After a save that breaks a stylesheet, a reload keeps the last good CSS and still shows the error (#166). The save
// drops the style data, so the reload's request builds it again from disk: an entry that fails to compile is built
// from its last good compile, and the page that connects is told the stylesheet is broken until it compiles. Two
// layouts: a stylesheet per component, and one entry bundle for every component.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

async function bench(name: string, files: Array<[string, string]>, config: PatternDumpConfig): Promise<Bench> {
  const root = join(tmp, name);
  for (const [rel, text] of files) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  const b = new Bench(root, "atoms/btn");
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

describe("a reload after a stylesheet fails to compile", () => {
  it("a stylesheet per component: its last good CSS, and the error, until it compiles again", async () => {
    const b = await bench("parallel", [
      ["src/patterns/atoms/btn/btn.hbs", `<button class="btn">x</button>\n`],
      ["src/styles/atoms/btn.scss", `.btn { color: red; }\n`],
    ], defineConfig({
      sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
      styles: { strategy: "parallel", dir: "./src/styles" },
    }));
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
    const b = await bench("bundle", [
      ["src/patterns/atoms/btn/btn.hbs", `<button class="btn">x</button>\n`],
      ["src/patterns/atoms/chip/chip.hbs", `<span class="chip">x</span>\n`],
      ["src/styles/main.scss", `@use "atoms/btn";\n@use "atoms/chip";\n`],
      ["src/styles/atoms/_btn.scss", `.btn { color: red; }\n`],
      ["src/styles/atoms/_chip.scss", `.chip { color: green; }\n`],
    ], defineConfig({
      sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
      styles: { strategy: "parallel", dir: "./src/styles", entry: "main.scss" },
    }));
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
});
