// A stylesheet that doesn't compile is never reported as updated (#155): the terminal shows its error and
// "CSS not updated", the open pages get the error, and the preview keeps its last good CSS (no link swap). A
// fixed save of the same file is reported and swapped as usual. Two paths: a stylesheet the dependency tracker
// has known since the start, and one created after the start, which the tracker compiles from its first save.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { defineConfig } from "@pattern-dump/config";
import { Bench, closeAll } from "./watch-harness.js";
import { save } from "../../../test-support/save.js";

const config = defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
});

let tmp = "";
let b: Bench;
beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-css-not-updated-"));
  const root = join(tmp, "site");
  for (const [rel, text] of [
    ["src/patterns/atoms/btn/btn.hbs", `<button class="btn">x</button>\n`],
    ["src/styles/atoms/btn.scss", `.btn { color: red; }\n`],
    // A component with no stylesheet yet: its stylesheet is created after the start.
    ["src/patterns/atoms/chip/chip.hbs", `<span class="chip">x</span>\n`],
    // Two stylesheets that load one partial: an edit of it can break one and not the other.
    ["src/patterns/atoms/tile/tile.hbs", `<div class="tile">x</div>\n`],
    ["src/patterns/atoms/tag/tag.hbs", `<span class="tag">x</span>\n`],
    ["src/styles/atoms/_tokens.scss", `$gap: 1rem;\n$tone: red;\n`],
    ["src/styles/atoms/tile.scss", `@use "tokens";\n.tile { padding: tokens.$gap; }\n`],
    ["src/styles/atoms/tag.scss", `@use "tokens";\n.tag { color: tokens.$tone; }\n`],
  ]) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  b = new Bench(root, "atoms/btn");
  await b.start(config);
}, 60_000);
afterAll(async () => {
  await closeAll();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});
afterEach(() => { vi.restoreAllMocks(); });

/** The terminal's lines (log, warn, error) and the socket's messages while `act` is handled. */
async function seen(act: () => Promise<void>, events: string[][]): Promise<{ lines: string[]; messages: string[] }> {
  const lines: string[] = [];
  for (const m of ["log", "warn", "error"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(" ")); });
  }
  try {
    const { messages } = await b.step(act, events);
    return { lines, messages };
  } finally {
    vi.restoreAllMocks();
  }
}
const swaps = (messages: string[]): string[] => messages.filter(m => m.includes('"type":"css-link-swap"'));

describe("a stylesheet that doesn't compile", () => {
  it("a tracked stylesheet: its error, no CSS updated, no swap; a fixed save is updated and swapped", async () => {
    const scss = b.at("src/styles/atoms/btn.scss");
    const broken = await seen(() => save(scss, `.btn { color: ; }\n`), [["change", "src/styles/atoms/btn.scss"]]);
    expect(broken.lines.filter(l => l.includes("error:") && l.includes("btn.scss: Expected expression."))).toHaveLength(1);
    expect(broken.lines.filter(l => l.includes("CSS updated")), broken.lines.join("\n")).toEqual([]);
    expect(broken.lines.filter(l => l.includes("CSS not updated: compile errors"))).toHaveLength(1);
    expect(broken.messages.filter(m => m.includes('"type":"error"') && m.includes("SCSS btn.scss"))).toHaveLength(1);
    expect(swaps(broken.messages)).toEqual([]);

    const fixed = await seen(() => save(scss, `.btn { color: blue; }\n`), [["change", "src/styles/atoms/btn.scss"]]);
    expect(fixed.lines.filter(l => l.includes("CSS updated")), fixed.lines.join("\n")).toHaveLength(1);
    expect(fixed.lines.filter(l => l.includes("error:"))).toEqual([]);
    expect(swaps(fixed.messages).filter(m => m.includes('"componentId":"atoms/btn"'))).toHaveLength(1);
  }, 60_000);

  it("a stylesheet created after the start: its error, no CSS updated, no swap; a fixed save is updated and swapped", async () => {
    const rel = "src/styles/atoms/chip.scss";
    const broken = await seen(() => save(b.at(rel), `.chip { color: ;\n`), [["add", rel]]);
    expect(broken.lines.filter(l => l.includes("error:") && l.includes("chip.scss: Expected expression."))).toHaveLength(1);
    expect(broken.lines.filter(l => l.includes("CSS updated")), broken.lines.join("\n")).toEqual([]);
    expect(broken.lines.filter(l => l.includes("CSS not updated: compile errors"))).toHaveLength(1);
    expect(broken.messages.filter(m => m.includes('"type":"error"') && m.includes("SCSS chip.scss"))).toHaveLength(1);
    expect(swaps(broken.messages)).toEqual([]);

    const fixed = await seen(() => save(b.at(rel), `.chip { color: green; }\n`), [["change", rel]]);
    expect(fixed.lines.filter(l => l.includes("CSS updated")), fixed.lines.join("\n")).toHaveLength(1);
    expect(fixed.lines.filter(l => l.includes("error:"))).toEqual([]);
    expect(swaps(fixed.messages).filter(m => m.includes('"componentId":"atoms/chip"'))).toHaveLength(1);
  }, 60_000);

  it("a partial that breaks one of two stylesheets: the other is updated and swapped, the broken one is not", async () => {
    const rel = "src/styles/atoms/_tokens.scss";
    try {
      const mixed = await seen(() => save(b.at(rel), `$gap: 2rem;\n`), [["change", rel]]);
      expect(mixed.lines.filter(l => l.includes("error:") && l.includes("tag.scss:"))).toHaveLength(1);
      expect(mixed.lines.filter(l => l.includes("CSS updated")), mixed.lines.join("\n")).toEqual(["[sass] CSS updated (recompiled: tile.scss)"]);
      expect(mixed.lines.filter(l => l.includes("CSS not updated: compile errors (recompiled: tag.scss)"))).toHaveLength(1);
      expect(swaps(mixed.messages).filter(m => m.includes('"componentId":"atoms/tile"'))).toHaveLength(1);
      expect(swaps(mixed.messages).filter(m => m.includes('"componentId":"atoms/tag"'))).toEqual([]);
    } finally {
      await b.step(() => save(b.at(rel), `$gap: 1rem;\n$tone: red;\n`), [["change", rel]]);
    }
  }, 60_000);
});
