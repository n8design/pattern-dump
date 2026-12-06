// A folder's index.md with a problem that stops pd build (front matter never closed, a stray workbench-only marker:
// md-problems.ts) is said in pd dev's terminal, in the words pd build stops with: once at the start, and again when the
// file changes, since a folder's overview has no Diagnostics tab (#305).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@pattern-dump/config";
import { Bench, closeAll } from "./watch-harness.js";
import { save } from "../../../test-support/save.js";

const config = defineConfig({ sourceDir: "./src", patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./.out/workbench" });
const UNCLOSED = "src/patterns/atoms/index.md:1: the frontmatter block opened here is never closed: end it with a line holding only ---";

let tmp = "";
let b: Bench;
const atStart: string[] = [];
const capture = (into: string[]) => {
  for (const m of ["log", "warn", "error"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { into.push(a.map(String).join(" ")); });
  }
};
beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-folder-md-dev-"));
  const root = join(tmp, "p");
  for (const [rel, text] of [
    ["src/styles/.keep", ""],
    ["src/patterns/atoms/chip/chip.hbs", "<span>c</span>\n"],
    ["src/patterns/atoms/index.md", "---\ntitle: Atoms\n\nThe smallest parts.\n"],
    ["src/patterns/molecules/card/card.hbs", "<div>c</div>\n"],
    ["src/patterns/molecules/index.md", "---\ntitle: Molecules\n---\n\nParts made of parts.\n"],
  ]) await save(join(root, rel), text);
  b = new Bench(root, "atoms/chip");
  capture(atStart);
  try { await b.start(config); } finally { vi.restoreAllMocks(); }
}, 60_000);
afterAll(async () => {
  await closeAll();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});
afterEach(() => { vi.restoreAllMocks(); });

describe("pd dev and a folder's index.md", () => {
  it("says its problem at the start, as pd build words it, and nothing for a folder without one", () => {
    expect(atStart.filter(l => l.includes(UNCLOSED))).toHaveLength(1);
    expect(atStart.filter(l => l.includes("molecules/index.md"))).toEqual([]);
  });

  it("says it again when the file changes, and a new one, a stray marker, at its line", async () => {
    const lines: string[] = [];
    capture(lines);
    try {
      await b.step(() => save(b.at("src/patterns/molecules/index.md"), "---\ntitle: Molecules\n---\n\nParts.\n\n<!-- /pd:workbench -->\n"),
        [["change", "src/patterns/molecules/index.md"]]);
    } finally { vi.restoreAllMocks(); }
    // Front matter: 3 lines, then a blank one; the marker is the file's 7th line.
    expect(lines.filter(l => l.includes("src/patterns/molecules/index.md:7: <!-- /pd:workbench --> closes a workbench-only part, "
      + "but none is open"))).toHaveLength(1);
  }, 60_000);
});
