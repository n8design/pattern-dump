// With PD_DEBUG=1 the watcher says on stderr what it receives (chokidar's events, and its raw ones from the system),
// what it handles, and what it drops with the reason, so a save that changes nothing can be followed (#313). Without
// it, none of that is said.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@pattern-dump/config";
import { pdScratchDir } from "../src/scratch.js";
import { Bench, closeAll } from "./watch-harness.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
const roots: string[] = [];
// Each test's bench and stderr spy, gone after it whether it passed or not, so a failure can't reach the next.
const open: Bench[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const b of open.splice(0)) await b.close();
});
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-watch-debug-")); });
afterAll(async () => {
  await closeAll();
  for (const r of roots) await rm(pdScratchDir(r), { recursive: true, force: true });
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

type Deliver = (event: string, path: string) => void;
const hooks = globalThis as { __testOnly_onWatchStarted?: (deliver: Deliver) => void };

/** A project with one component and one stylesheet, served with PD_DEBUG as `debug` says; stderr as written, and an
 *  event delivered as chokidar would. */
async function project(name: string, debug: boolean): Promise<{ b: Bench; said: () => string[]; deliver: Deliver; emit: Deliver }> {
  const root = join(tmp, name);
  roots.push(root);
  await save(join(root, "src/patterns/atoms/chip/chip.hbs"), `<span class="chip">Chip</span>\n`);
  await save(join(root, "src/styles/main.scss"), `.chip {\n  color: red;\n}\n`);
  const lines: string[] = [];
  const write = process.stderr.write.bind(process.stderr);
  vi.spyOn(process.stderr, "write").mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
    lines.push(String(chunk));
    return (write as (...a: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof process.stderr.write);
  const before = process.env["PD_DEBUG"];
  process.env["PD_DEBUG"] = debug ? "1" : "";
  const b = new Bench(root, null);
  open.push(b);
  let deliver: Deliver = () => {};
  hooks.__testOnly_onWatchStarted = d => { deliver = d; };
  try {
    await b.start(defineConfig({
      sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
      styles: { strategy: "parallel", dir: "./src/styles", entry: "main.scss" },
    }));
  } finally {
    if (before === undefined) delete process.env["PD_DEBUG"]; else process.env["PD_DEBUG"] = before;
    delete hooks.__testOnly_onWatchStarted;
  }
  return { b, said: () => lines.join("").split("\n").filter(l => l.startsWith("[pd] watch:")),
    deliver: (event, path) => deliver(event, b.at(path)), emit: (event, path) => deliver(event, path) };
}

describe("the watcher's events under PD_DEBUG=1", () => {
  it("are said: received, raw, handled, and a repeat of the last change dropped with its reason", async () => {
    const { b, said, deliver } = await project("debug", true);
    await b.step(() => b.create("src/patterns/atoms/chip/chip.hbs", `<span class="chip">Chip!</span>\n`));
    const lines = said();
    // A save by rename is a change, or on some systems an add: either is said, received before it is handled.
    const received = lines.findIndex(l => /^\[pd\] watch: main watcher received (change|add) src\/patterns\/atoms\/chip\/chip\.hbs$/.test(l));
    const handling = lines.findIndex(l => /^\[pd\] watch: handling (change|add) src\/patterns\/atoms\/chip\/chip\.hbs$/.test(l));
    expect(received).toBeGreaterThanOrEqual(0);
    expect(handling).toBeGreaterThan(received);
    // Raw events too, named by the project's path as every message names a file, never the machine's.
    const raw = lines.filter(l => l.startsWith("[pd] watch: main watcher raw "));
    expect(raw.some(l => l.endsWith(" src/patterns/atoms/chip/chip.hbs"))).toBe(true);
    expect(raw.filter(l => l.includes(tmp))).toEqual([]);
    // The same change reported again, as macOS can late: dropped, and the reason said.
    await b.step(async () => { deliver("change", "src/patterns/atoms/chip/chip.hbs"); }, []);
    expect(said()).toContain("[pd] watch: dropped change src/patterns/atoms/chip/chip.hbs: as it was when last handled");
  }, 60_000);

  it("say a raw event with no file name, as fs.watch can give on Windows, and carry on", async () => {
    const { b, said, emit } = await project("nameless", true);
    // chokidar's raw event is (event, file name, details); here the file name and the details are missing.
    emit("raw", "rename");
    expect(said().some(l => l.startsWith("[pd] watch: main watcher raw rename"))).toBe(true);
    await b.step(() => b.create("src/patterns/atoms/chip/chip.hbs", `<span class="chip">Chip!</span>\n`));
    expect(said().some(l => /^\[pd\] watch: handling (change|add) src\/patterns\/atoms\/chip\/chip\.hbs$/.test(l))).toBe(true);
  }, 60_000);

  it("are not said without it", async () => {
    const { b, said } = await project("quiet", false);
    await b.step(() => b.create("src/patterns/atoms/chip/chip.hbs", `<span class="chip">Chip!</span>\n`));
    expect(said()).toEqual([]);
  }, 60_000);
});
