// One reading of a pattern .md's front matter (#304): the workbench's Docs tab and a folder's overview read it as
// everything else does (frontmatter.ts), so a byte-order mark, `---` inside a value and front matter that is never
// closed come out the same; and front matter that is never closed is a problem with its file and line, as is a stray
// workbench-only marker (#286): pd build stops on either, with or without a site, and pd dev shows a component's on its
// Diagnostics tab.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import type { ComponentDetailResponse, FolderOverview } from "@pattern-dump/contracts";
import { buildStaticSite, startDevServer, type DevServer } from "../src/index.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-md-problems-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const BOM = "﻿";
const UNCLOSED = "the frontmatter block opened here is never closed: end it with a line holding only ---";
const config = (more: { packages?: string[]; exclude?: string[] } = {}) => validateConfig(defineConfig({ sourceDir: "./src",
  patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./.out/workbench", ...more }), "test");

let n = 0;
async function project(files: Record<string, string>): Promise<string> {
  const root = join(tmp, `p${n++}`);
  for (const [rel, text] of Object.entries({ "src/styles/.keep": "", "src/patterns/atoms/chip/chip.hbs": "<span>c</span>\n", ...files })) {
    await save(join(root, rel), text);
  }
  return root;
}

async function served(root: string, run: (get: (path: string) => Promise<unknown>) => Promise<void>): Promise<void> {
  const server: DevServer = await startDevServer(config(), root, { port: 0, live: false });
  try { await run(async path => (await fetch(`http://127.0.0.1:${server.port}${path}`)).json()); } finally { await server.close(); }
}
const detailOf = (get: (path: string) => Promise<unknown>, id: string) => get(`/api/component/${id}`) as Promise<ComponentDetailResponse>;

describe("the Docs tab reads front matter as everything else does", () => {
  it("a byte-order mark before the front matter: the body alone, no front matter shown as text", async () => {
    const root = await project({ "src/patterns/atoms/chip/chip.md": `${BOM}---\ntitle: Chip\n---\n\nA small tag.\n` });
    await served(root, async get => {
      const d = await detailOf(get, "atoms/chip");
      expect(d.title).toBe("Chip");
      expect(d.doc).toContain("A small tag.");
      expect(d.doc).not.toContain("title:");
    });
  }, 60_000);

  it("`---` inside a value: the body alone, never cut inside the value", async () => {
    const root = await project({ "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip---large\n---\n\nA small tag.\n" });
    await served(root, async get => {
      const d = await detailOf(get, "atoms/chip");
      expect(d.doc).toContain("A small tag.");
      expect(d.doc).not.toContain("large");
    });
  }, 60_000);

  it("front matter never closed: no body, and an error naming the file and line, not an empty tab without a word", async () => {
    const root = await project({ "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip\n\nA small tag.\n" });
    await served(root, async get => {
      const d = await detailOf(get, "atoms/chip");
      expect(d.doc ?? "").not.toContain("title:");
      expect((d.diagnostics ?? []).filter(x => x.kind === "FRONTMATTER_INVALID")).toEqual([{ kind: "FRONTMATTER_INVALID", severity: "error",
        source: "render", message: UNCLOSED, location: { file: "src/patterns/atoms/chip/chip.md", line: 1 } }]);
    });
  }, 60_000);

  it("a folder's overview: a byte-order mark before the front matter, the body alone", async () => {
    const root = await project({ "src/patterns/atoms/index.md": `${BOM}---\ntitle: Atoms\n---\n\nThe smallest parts.\n` });
    await served(root, async get => {
      const o = await get("/api/overview/atoms") as { doc?: string };
      expect(o.doc).toContain("The smallest parts.");
      expect(o.doc).not.toContain("title:");
      expect(o).not.toHaveProperty("diagnostics");
    });
  }, 60_000);

  it("a folder's overview names its index.md's problems, which stop pd build, at their file and line (#305)", async () => {
    const root = await project({
      "src/patterns/atoms/index.md": "---\ntitle: Atoms\n",
      "src/patterns/molecules/card/card.hbs": "<div>c</div>\n",
      "src/patterns/molecules/index.md": "---\ntitle: Molecules\n---\n\nText.\n\n<!-- pd:workbench -->\nA note.\n",
    });
    await served(root, async get => {
      expect((await get("/api/overview/atoms") as FolderOverview).diagnostics).toEqual([{ kind: "FRONTMATTER_INVALID", severity: "error",
        source: "render", message: UNCLOSED, location: { file: "src/patterns/atoms/index.md", line: 1 } }]);
      expect((await get("/api/overview/molecules") as FolderOverview).diagnostics).toEqual([{ kind: "WORKBENCH_MARKER", severity: "error",
        source: "render", message: "<!-- pd:workbench --> opens a workbench-only part that is never closed: add <!-- /pd:workbench --> where it ends",
        location: { file: "src/patterns/molecules/index.md", line: 7 } }]);
    });
  }, 60_000);

  it("not for an installed package's index.md, which pd build doesn't check either", async () => {
    const ui = "node_modules/@acme/ui";
    const root = await project({
      [`${ui}/package.json`]: JSON.stringify({ name: "@acme/ui", version: "1.0.0", patternDump: { patterns: "patterns" } }),
      [`${ui}/patterns/forms/field/field.hbs`]: "<input>\n",
      [`${ui}/patterns/forms/index.md`]: "---\ntitle: Forms\n",
    });
    const server: DevServer = await startDevServer(config({ packages: ["@acme/ui"] }), root, { port: 0, live: false });
    try {
      const o = await (await fetch(`http://127.0.0.1:${server.port}/api/overview/forms`)).json() as FolderOverview;
      expect(o.components.length).toBeGreaterThan(0);
      expect(o).not.toHaveProperty("diagnostics");
    } finally { await server.close(); }
  }, 60_000);
});

describe("pd build stops on a pattern .md's problem, with or without a site", () => {
  const build = (root: string, more: Parameters<typeof config>[0] = {}) =>
    buildStaticSite(config(more), root, { outDir: join(root, ".out", "workbench"), pdVersion: "0.0.0-test", audit: false });

  it("front matter never closed, in a component's, a variant's or a folder's .md: each file and line named, nothing written", async () => {
    const root = await project({
      "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip\n\nA small tag.\n",
      "src/patterns/atoms/chip/chip~big.hbs": "<span>C</span>\n",
      "src/patterns/atoms/chip/chip~big.md": "---\ntitle: Big\n",
      "src/patterns/atoms/index.md": "---\ntitle: Atoms\n",
    });
    const built = build(root);
    await expect(built).rejects.toThrow("pd build: a pattern .md has problems, so nothing was written:");
    for (const file of ["src/patterns/atoms/chip/chip.md", "src/patterns/atoms/chip/chip~big.md", "src/patterns/atoms/index.md"]) {
      await expect(built).rejects.toThrow(`${file}:1: ${UNCLOSED}`);
    }
    expect(existsSync(join(root, ".out", "workbench"))).toBe(false);
  }, 120_000);

  it("not on an installed package's .md: its author's to fix, not the project's (review 1)", async () => {
    const ui = "node_modules/@acme/ui";
    const root = await project({
      [`${ui}/package.json`]: JSON.stringify({ name: "@acme/ui", version: "1.0.0", patternDump: { patterns: "patterns" } }),
      [`${ui}/patterns/atoms/tag/tag.hbs`]: "<span>t</span>\n",
      [`${ui}/patterns/atoms/tag/tag.md`]: "---\ntitle: Tag\n",
      [`${ui}/patterns/atoms/index.md`]: "---\ntitle: Atoms\n",
    });
    const report = await build(root, { packages: ["@acme/ui"] });
    expect(report.components).toBeGreaterThan(1);
  }, 120_000);

  it("not on a folder discovery leaves out: one the project excludes, or a dot folder (review 2)", async () => {
    const root = await project({
      "src/patterns/legacy/old/old.hbs": "<p>old</p>\n",
      "src/patterns/legacy/index.md": "---\ntitle: Old\n",
      "src/patterns/.drafts/next/next.hbs": "<p>next</p>\n",
      "src/patterns/.drafts/index.md": "---\ntitle: Drafts\n",
    });
    const report = await build(root, { exclude: ["**/legacy/**"] });
    expect(report.components).toBeGreaterThan(0);
  }, 120_000);

  it("a workbench-only marker without its pair, in a project without a site", async () => {
    // Front matter: 3 lines, then a blank one; the marker is the file's 7th line.
    const root = await project({ "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip\n---\n\nA small tag.\n\n<!-- pd:workbench -->\nA note.\n" });
    await expect(build(root)).rejects.toThrow("src/patterns/atoms/chip/chip.md:7: <!-- pd:workbench --> opens a workbench-only part "
      + "that is never closed: add <!-- /pd:workbench --> where it ends");
  }, 120_000);
});

// #312: a status: value Pattern Dump doesn't know is read as draft by the workbench and as none by a site, so the author
// is told, with the file, the line and the four values. A warning: a build that passes today still passes.
describe("an unknown status: value warns, naming the file, the line and the four values", () => {
  const build = (root: string) =>
    buildStaticSite(config(), root, { outDir: join(root, ".out", "workbench"), pdVersion: "0.0.0-test", audit: false });
  const UNKNOWN = (file: string, line: number, value: string) =>
    `${file}:${line}: status: "${value}" is not a status Pattern Dump knows: use draft, stable, deprecated or removed`;

  it("pd dev: a warning on the Diagnostics tab of the component and of the variant, at the line that sets it", async () => {
    const root = await project({
      "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip\nstatus: beta\n---\n\nA small tag.\n",
      "src/patterns/atoms/chip/chip~big.hbs": "<span>C</span>\n",
      "src/patterns/atoms/chip/chip~big.md": "---\nstatus: Draft\n---\n",
    });
    await served(root, async get => {
      const message = 'status: "beta" is not a status Pattern Dump knows: use draft, stable, deprecated or removed';
      expect((await detailOf(get, "atoms/chip")).diagnostics?.filter(x => x.kind === "STATUS_UNKNOWN")).toEqual([{ kind: "STATUS_UNKNOWN",
        severity: "warning", source: "render", message, location: { file: "src/patterns/atoms/chip/chip.md", line: 3 } }]);
      expect((await detailOf(get, "atoms/chip~big")).diagnostics?.filter(x => x.kind === "STATUS_UNKNOWN")).toEqual([expect.objectContaining({
        severity: "warning", message: message.replace("beta", "Draft"), location: { file: "src/patterns/atoms/chip/chip~big.md", line: 2 } })]);
    });
  }, 60_000);

  it("pd build: still builds, and warns once per file", async () => {
    const root = await project({
      "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip\nstatus: beta\n---\n\nA small tag.\n",
      "src/patterns/atoms/chip/chip~big.hbs": "<span>C</span>\n",
      "src/patterns/atoms/chip/chip~big.md": "---\nstatus: wip\n---\n",
    });
    const report = await build(root);
    expect(report.notes.filter(n => n.includes("status:"))).toEqual([
      `warning: ${UNKNOWN("src/patterns/atoms/chip/chip.md", 3, "beta")}`,
      `warning: ${UNKNOWN("src/patterns/atoms/chip/chip~big.md", 2, "wip")}`,
    ]);
  }, 120_000);

  it("a known value, or none, warns nothing; nor does a folder's index.md, which no status is read from", async () => {
    const root = await project({
      "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip\nstatus: stable\n---\n",
      "src/patterns/atoms/chip/chip~big.hbs": "<span>C</span>\n",
      "src/patterns/atoms/chip/chip~big.md": "---\ntitle: Big\n---\n",
      "src/patterns/atoms/badge/badge.hbs": "<b>b</b>\n",
      "src/patterns/atoms/badge/badge.md": "---\nstatus: removed\n---\n",
      "src/patterns/atoms/index.md": "---\ntitle: Atoms\nstatus: beta\n---\n",
    });
    const report = await build(root);
    expect(report.notes.filter(n => n.includes("status:"))).toEqual([]);
    await served(root, async get => {
      for (const id of ["atoms/chip", "atoms/chip~big", "atoms/badge"]) {
        expect((await detailOf(get, id)).diagnostics?.filter(x => x.kind === "STATUS_UNKNOWN")).toEqual([]);
      }
    });
  }, 120_000);

  it("a status: the readers take as unset warns nothing: empty, with Pattern Lab's state: read instead (review 1)", async () => {
    const root = await project({
      "src/patterns/atoms/chip/chip.md": "---\ntitle: Chip\nstatus:\nstate: complete\n---\n",
      "src/patterns/atoms/badge/badge.hbs": "<b>b</b>\n",
      "src/patterns/atoms/badge/badge.md": "---\nstatus: \"\"\n---\n",
    });
    expect((await build(root)).notes.filter(n => n.includes("status:"))).toEqual([]);
    await served(root, async get => {
      for (const id of ["atoms/chip", "atoms/badge"]) {
        expect((await detailOf(get, id)).diagnostics?.filter(x => x.kind === "STATUS_UNKNOWN")).toEqual([]);
      }
    });
  }, 120_000);

  it("not on an installed package's .md in pd dev, as in pd build: its author's to fix (review 2)", async () => {
    const ui = "node_modules/@acme/ui";
    const root = await project({
      [`${ui}/package.json`]: JSON.stringify({ name: "@acme/ui", version: "1.0.0", patternDump: { patterns: "patterns" } }),
      [`${ui}/patterns/atoms/tag/tag.hbs`]: "<span>t</span>\n",
      [`${ui}/patterns/atoms/tag/tag.md`]: "---\ntitle: Tag\nstatus: beta\n---\n",
    });
    const server: DevServer = await startDevServer(config({ packages: ["@acme/ui"] }), root, { port: 0, live: false });
    try {
      const tree = await (await fetch(`http://127.0.0.1:${server.port}/api/tree`)).json() as { roots: Array<{ path: string; children?: unknown[] }> };
      const ids: string[] = [];
      const walk = (ns: Array<{ path: string; kind?: string; children?: unknown[] }>): void => {
        for (const n of ns) { if (n.kind === "component") ids.push(n.path); walk((n.children ?? []) as typeof ns); }
      };
      walk(tree.roots);
      const tag = ids.find(id => id.endsWith("atoms/tag"));
      expect(tag).toBeDefined();
      const d = await (await fetch(`http://127.0.0.1:${server.port}/api/component/${tag}`)).json() as ComponentDetailResponse;
      expect(d.diagnostics.filter(x => x.kind === "STATUS_UNKNOWN")).toEqual([]);
    } finally { await server.close(); }
  }, 60_000);
});
