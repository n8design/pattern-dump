// Classic and module scripts in one preview (#358) run in the order they are listed: both are deferred. A classic
// script runs in sloppy mode with its top-level var on window, though the project's tsconfig says strict and
// alwaysStrict, and the next classic script reads that var. The project is its own, served by pd dev on free ports.
import { test, expect } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "path";
import { fileURLToPath } from "url";
import { save } from "../../../test-support/save.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const s = createServer();
  s.once("error", reject);
  s.listen(0, "127.0.0.1", () => {
    const address = s.address();
    s.close(() => (address && typeof address === "object" ? resolve(address.port) : reject(new Error("no port"))));
  });
});

// Each script adds its name, so window.ran is the order they ran in.
const ran = (name: string) => `window["ran"] = (window["ran"] || []).concat([${JSON.stringify(name)}]);\n`;
const FILES: Record<string, string> = {
  "pattern-dump.config.json": JSON.stringify({
    sourceDir: "./src", patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./dist",
    scriptsDir: "./src/scripts", globalScripts: ["global", { src: "old-global", classic: true }],
  }),
  "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true, alwaysStrict: true, target: "es2022", module: "esnext" } }),
  "src/styles/.keep": "",
  "src/scripts/global.ts": `declare var ran: string[];\n${ran("global")}export {};\n`,
  "src/scripts/old-global.ts": ran("old-global"),
  "src/scripts/first.ts": `${ran("first")}export {};\n`,
  // An undeclared variable (a ReferenceError in strict mode) and a top-level var.
  "src/scripts/legacy.ts": `for (i = 0; i < 1; i++) {}\nvar legacyGlobal = "from the classic script";\n${ran("classic")}`,
  "src/scripts/reader.ts": `declare var legacyGlobal: string;\nwindow["ran"] = (window["ran"] || []).concat(["reader saw " + legacyGlobal]);\n`,
  "src/scripts/last.ts": `${ran("last")}export {};\n`,
  "src/patterns/molecules/menu/menu.hbs": "<nav>menu</nav>\n",
  "src/patterns/molecules/menu/menu.md": "---\ntitle: Menu\nrequireScript:\n  first: module\n  legacy: classic\n  reader: classic\n  last: module\n---\n",
};

let root = "";
let port = 0;
let child: ChildProcess | undefined;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  root = await mkdtemp(path.join(tmpdir(), "pd-classic-e2e-"));
  for (const [rel, text] of Object.entries(FILES)) await save(path.join(root, rel), text);
  const wsPort = await freePort();
  port = await freePort();
  const started = spawn(process.execPath,
    [path.join(repo, "packages/cli/dist/index.js"), "dev", "--root", root, "--port", String(port), "--ws-port", String(wsPort)],
    { cwd: repo, env: { ...process.env, FORCE_COLOR: "0" }, stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  started.stderr?.on("data", (d: Buffer) => { stderr += d.toString(); });
  const exited = new Promise<void>(resolve => started.once("exit", () => resolve()));
  const ready = (async () => {
    for (;;) {
      try { if ((await fetch(`http://localhost:${port}/api/version`)).ok) return true; } catch { /* not up yet */ }
      await new Promise(r => setTimeout(r, 100));
    }
  })();
  if (!(await Promise.race([ready, exited.then(() => false)]))) throw new Error(`pd dev did not start: ${stderr}`);
  child = started;
});

test.afterAll(async () => {
  const running = child;
  if (running && running.exitCode === null) {
    const exited = new Promise(resolve => running.once("exit", resolve));
    running.kill();
    await exited;
  }
  if (root) await rm(root, { recursive: true, force: true });
});

test("classic and module scripts run in the listed order; a classic script is sloppy and shares its globals", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://localhost:${port}/preview/molecules/menu/`);
  await expect.poll(() => page.evaluate(() => ((window as unknown as { ran?: string[] }).ran ?? []).length)).toBe(6);
  expect(await page.evaluate(() => (window as unknown as { ran: string[] }).ran))
    .toEqual(["global", "old-global", "first", "classic", "reader saw from the classic script", "last"]);
  expect(await page.evaluate(() => (window as unknown as { legacyGlobal?: string }).legacyGlobal)).toBe("from the classic script");
  expect(errors).toEqual([]);
});
