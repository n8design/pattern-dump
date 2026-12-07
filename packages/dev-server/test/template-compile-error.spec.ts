// A template that doesn't compile is named at its own file, line and column (#327): the component's own template, or
// the partial that fails when another includes it, never the template that included it. The workbench's RENDER_ERROR
// says where in its message, as pd audit and the MCP findings show it, and in its location; a runtime error (a missing
// partial) is no compile error and stays as it was.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import type { ComponentDetailResponse } from "@pattern-dump/contracts";
import { formatAudit, startDevServer, type DevServer } from "@pattern-dump/dev-server";
import { runDiagnosticsAudit } from "../src/audit.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
let server: DevServer;
const config = validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", styles: { strategy: "parallel", dir: "./src/styles" },
}), "compile");

const TEMPLATES: Record<string, string> = {
  // A block closed with another name: Handlebars' own compile error, at the opening's name (line 1, column 4).
  "atoms/mismatched/mismatched.hbs": `{{#if on}}<b>x</b>{{/each}}\n`,
  // A mustache never closed: the parser's error, which names a line only.
  "atoms/unclosed/unclosed.hbs": `<p>\n{{title\n</p>\n`,
  // A comment never closed: the lexer's error.
  "atoms/comment/comment.hbs": `<p>{{!-- never closed</p>\n`,
  // A template that compiles, including one that doesn't: the error is the partial's.
  "atoms/includer/includer.hbs": `<div>{{> atoms-mismatched}}</div>\n`,
  // A partial that doesn't exist: a runtime error, not a compile error.
  "atoms/missing/missing.hbs": `<div>{{> atoms-nope}}</div>\n`,
};

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-template-compile-"));
  for (const [rel, text] of Object.entries(TEMPLATES)) {
    await mkdir(dirname(join(tmp, "src/patterns", rel)), { recursive: true });
    await save(join(tmp, "src/patterns", rel), text);
  }
  await mkdir(join(tmp, "src/styles"), { recursive: true });
  server = await startDevServer(config, tmp, { port: 0, live: false });
}, 60_000);
afterAll(async () => {
  await server?.close();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

/** The component's RENDER_ERROR, as the workbench gets it. */
async function renderError(id: string) {
  const detail = await (await fetch(`http://127.0.0.1:${server.port}/api/component/${id}`)).json() as ComponentDetailResponse;
  return detail.diagnostics.find(d => d.kind === "RENDER_ERROR");
}

describe("a template that doesn't compile", () => {
  it("is named at its file, line and 1-based column, in its message and its location", async () => {
    const d = await renderError("atoms/mismatched");
    expect(d?.message).toMatch(/atoms\/mismatched\/mismatched\.hbs:1:4: if doesn't match each$/);
    expect(d?.location).toEqual({ file: expect.stringMatching(/atoms\/mismatched\/mismatched\.hbs$/), line: 1, column: 4 });
  });

  it("is the partial's, when a template that compiles includes it", async () => {
    const d = await renderError("atoms/includer");
    expect(d?.message).toMatch(/atoms\/mismatched\/mismatched\.hbs:1:4: if doesn't match each$/);
    expect(d?.location?.file).toMatch(/atoms\/mismatched\/mismatched\.hbs$/);
  });

  it("from the parser: its line, what it expected and the source near it", async () => {
    const d = await renderError("atoms/unclosed");
    expect(d?.message).toMatch(/unclosed\.hbs:2: Expecting .+ \(near: .*title.*\)$/);
    expect(d?.location).toMatchObject({ file: expect.stringMatching(/unclosed\.hbs$/), line: 2 });
  });

  it("from the lexer: its line and the source near it", async () => {
    const d = await renderError("atoms/comment");
    expect(d?.message).toMatch(/comment\.hbs:1: Unrecognized text\. \(near: .*never closed.*\)$/);
    expect(d?.location).toMatchObject({ file: expect.stringMatching(/comment\.hbs$/), line: 1 });
  });

  it("but a missing partial is a runtime error, left as it was", async () => {
    const d = await renderError("atoms/missing");
    expect(d?.message).toMatch(/atoms-nope could not be found/);
    expect(d?.location?.line).toBeUndefined();
  });
});

describe("pd audit", () => {
  it("says where a template doesn't compile: the partial's file, line and column on the including component's line", async () => {
    const { graph } = await runDiagnosticsAudit(config, tmp);
    const text = formatAudit(graph, "text");
    expect(text).toMatch(/atoms\/mismatched\/mismatched\.hbs:1:4: if doesn't match each/);
    const includer = graph.occurrences.filter(o => o.component === "atoms/includer" && o.ruleId === "RENDER_ERROR");
    expect(includer.map(o => o.message)).toEqual([expect.stringMatching(/atoms\/mismatched\/mismatched\.hbs:1:4: if doesn't match each$/)]);
  }, 60_000);
});
