// pd build --config: the config file can be outside the root, in a folder nothing else in the config names, so
// runBuild hands its path to the build, which keeps every output folder clear of it as of any other input (#204).
// Before, `pd build --root ./bench --config ./conf/pd.config.ts` with `site.outDir: "../conf"` built and deleted the
// config file. Against a copy of the storefront bench.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runBuild } from "./index.js";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-build-config-file-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("pd build --config", () => {
  it("refuses a site.outDir that holds the config file, and leaves the file as it was", async () => {
    const root = join(tmp, "bench");
    for (const file of execFileSync("git", ["ls-files", "storefront-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
      const to = join(root, file.slice("storefront-bench/".length));
      await mkdir(dirname(to), { recursive: true });
      await cp(join(repo, file), to);
    }
    // The bench's config, as a plain object (no import to resolve from outside the repository), with its site built
    // into the folder that holds it.
    const bench = await readFile(join(root, "pattern-dump.config.ts"), "utf8");
    const text = bench
      .replace(`import { defineConfig } from "@pattern-dump/config";`, "")
      .replace("export default defineConfig({", "export default ({")
      .replace(`outDir: "./.out/site"`, `outDir: "../conf"`);
    expect(text).toContain(`outDir: "../conf"`);
    const configFile = join(tmp, "conf", "pd.config.ts");
    await save(configFile, text);

    await expect(runBuild(root, configFile, { pdVersion: "0.0.0-test" })).rejects.toThrow(
      `pd build: site.outDir ${join(tmp, "conf")} overlaps the config file ${configFile}, which Pattern Dump reads: choose another folder`);
    expect(await readFile(configFile, "utf8")).toBe(text);
  }, 120_000);
});
