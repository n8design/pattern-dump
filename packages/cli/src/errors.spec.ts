// A command that fails on an everyday setup mistake prints one line, `[pd] Error: <message>`, in every command, and
// its stack only with PD_DEBUG=1 (#228). A config that doesn't parse is named (#229); a package manifest problem
// points to the docs, never to a package users can't open (#230). Runs the built binary on small projects.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const bin = join(repo, "packages/cli/dist/index.js");
let tmp = "";

const CONFIG = {
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", styles: { strategy: "parallel", dir: "./src/styles" },
};

/** A project in `name` with these files (paths from its root). */
async function project(name: string, files: Record<string, string>): Promise<string> {
  const root = join(tmp, name);
  for (const [rel, text] of Object.entries({ "src/patterns/.keep": "", "src/styles/.keep": "", ...files })) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  return root;
}

/** `pd <args>` in `cwd`: its exit code and stderr. */
function pd(cwd: string, args: string[], env: Record<string, string> = {}): { status: number | null; stderr: string } {
  const r = spawnSync(process.execPath, [bin, ...args], {
    cwd, encoding: "utf8", timeout: 60_000, // No package manager running pd: the project's lockfile, or none, names the commands in a message.
    env: { ...process.env, FORCE_COLOR: "0", PD_DEBUG: "", npm_config_user_agent: "", ...env },
  });
  return { status: r.status, stderr: r.stderr };
}
const STACK = /^\s+at /m;

beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-cli-errors-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("a setup mistake", () => {
  let missing = "";
  beforeAll(async () => {
    missing = await project("missing-package", { "pattern-dump.config.json": JSON.stringify({ ...CONFIG, packages: ["@acme/not-installed"] }) });
  });

  const MESSAGE = `[pd] Error: pattern package "@acme/not-installed" is not installed. Run: npm install --save-dev @acme/not-installed`;
  for (const args of [["dev", "--port", "0"], ["audit"], ["build"], ["graph"],
    ["describe", "atoms/x"], ["affected", "src/patterns/x.hbs"]]) {
    it(`is its message alone in pd ${args[0]}`, () => {
      const r = pd(missing, args);
      expect(r.status, r.stderr).toBe(1);
      expect(r.stderr).toContain(MESSAGE);
      expect(r.stderr).not.toMatch(STACK);
    }, 60_000);
  }

  it("is its message alone in pd export, whose own mistake is an --out inside the root", async () => {
    const root = await project("export-inside", { "pattern-dump.config.json": JSON.stringify(CONFIG) });
    const r = pd(root, ["export", "--out", "./exported"]);
    expect(r.status, r.stderr).toBe(1);
    expect(r.stderr).toContain("[pd] Error: --out must be outside --root (the root is read-only; export writes the corrected form elsewhere).");
    expect(r.stderr).not.toMatch(STACK);
  }, 60_000);

  it("has its stack with PD_DEBUG=1", () => {
    const r = pd(missing, ["graph"], { PD_DEBUG: "1" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("is not installed");
    expect(r.stderr).toMatch(STACK);
  }, 60_000);

  it("in a package manifest points to the docs, not to a package users can't open", async () => {
    const root = await project("no-manifest", {
      "pattern-dump.config.json": JSON.stringify({ ...CONFIG, packages: ["@acme/plain"] }),
      "node_modules/@acme/plain/package.json": JSON.stringify({ name: "@acme/plain", version: "1.0.0" }),
    });
    const r = pd(root, ["graph"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`"@acme/plain" has no "patternDump" field in its package.json`);
    expect(r.stderr).toContain("https://pattern-dump.design/reference/pattern-packages/");
    expect(r.stderr).not.toContain("@pattern-dump/");
  }, 60_000);
});

describe("a config file that doesn't load", () => {
  it("is named, with the reason, when its JSON doesn't parse", async () => {
    const root = await project("broken-json", { "pattern-dump.config.json": `{ "sourceDir": "./src", }` });
    const r = pd(root, ["graph"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^\[pd\] Error: pattern-dump\.config\.json: not valid JSON \(.+\)$/m);
    expect(r.stderr).not.toMatch(STACK);
  }, 60_000);

  it("is named, with the bundler's reason, when its TypeScript doesn't parse", async () => {
    const root = await project("broken-ts", { "pattern-dump.config.ts": `export default {\n  sourceDir: "./src",,\n};\n` });
    const r = pd(root, ["graph"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^\[pd\] Error: pattern-dump\.config\.ts could not be loaded: .+$/m);
    expect(r.stderr).not.toMatch(STACK);
  }, 60_000);

  it("names where in the file the TypeScript stops parsing", async () => {
    const root = await project("broken-ts-at", { "pattern-dump.config.ts": `export default {\n  sourceDir: "./src",,\n};\n` });
    expect(pd(root, ["graph"]).stderr).toMatch(/could not be loaded: .+ \(.*pattern-dump\.config\.ts:2:\d+\)$/m);
  }, 60_000);

  it("keeps the config's own error as the cause, which PD_DEBUG=1 prints", async () => {
    const root = await project("throws-at-import", { "pattern-dump.config.ts": `const x: string | undefined = undefined;\nexport default { sourceDir: x!.trim() };\n` });
    const quiet = pd(root, ["graph"]);
    expect(quiet.stderr).toMatch(/^\[pd\] Error: pattern-dump\.config\.ts could not be loaded: .*trim.*$/m);
    expect(quiet.stderr).not.toMatch(STACK);
    expect(pd(root, ["graph"], { PD_DEBUG: "1" }).stderr).toMatch(/\[cause\]: TypeError/);
  }, 60_000);

  it("says to run npm install when pattern-dump can't be found from it", async () => {
    const root = await project("not-installed", {
      "pattern-dump.config.ts": `import { defineConfig } from "pattern-dump";\nexport default defineConfig(${JSON.stringify(CONFIG)});\n`,
    });
    const r = pd(root, ["graph"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^\[pd\] Error: pattern-dump\.config\.ts could not be loaded: Could not resolve "pattern-dump" \(pattern-dump\.config\.ts:1:\d+\): Pattern Dump isn't installed where the config can see it; run npm install in the project$/m);
    expect(r.stderr).not.toMatch(STACK);
  }, 60_000);
});

describe("a project pd can't run in", () => {
  it("refuses Yarn Plug'n'Play before anything is loaded, with the setting that gives the project node_modules", async () => {
    const root = await project("pnp", { ".pnp.cjs": "", "pattern-dump.config.json": JSON.stringify(CONFIG) });
    for (const args of [["build"], ["audit"], ["dev", "--port", "6935"]]) {
      const r = pd(root, args);
      expect(r.status).toBe(1);
      expect(r.stderr.trim()).toBe("[pd] Error: Yarn Plug'n'Play isn't supported: Pattern Dump needs the project's packages in a "
        + "node_modules folder. Add `nodeLinker: node-modules` to .yarnrc.yml, then run yarn install.");
    }
  }, 60_000);

  it("names the install with the project's package manager when the config can't find pattern-dump", async () => {
    const root = await project("yarn-config", {
      "yarn.lock": "",
      "pattern-dump.config.ts": 'import { defineConfig } from "pattern-dump";\nexport default defineConfig({});\n',
    });
    const r = pd(root, ["build"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/Pattern Dump isn't installed where the config can see it; run yarn install in the project$/m);
  }, 60_000);
});
