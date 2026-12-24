// A classic (non-module) script (#358): `{ src, classic: true }` in globalScripts, `<id>: classic` in a .md's
// requireScript map. It is written as `<script defer src>`, an id's transpiled (not bundled) at /_pd/scripts/classic/<id>.js,
// so a script written for a classic page runs: sloppy mode, its top-level `var` on window. Modules and classic scripts
// keep the order they are listed in, since both are deferred. Here the tags, the served code and the static build;
// that the scripts run in that order in a browser is apps/dev-ui/e2e/classic-scripts.spec.ts.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import type { ComponentDetailResponse } from "@pattern-dump/contracts";
import { buildStaticSite, startDevServer } from "../src/index.js";
import { requiredScripts } from "../src/requires.js";
import { save } from "../../../test-support/save.js";

let root = "";
// Each script pushes its name, so the order they ran in is window.ran.
const MODULE = (name: string) => `(window as unknown as { ran: string[] }).ran = [...((window as unknown as { ran?: string[] }).ran ?? []), "${name}"];\nexport {};\n`;
// A classic page's script: an undeclared variable (a ReferenceError in strict mode), and a top-level var.
const CLASSIC = `declare var ran: string[];\nfor (i = 0; i < 1; i++) {}\nvar legacyGlobal = "from the classic script";\nwindow["ran"] = (window["ran"] || []).concat(["classic"]);\n`;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-classic-scripts-"));
  const files: Record<string, string> = {
    "src/styles/.keep": "",
    "src/scripts/first.ts": MODULE("first"),
    "src/scripts/legacy.ts": CLASSIC,
    "src/scripts/last.ts": MODULE("last"),
    "src/scripts/global.ts": MODULE("global"),
    "src/scripts/old-global.ts": `window["ran"] = (window["ran"] || []).concat(["old-global"]);\n`,
    // Reads the top-level var of the classic script listed before it, as one script of a classic page reads another's.
    "src/scripts/reader.ts": `declare var legacyGlobal: string;\nwindow["ran"] = (window["ran"] || []).concat(["reader saw " + legacyGlobal]);\n`,
    // A classic script can't import: said with its file.
    "src/scripts/bad.ts": `import { x } from "./helper";\nconsole.log(x);\n`,
    "src/scripts/helper.ts": `export const x = 1;\n`,
    // The project's TypeScript settings are strict, as the starter's are: a classic script still runs in sloppy mode.
    "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true, alwaysStrict: true, target: "es2022", module: "esnext" } }),
    "src/patterns/molecules/menu/menu.hbs": "<nav>menu</nav>\n",
    "src/patterns/molecules/menu/menu.md": "---\ntitle: Menu\nrequireScript:\n  first: module\n  legacy: classic\n  reader: classic\n  last: module\n---\n",
  };
  for (const [rel, text] of Object.entries(files)) await save(join(root, rel), text);
});
afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const config = validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./dist",
  scriptsDir: "./src/scripts", globalScripts: [{ src: "global", classic: false }, { src: "old-global", classic: true }],
}), "test");

describe("requiredScripts", () => {
  it("reads a list as modules, a map with each script's kind in its order", () => {
    expect(requiredScripts("---\nrequireScript: [toggle, scripts/menu.ts]\n---\n")).toEqual(["toggle", "menu"]);
    expect(requiredScripts("---\nrequireScript:\n  first: module\n  legacy: classic\n  last: module\n---\n"))
      .toEqual(["first", "classic:legacy", "last"]);
  });
});

describe("a classic script in a preview", () => {
  it("pd dev: deferred classic tag, the script at its own address, run in the listed order, sloppy and global", async () => {
    const server = await startDevServer(config, root, { port: 0, live: false });
    try {
      const base = `http://127.0.0.1:${server.port}`;
      const detail = await (await fetch(`${base}/api/component/molecules/menu`)).json() as ComponentDetailResponse;
      const tags = [...(detail.document ?? "").matchAll(/<script[^>]*src="([^"]+)"[^>]*><\/script>/g)].map(m => m[0].replace(/\?v=[^"]+/, ""));
      expect(tags).toEqual([
        `<script type="module" src="/_pd/scripts/global.js"></script>`,
        `<script defer src="/_pd/scripts/classic/old-global.js"></script>`,
        `<script type="module" src="/_pd/scripts/first.js"></script>`,
        `<script defer src="/_pd/scripts/classic/legacy.js"></script>`,
        `<script defer src="/_pd/scripts/classic/reader.js"></script>`,
        `<script type="module" src="/_pd/scripts/last.js"></script>`,
      ]);
      const classic = await (await fetch(`${base}/_pd/scripts/classic/legacy.js`)).text();
      expect(classic).toContain("var legacyGlobal");
      // Not strict, though the tsconfig says strict and alwaysStrict: the undeclared i would throw.
      expect(classic).not.toContain("use strict");
      const bad = await fetch(`${base}/_pd/scripts/classic/bad.js`);
      expect(bad.status).toBe(500);
      expect(await bad.text()).toContain(`bad.ts is loaded as a classic script, which can't import or export, and it imports "./helper": `
        + "load it as a module, or keep it to the script's own code");
      // Run as classic scripts are, one after another in one global scope: the undeclared i and the top-level var
      // only work in sloppy mode, and the reader sees the var of the script before it.
      const window: Record<string, unknown> = {};
      window["window"] = window;
      const scope = createContext(window);
      for (const id of ["legacy", "reader"]) {
        runInContext(await (await fetch(`${base}/_pd/scripts/classic/${id}.js`)).text(), scope, { filename: `${id}.js` });
      }
      expect(window["ran"]).toEqual(["classic", "reader saw from the classic script"]);
      expect(window["legacyGlobal"]).toBe("from the classic script");
    } finally { await server.close(); }
  }, 90_000);

  it("pd build: the classic script is written beside the modules, and the preview names it", async () => {
    const out = join(root, "out");
    await buildStaticSite(config, root, { outDir: out, pdVersion: "0.0.0-test", audit: false });
    expect(existsSync(join(out, "_pd", "scripts", "classic", "legacy.js"))).toBe(true);
    expect(existsSync(join(out, "_pd", "scripts", "first.js"))).toBe(true);
    const preview = await readFile(join(out, "preview", "molecules", "menu", "index.html"), "utf8");
    expect(preview).toMatch(/<script defer src="\/_pd\/scripts\/classic\/legacy\.js(\?v=[^"]+)?"><\/script>/);
  }, 120_000);
});
