// `--out` is relative to the folder pd runs in, in pd build and pd export alike (#232); the config's own output
// folders stay relative to the project's root. Runs the built binary from a folder beside the project.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const bin = join(repo, "packages/cli/dist/index.js");
let tmp = "", project = "", here = "";

const pd = (args: string[]) => {
  const r = spawnSync(process.execPath, [bin, ...args], { cwd: here, encoding: "utf8", timeout: 120_000, env: { ...process.env, FORCE_COLOR: "0" } });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-out-base-"));
  project = join(tmp, "project");
  here = join(tmp, "elsewhere");
  await mkdir(here, { recursive: true });
  await save(join(project, "pattern-dump.config.json"), JSON.stringify({
    sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist", build: { outDir: "./built" },
    styles: { strategy: "parallel", dir: "./src/styles" },
  }));
  await save(join(project, "src", "patterns", "atoms", "dot", "dot.hbs"), `<span class="dot">dot</span>\n`);
  await save(join(project, "src", "styles", "atoms", "dot.scss"), `.dot { color: red; }\n`);
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("--out", () => {
  it("is relative to the folder pd build runs in, not to --root", () => {
    const r = pd(["build", "--root", "../project", "--out", "out-build", "--no-audit"]);
    expect(r.status, r.out).toBe(0);
    expect(existsSync(join(here, "out-build", "index.html"))).toBe(true);
    expect(existsSync(join(project, "out-build"))).toBe(false);
  }, 120_000);

  it("is relative to the folder pd export runs in too", () => {
    const r = pd(["export", "--root", "../project", "--out", "out-export"]);
    expect(r.status, r.out).toBe(0);
    expect(existsSync(join(here, "out-export"))).toBe(true);
    expect(existsSync(join(project, "out-export"))).toBe(false);
  }, 120_000);

  it("leaves the config's build.outDir relative to the root", () => {
    const r = pd(["build", "--root", "../project", "--no-audit"]);
    expect(r.status, r.out).toBe(0);
    expect(existsSync(join(project, "built", "index.html"))).toBe(true);
    expect(existsSync(join(here, "built"))).toBe(false);
  }, 120_000);
});
