// A stylesheet that fails to compile when the style data is first built is said in the terminal in pd build too, not
// only in pd dev (#174, #264 review): the tracker passes its start errors up, and the server says them in every mode.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const bin = join(repo, "packages/cli/dist/index.js");
let tmp = "";

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-style-errors-"));
  await save(join(tmp, "pattern-dump.config.json"), JSON.stringify({
    sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", build: { outDir: "./built" },
    styles: { strategy: "parallel", dir: "./src/styles" },
  }));
  await save(join(tmp, "src", "patterns", "atoms", "dot", "dot.hbs"), `<span class="dot">dot</span>\n`);
  await save(join(tmp, "src", "styles", "atoms", "dot.scss"), `.dot { color: ; }\n`);
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("a stylesheet broken from the start", () => {
  it("is named in pd build's output", () => {
    const r = spawnSync(process.execPath, [bin, "build", "--no-audit"], { cwd: tmp, encoding: "utf8", timeout: 120_000, env: { ...process.env, FORCE_COLOR: "0" } });
    expect(`${r.stdout}\n${r.stderr}`).toContain("error: dot.scss: Expected expression.");
  }, 120_000);
});
