// A link in a folder Pattern Dump walks (pages, patterns, styles, themes, assets) is read only when the file system
// resolves it inside the project, or inside the package folder being walked. Every link out of the project is left
// out and named. Package resolution is unaffected: a `file:` dependency outside the project and a package kept
// inside it (a submodule) both load through node_modules, links inside them included.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { collectScssFiles } from "@pattern-dump/build";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { buildStaticSite, type StaticBuildReport } from "@pattern-dump/dev-server";
import { loadPatternPackages } from "../src/packages.js";
import { resolveServerConfig } from "../src/server-config.js";
import { readPages } from "../src/storefront/pages.js";
import { discoverThemeFiles } from "../src/themes.js";
import { save } from "../../../test-support/save.js";
import { describeWithLinks as describe } from "../../../test-support/symlinks.js";

let tmp = "", project = "", outside = "", ext = "", sub = "";

const LEFT_OUT = "Pattern Dump reads only files inside the project, so it is left out; copy the file in, or remove the link";

async function write(path: string, text: string): Promise<void> {
  await mkdir(join(path, ".."), { recursive: true });
  await save(path, text);
}
const link = async (target: string, path: string): Promise<void> => {
  await mkdir(join(path, ".."), { recursive: true });
  await symlink(target, path);
};

const config = defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" }, themes: { dir: "./src/themes", default: "light" },
  assets: { dir: "./src/assets" },
  packages: ["@acme/ext", "@acme/sub"],
});

