// What pd dev prints into a pipe, as under Playwright, Nx or `pd dev | tee`: with FORCE_COLOR=1 the labels are
// coloured (Node colours a pipe when FORCE_COLOR says so), but the terminal-only parts stay out: no clear of the
// screen, no flame on a change line, no OSC 11 query for the background. With FORCE_COLOR=0 there is no escape at
// all. Runs the built binary on a copy of test-bench, whose start prints a [components] warning, and saves a
// template so a change line that reloads is printed too.
import { afterEach, describe, expect, it } from "vitest";
import { spawn, execFileSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const bin = join(repo, "packages/cli/dist/index.js");

/** Two free neighbouring ports, for --port P and live reload on P + 1. */
async function freePorts(): Promise<number> {
  for (;;) {
    const p = await new Promise<number>((resolve, reject) => {
      const s = createServer().listen(0, "127.0.0.1", () => { const q = (s.address() as { port: number }).port; s.close(() => resolve(q)); });
      s.on("error", reject);
    });
    const next = await new Promise<boolean>(resolve => {
      const s = createServer().once("error", () => resolve(false)).listen(p + 1, "127.0.0.1", () => s.close(() => resolve(true)));
    });
    if (next) return p;
  }
}

/** A copy of test-bench, with the pattern package it uses where the copy finds it. */
async function bench(): Promise<{ tmp: string; root: string }> {
  const tmp = await mkdtemp(join(tmpdir(), "pd-dev-console-"));
  const root = join(tmp, "test-bench");
  for (const file of execFileSync("git", ["ls-files", "test-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const to = join(root, file.slice("test-bench/".length));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(repo, file), to);
  }
  await mkdir(join(root, "node_modules"), { recursive: true });
  await cp(join(repo, "test-bench/packages/pd-fixture-ui"), join(root, "node_modules/pd-fixture-ui"), { recursive: true });
  return { tmp, root };
}

let child: ChildProcessWithoutNullStreams | undefined;
let tmp = "";
afterEach(async () => {
  if (child && child.exitCode === null) { child.kill(); await new Promise(r => child!.once("exit", r)); }
  child = undefined;
  if (tmp) await rm(tmp, { recursive: true, force: true });
  tmp = "";
});

/** Everything pd dev writes to stdout and stderr, from its start through a template's change line. */
async function printed(forceColor: string): Promise<{ stdout: string; stderr: string }> {
  const b = await bench();
  tmp = b.tmp;
  const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: forceColor };
  delete env["NO_COLOR"];
  delete env["CI"]; // the clear is left out for a pipe, not because of CI
  let stdout = "";
  let stderr = "";
  /** Until `test` holds, calling `poke` every 1.5 s meanwhile when given. */
  const until = async (test: () => boolean, what: string, poke?: () => Promise<void>): Promise<void> => {
    const deadline = Date.now() + 45_000;
    let next = 0;
    while (!test()) {
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}\nstdout:\n${stdout}\nstderr:\n${stderr}`);
      if (child!.exitCode !== null) throw new Error(`pd dev exited ${child!.exitCode} before ${what}\nstdout:\n${stdout}\nstderr:\n${stderr}`);
      if (poke && Date.now() >= next) { next = Date.now() + 1_500; await poke(); }
      await new Promise(r => setTimeout(r, 50));
    }
  };
  // A free port can be taken by another test file between finding it and binding it: pd dev then says so and exits,
  // and starts again on fresh ones.
  for (let attempt = 1; ; attempt++) {
    stdout = "";
    stderr = "";
    const port = await freePorts();
    child = spawn(process.execPath, [bin, "dev", "--root", b.root, "--config", join(repo, "test-bench/pattern-dump.config.ts"), "--port", String(port)], { env });
    child.stdout.setEncoding("utf8").on("data", c => { stdout += c; });
    child.stderr.setEncoding("utf8").on("data", c => { stderr += c; });
    try {
      await until(() => stdout.includes("Ready in"), "the start lines");
      break;
    } catch (e) {
      if (attempt >= 5 || !stderr.includes("is already in use")) throw e;
    }
  }
  // "Ready in" can come before the watcher has taken in the files, so a save made at once may go unseen: saved
  // again, a line longer each time, until its change line is printed.
  const hbs = join(b.root, "src/patterns/atoms/button/button.hbs");
  const original = await readFile(hbs, "utf8");
  let saves = 0;
  await until(() => stdout.includes("Component changed: atoms/button"), "the change line",
    () => save(hbs, `${original}${"\n".repeat(++saves)}`));
  return { stdout, stderr };
}

const ESC = "\x1b";

describe("pd dev into a pipe", () => {
  it("with FORCE_COLOR=1: coloured labels, but no clear, no flame and no OSC query", async () => {
    const { stdout, stderr } = await printed("1");
    const all = stdout + stderr;
    // The labels take their colour: [components] bold cyan, on the start warning and on the change line.
    expect(all).toContain(`${ESC}[1m${ESC}[36m[components]${ESC}[39m${ESC}[22m Component changed: atoms/button`);
    expect(all).toContain(`${ESC}[1m${ESC}[36m[components]${ESC}[39m${ESC}[22m HANDLE_COLLISION`);
    // No clear: neither the cursor home nor the erase below it.
    expect(all).not.toContain(`${ESC}[1;1H`);
    expect(all).not.toContain(`${ESC}[0J`);
    // No flame, also on the change line that reloads.
    expect(all).not.toContain("\u{1F525}");
    // No question to the terminal: no OSC 11, no DA1.
    expect(all).not.toContain(`${ESC}]11;?`);
    expect(all).not.toContain(`${ESC}[c`);
  }, 90_000);

  it("with FORCE_COLOR=0: no escape at all", async () => {
    const { stdout, stderr } = await printed("0");
    expect(stdout).toContain("[components] Component changed: atoms/button");
    expect(stdout + stderr).not.toContain(ESC);
  }, 90_000);
});
