// A change is one line, labelled by its source (coloured, as colour is on here), with the flame at the end when it reloads the preview: the flame
// only where colour is on and the output is a terminal. Under Playwright and Nx colour is on and stdout is a pipe,
// so those runs get no flame. The terminal is the spec's own stdout, marked a TTY, with FORCE_COLOR=1.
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
const FLAME = "\u{1F525}";
const SASS = "\x1b[1m\x1b[35m[sass]\x1b[39m\x1b[22m";
const COMPONENTS = "\x1b[1m\x1b[36m[components]\x1b[39m\x1b[22m";

let tmp = "";
let b: Bench;
beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-change-lines-"));
  const root = join(tmp, "site");
  for (const [rel, text] of [
    ["src/patterns/atoms/btn/btn.hbs", `<button class="btn">x</button>\n`],
    ["src/styles/atoms/btn.scss", `.btn { color: red; }\n`],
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
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

/** The lines printed while `act` is handled, with stdout taken for a terminal or not, colour on. */
async function printed(tty: boolean, act: () => Promise<void>, events: string[][]): Promise<string[]> {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(" ")); });
  vi.stubEnv("FORCE_COLOR", "1");
  const was = process.stdout.isTTY;
  process.stdout.isTTY = tty;
  try { await b.step(act, events); } finally { process.stdout.isTTY = was; }
  return lines;
}

describe("change lines", () => {
  it("on a terminal: the source's label, and the flame at the end of a line that reloads", async () => {
    const lines = await printed(true, () => save(b.at("src/styles/atoms/btn.scss"), `.btn { color: blue; }\n`), [["change", "src/styles/atoms/btn.scss"]]);
    const css = lines.filter(l => l.includes("CSS updated"));
    expect(css).toHaveLength(1);
    expect(css[0].startsWith(`${SASS} CSS updated`), css[0]).toBe(true);
    expect(css[0].endsWith(` ${FLAME}`), css[0]).toBe(true);
    const hbs = await printed(true, () => save(b.at("src/patterns/atoms/btn/btn.hbs"), `<button class="btn">y</button>\n`), [["change", "src/patterns/atoms/btn/btn.hbs"]]);
    expect(hbs.filter(l => l.includes("Component changed"))).toEqual([`${COMPONENTS} Component changed: atoms/btn ${FLAME}`]);
  }, 60_000);

  it("in a pipe with colour on (Playwright, Nx): no flame", async () => {
    const lines = await printed(false, () => save(b.at("src/patterns/atoms/btn/btn.hbs"), `<button class="btn">z</button>\n`), [["change", "src/patterns/atoms/btn/btn.hbs"]]);
    expect(lines.filter(l => l.includes("Component changed"))).toEqual([`${COMPONENTS} Component changed: atoms/btn`]);
    expect(lines.join("\n")).not.toContain(FLAME);
  }, 60_000);

  it("a stylesheet that doesn't compile: one red error line naming it", async () => {
    const problems: string[] = [];
    for (const m of ["warn", "error"] as const) {
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { problems.push(a.map(String).join(" ")); });
    }
    const scss = b.at("src/styles/atoms/btn.scss");
    try {
      await printed(true, () => save(scss, `.btn { color: ; }\n`), [["change", "src/styles/atoms/btn.scss"]]);
      expect(problems.filter(l => l.includes("btn.scss") && l.includes("error:")))
        .toEqual([`${SASS} \x1b[31m\x1b[1merror:\x1b[22m btn.scss: Expected expression.\x1b[39m`]);
    } finally {
      await b.step(() => save(scss, `.btn { color: blue; }\n`), [["change", "src/styles/atoms/btn.scss"]]);
    }
  }, 60_000);
});