beforeAll(async () => {
  tmp = await realpath(await mkdtemp(join(tmpdir(), "pd-source-links-")));
  project = join(tmp, "site");
  outside = join(tmp, "outside");
  ext = join(tmp, "ext-ds"); // a `file:` dependency: outside the project
  sub = join(project, "vendor", "sub"); // a submodule-style package: inside it
  await write(join(outside, "secret.hbs"), "<p>outside template</p>\n");
  await write(join(outside, "secret.md"), "---\ntitle: Outside\n---\noutside page\n");
  await write(join(outside, "secret.scss"), ".outside { color: red; }\n");
  await write(join(outside, "secret.txt"), "outside asset\n");

  for (const [dir, name, id] of [[ext, "@acme/ext", "ext"], [sub, "@acme/sub", "sub"]] as const) {
    await write(join(dir, "package.json"), JSON.stringify({ name, version: "1.0.0", patternDump: { patterns: "patterns", styles: { dir: "styles" } } }));
    await write(join(dir, "patterns", "atoms", id, `${id}.hbs`), `<span class="${id}">${id}</span>\n`);
    await write(join(dir, "styles", `${id}.scss`), `.${id} { color: blue; }\n`);
    // A link inside the package, to the package's own file.
    await link(join(dir, "patterns", "atoms", id, `${id}.hbs`), join(dir, "patterns", "atoms", `${id}-alias`, `${id}-alias.hbs`));
  }
  await link(ext, join(project, "node_modules", "@acme", "ext"));
  await link(join("..", "..", "vendor", "sub"), join(project, "node_modules", "@acme", "sub"));

  await write(join(project, "shared", "inside.hbs"), "<p>inside</p>\n");
  await write(join(project, "shared", "inside.md"), "---\ntitle: Inside\n---\ninside page\n");
  await write(join(project, "shared", "inside.txt"), "inside asset\n");
  await write(join(project, "src", "patterns", "atoms", "plain", "plain.hbs"), "<p>plain</p>\n");
  await link(join(outside, "secret.md"), join(project, "src", "patterns", "atoms", "plain", "plain.md"));
  await link(join(outside, "secret.hbs"), join(project, "src", "patterns", "atoms", "out", "out.hbs"));
  await link(join(project, "shared", "inside.hbs"), join(project, "src", "patterns", "atoms", "in", "in.hbs"));
  await write(join(project, "src", "styles", "own.scss"), ".own { color: green; }\n");
  await link(join(outside, "secret.scss"), join(project, "src", "styles", "out.scss"));
  await write(join(project, "src", "themes", "light.theme.scss"), ":root { --x: 1; }\n");
  await link(join(outside, "secret.scss"), join(project, "src", "themes", "out.theme.scss"));
  await write(join(project, "src", "pages", "index.md"), "---\ntitle: Home\n---\nhome\n");
  await link(join(outside, "secret.md"), join(project, "src", "pages", "out.md"));
  await link(join(project, "shared", "inside.md"), join(project, "src", "pages", "in.md"));
  await write(join(project, "src", "assets", "own.txt"), "own asset\n");
  await link(join(outside, "secret.txt"), join(project, "src", "assets", "out.txt"));
  await link(join(project, "shared", "inside.txt"), join(project, "src", "assets", "in.txt"));
  await write(join(project, "src", "assets", "icons", "a.txt"), "icon a\n");
  await link(join(project, "src", "assets", "own.txt"), join(project, "src", "assets", "alias.txt"));
  await link(join(project, "src", "assets", "icons"), join(project, "src", "assets", "linked-icons"));
  await link(project, join(project, "src", "assets", "up"));
  await link(join(project, "src", "assets"), join(project, "src", "assets", "icons", "self"));
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const resolved = () => resolveServerConfig(validateConfig(config, "site"), project, {}, loadPatternPackages(config.packages, project));

describe("patterns", () => {
  it("leave out a template or sidecar that links out of the project, and name it", async () => {
    const dr = await buildDiscoveryMap(resolved().patternRoots);
    expect([...dr.discoveryMap.keys()].sort()).toEqual(["atoms/ext", "atoms/ext-alias", "atoms/in", "atoms/plain", "atoms/sub", "atoms/sub-alias"]);
    expect(dr.discoveryMap.get("atoms/plain")!.mdPath).toBeUndefined();
    expect(dr.refusedLinks).toEqual([
      `src/patterns/atoms/out/out.hbs is a link to ../outside/secret.hbs, outside the project: ${LEFT_OUT}`,
      `src/patterns/atoms/plain/plain.md is a link to ../outside/secret.md, outside the project: ${LEFT_OUT}`,
    ]);
  });
});

describe("stylesheets and themes", () => {
  it("leave out a stylesheet that links out of the project, and name it", async () => {
    const refused: string[] = [];
    const files = await collectScssFiles(join(project, "src", "styles"), { projectRoot: project, refused: m => refused.push(m) });
    expect(files).toEqual([join(project, "src", "styles", "own.scss")]);
    expect(refused).toEqual([`src/styles/out.scss is a link to ../outside/secret.scss, outside the project: ${LEFT_OUT}`]);
  });

  it("compile a package's stylesheets, from a `file:` dependency and from a submodule", async () => {
    for (const root of resolved().styleRoots.slice(1)) {
      expect((await collectScssFiles(root.dir, { projectRoot: project })).length, root.dir).toBe(1);
    }
  });

  it("leave out a theme that links out of the project", async () => {
    const said = vi.spyOn(console, "warn").mockImplementation(() => {});
    const logged = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect((await discoverThemeFiles([join(project, "src", "themes")], [], project)).map(t => t.name)).toEqual(["light"]);
      expect([...said.mock.calls, ...logged.mock.calls].map(c => c.join(" ")).join("\n"))
        .toContain(`src/themes/out.theme.scss is a link to ../outside/secret.scss, outside the project: ${LEFT_OUT}`);
    } finally { said.mockRestore(); logged.mockRestore(); }
  });
});

describe("pages", () => {
  it("are a problem when a page links out of the project, and read when it links inside", async () => {
    const model = await readPages(join(project, "src", "pages"), { project });
    expect(model.problems).toEqual([`out.md is a link to ../outside/secret.md, outside the project: ${LEFT_OUT}`]);
    expect([...model.files.keys()].sort()).toEqual(["/", "/in/"]);
  });
});

describe("pd build's assets", () => {
  let site = "", report: StaticBuildReport;
  beforeAll(async () => {
    site = join(tmp, "dist");
    const noPages = defineConfig({ ...config, themes: undefined, packages: undefined });
    report = await buildStaticSite(noPages, project, { outDir: site, basePath: "/", pdVersion: "0.0.0-test" });
  }, 120_000);

  it("copy a link inside its asset folder as what it points to, file or folder, never as a link", async () => {
    for (const rel of ["alias.txt", "linked-icons/a.txt", "own.txt"]) {
      expect((await lstat(join(site, "assets", rel))).isSymbolicLink(), rel).toBe(false);
    }
    expect(await readFile(join(site, "assets", "alias.txt"), "utf-8")).toBe("own asset\n");
    expect(await readFile(join(site, "assets", "linked-icons", "a.txt"), "utf-8")).toBe("icon a\n");
  });

  it("leave out, named, a link out of its asset folder, and one to a folder it is in itself", async () => {
    for (const rel of ["out.txt", "in.txt", "up", "icons/self"]) {
      await expect(lstat(join(site, "assets", rel)), rel).rejects.toThrow();
      await expect(lstat(join(site, "assets", "assets", rel)), rel).rejects.toThrow();
    }
    const within = "Pattern Dump reads only files inside its asset folder, so it is left out; add the folder it leads into to "
      + `assets.dir, such as "./node_modules/<package>/<folder>" for a package's files, or remove the link`;
    expect(report.warnings.filter(w => w.startsWith("assets: ")).sort()).toEqual([
      `assets: src/assets/icons/self is a link to src/assets, a folder it is in itself: ${within}`,
      `assets: src/assets/in.txt is a link to shared/inside.txt, outside its asset folder: ${within}`,
      // The same link again, reached through the linked folder: each path that would be written is named.
      `assets: src/assets/linked-icons/self is a link to src/assets, a folder it is in itself: ${within}`,
      `assets: src/assets/out.txt is a link to ../outside/secret.txt, outside its asset folder: ${within}`,
      `assets: src/assets/up is a link to ., outside its asset folder: ${within}`,
    ]);
  });
});
