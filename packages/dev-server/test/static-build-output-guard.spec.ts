// pd build empties its output folders and puts the new build in their place, so neither may be, or hold, or sit
// inside anything the build reads: every input the build stamps (patterns, styles, data, helpers, scripts, themes,
// assets, the pages, the site's head file and the config file). Nor may one be in a node_modules folder. A slip of
// the path (`--out src/_data`) must be refused before anything is written, naming what it would have hit, and leave
// that input as it was.
// Each case runs on a copy of the storefront bench with a data folder, a helpers file and a head file added.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfig, type PatternDumpConfig, type SiteConfig } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { save } from "../../../test-support/save.js";
import { itWithLinks } from "../../../test-support/symlinks.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const DATA = `{"guard":"kept"}`;
const HELPERS = `export default function (hb) { hb.registerHelper("guardKept", () => "kept"); }\n`;
const HEAD = `<meta name="guard" content="kept">\n`;
let tmp = "";

beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-output-guard-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

let n = 0;
async function benchCopy(parent = tmp): Promise<string> {
  const root = join(parent, `bench-${n++}`);
  for (const file of execFileSync("git", ["ls-files", "storefront-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const to = join(root, file.slice("storefront-bench/".length));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(repo, file), to);
  }
  await save(join(root, "src", "_data", "guard.json"), DATA);
  await save(join(root, "src", "helpers.mjs"), HELPERS);
  await save(join(root, "head.hbs"), HEAD);
  return root;
}
const config = (site: Partial<SiteConfig> = {}): PatternDumpConfig => validateConfig({
  ...benchConfig, dataDir: "./src/_data", helpers: "./src/helpers.mjs",
  site: { ...benchConfig.site!, head: "./head.hbs", ...site },
}, "test");
const build = (root: string, out: string, cfg: PatternDumpConfig = config()) =>
  buildStaticSite(cfg, root, { outDir: out, pdVersion: "0.0.0-test" });

/** Every input the bench copy was given is still there, as written. */
async function inputsKept(root: string): Promise<void> {
  expect(await readFile(join(root, "src", "_data", "guard.json"), "utf8")).toBe(DATA);
  expect(await readFile(join(root, "src", "helpers.mjs"), "utf8")).toBe(HELPERS);
  expect(await readFile(join(root, "head.hbs"), "utf8")).toBe(HEAD);
  expect((await readFile(join(root, "src", "scripts", "header-ready.ts"), "utf8")).length).toBeGreaterThan(0);
  expect((await readFile(join(root, "pages", "about.md"), "utf8")).length).toBeGreaterThan(0);
}

describe("pd build — an output folder on an input", () => {
  const cases: Array<[kind: string, path: (root: string) => string]> = [
    ["the data folder", root => join(root, "src", "_data")],
    ["the scripts folder", root => join(root, "src", "scripts")],
    ["the helpers file", root => join(root, "src", "helpers.mjs")],
    ["the site's head file", root => join(root, "head.hbs")],
    ["the pages folder", root => join(root, "pages")],
  ];

  for (const [kind, path] of cases) {
    it(`refuses --out on ${kind}, and leaves it as it was`, async () => {
      const root = await benchCopy();
      const out = path(root);
      await expect(build(root, out)).rejects.toThrow(
        `pd build: --out ${out} overlaps ${kind} ${out}, which Pattern Dump reads: choose another folder`);
      await inputsKept(root);
    }, 120_000);
  }

  it("refuses --out inside the data folder, naming the folder", async () => {
    const root = await benchCopy();
    const out = join(root, "src", "_data", "out");
    await expect(build(root, out)).rejects.toThrow(
      `pd build: --out ${out} overlaps the data folder ${join(root, "src", "_data")}, which Pattern Dump reads`);
    await inputsKept(root);
  }, 120_000);

  const siteCases: Array<[kind: string, outDir: string, path: (root: string) => string]> = [
    ["the data folder", "./src/_data", root => join(root, "src", "_data")],
    ["the scripts folder", "./src/scripts", root => join(root, "src", "scripts")],
    ["the helpers file", "./src/helpers.mjs", root => join(root, "src", "helpers.mjs")],
    ["the site's head file", "./head.hbs", root => join(root, "head.hbs")],
  ];

  it("refuses site.outDir on the folder of a file of site.pages, and leaves the file as it was", async () => {
    const root = await benchCopy();
    const changelog = join(root, "docs-out", "CHANGELOG.md");
    await save(changelog, "# 1.0.0\n");
    const cfg = config({ outDir: "./docs-out", pages: [{ from: "./docs-out/CHANGELOG.md", route: "/core-changelog/", title: "Changelog", headingOffset: 1 }] });
    await expect(build(root, join(root, "..", `wb-${n}`), cfg)).rejects.toThrow(
      `pd build: site.outDir ${join(root, "docs-out")} overlaps the file ./docs-out/CHANGELOG.md (site.pages) ${changelog}, which Pattern Dump reads: choose another folder`);
    expect(await readFile(changelog, "utf8")).toBe("# 1.0.0\n");
    await inputsKept(root);
  }, 120_000);

  it("refuses an output folder that holds the config file, which --config can put outside the root (#204)", async () => {
    const root = await benchCopy();
    const conf = join(root, "..", `conf-${n}`);
    const configFile = join(conf, "pd.config.ts");
    await save(configFile, "export default {};\n");
    await expect(buildStaticSite(config({ outDir: `../conf-${n}` }), root, { outDir: join(root, "..", `wb-${n}`), pdVersion: "0.0.0-test", configFile }))
      .rejects.toThrow(`pd build: site.outDir ${conf} overlaps the config file ${configFile}, which Pattern Dump reads: choose another folder`);
    await expect(buildStaticSite(config(), root, { outDir: conf, pdVersion: "0.0.0-test", configFile }))
      .rejects.toThrow(`pd build: --out ${conf} overlaps the config file ${configFile}, which Pattern Dump reads: choose another folder`);
    expect(await readFile(configFile, "utf8")).toBe("export default {};\n");
    await inputsKept(root);
  }, 120_000);

  it("refuses an output folder in a node_modules folder, and leaves the installed packages as they were (#204)", async () => {
    const root = await benchCopy();
    const installed = join(root, "node_modules", "some-dep", "index.js");
    await save(installed, "module.exports = 1;\n");
    const message = (name: string, out: string) =>
      `pd build: ${name} ${out} is in a node_modules folder, which holds installed packages: choose another folder, like ./dist`;
    await expect(build(root, join(root, "..", `wb-${n}`), config({ outDir: "./node_modules" })))
      .rejects.toThrow(message("site.outDir", join(root, "node_modules")));
    await expect(build(root, join(root, "..", `wb-${n}`), config({ outDir: "./node_modules/.cache/site" })))
      .rejects.toThrow(message("site.outDir", join(root, "node_modules", ".cache", "site")));
    await expect(build(root, join(root, "node_modules")))
      .rejects.toThrow(message("--out", join(root, "node_modules")));
    expect(await readFile(installed, "utf8")).toBe("module.exports = 1;\n");
    await inputsKept(root);
  }, 120_000);

  it("counts only the path below the project for a project that is itself in a node_modules folder", async () => {
    const root = await benchCopy(join(tmp, "node_modules"));
    // A folder of its own passes this check: the overlap with the data folder is what stops this build.
    await expect(build(root, join(root, "src", "_data"))).rejects.toThrow(
      `pd build: --out ${join(root, "src", "_data")} overlaps the data folder ${join(root, "src", "_data")}, which Pattern Dump reads: choose another folder`);
    // An installed package beside it is refused.
    const sibling = join(tmp, "node_modules", "other");
    await expect(build(root, sibling)).rejects.toThrow(
      `pd build: --out ${sibling} is in a node_modules folder, which holds installed packages: choose another folder, like ./dist`);
    await inputsKept(root);
  }, 120_000);

  for (const [kind, outDir, path] of siteCases) {
    it(`refuses site.outDir on ${kind}, and leaves it as it was`, async () => {
      const root = await benchCopy();
      await expect(build(root, join(root, "..", `wb-${n}`), config({ outDir }))).rejects.toThrow(
        `pd build: site.outDir ${path(root)} overlaps ${kind} ${path(root)}, which Pattern Dump reads: choose another folder`);
      await inputsKept(root);
    }, 120_000);
  }
});

describe("pd build — the output's real path, and its marker (#248)", () => {
  itWithLinks("refuses --out that reaches the data folder through a linked parent folder, as it does the folder itself", async () => {
    const root = await benchCopy();
    // A folder beside the project that is a link into it: `linked/_data` is the data folder under another name.
    const linked = join(root, "..", `linked-${n}`);
    await symlink(join(root, "src"), linked);
    const out = join(linked, "_data");
    await expect(build(root, out)).rejects.toThrow(
      `pd build: --out ${out} overlaps the data folder ${join(root, "src", "_data")}, which Pattern Dump reads: choose another folder`);
    await inputsKept(root);
  }, 120_000);

  it("writes the marker into each output it builds, with the version that wrote it", async () => {
    const root = await benchCopy();
    const out = join(root, "..", `wb-marker-${n}`);
    await build(root, out);
    const marker = { by: "pattern-dump", version: "0.0.0-test" };
    expect(JSON.parse(await readFile(join(out, "_pd", "output.json"), "utf8"))).toEqual(marker);
    expect(JSON.parse(await readFile(join(root, ".out", "site", "_pd", "output.json"), "utf8"))).toEqual(marker);
  }, 120_000);

  it("says so when it replaces a folder that holds files and no marker, and not once the folder carries one (#203)", async () => {
    const root = await benchCopy();
    const out = join(root, "..", `wb-unmarked-${n}`);
    await save(join(out, "notes.txt"), "someone's own file\n");
    const unmarked = (r: { notes: readonly string[] }) => r.notes.filter(note => note.includes("_pd/output.json"));
    const first = await build(root, out);
    expect(unmarked(first)).toEqual([`warning: --out ${out} held files without _pd/output.json, so pd build didn't write them, `
      + "and this build replaced them. A later version will refuse such a folder: build into an empty folder or one pd build wrote."]);
    expect(existsSync(join(out, "notes.txt"))).toBe(false);
    // The site's output (.out/site) was missing before the first build, and is marked now; so is the workbench's.
    expect(unmarked(await build(root, out))).toEqual([]);
  }, 240_000);
});

