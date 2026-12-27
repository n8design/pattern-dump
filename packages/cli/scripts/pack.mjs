// Build the self-contained distributable and `npm pack` it.
//
//   npm run pack:pd      → .pd-pack/pattern-dump-<version>.tgz
//
// Every @pattern-dump/* workspace package is bundled INTO the output; every third-party package stays
// a real dependency. The dependency list is not maintained by hand: it is read from esbuild's metafile
// (what the bundle actually imports) with versions from the root lockfile (what the tests ran
// against), so it cannot drift from the code.
//
// Requires a prior `npm run build` (the bundle resolves workspace packages through their dist).

import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { builtinModules } from "node:module";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const cliDir = join(repo, "packages/cli");
const outRoot = join(repo, ".pd-pack");
const stage = join(outRoot, "stage");
const dist = join(stage, "dist");

const cliPkg = JSON.parse(await readFile(join(cliDir, "package.json"), "utf8"));
const lock = JSON.parse(await readFile(join(repo, "package-lock.json"), "utf8"));
const NAME = (await readFile(join(cliDir, "src/distribution.ts"), "utf8")).match(/PD_PACKAGE_NAME = "([^"]+)"/)[1];
const VERSION = cliPkg.version;

// Packages loaded by name at runtime rather than imported statically, so the metafile cannot see them.
const RUNTIME_RESOLVED = ["axe-core"];
// Pinned to the exact version locked here, not a caret range. Every dependency whose results can decide whether a run
// passes or fails (CONTRIBUTING.md, "Pinned dependencies"): axe-core, the release the
// accessibility rule tiers were proven on (the check stops on any other), and jsdom, whose cascade is part of every
// result it gives; html-validate, whose findings decide `pd audit`; esbuild, which compiles the project's scripts and its config; node-html-parser, which reads the markup some
// findings come from. And two for their output: sharp's version is part of every image variant's key, so another
// release could encode other bytes under the same URL, and markdown-it-deflist is the syntax of every page's markdown.
// The rest only shape output and take a caret: the golden check catches what a release changes.
const EXACT = new Set(["axe-core", "esbuild", "html-validate", "jsdom", "markdown-it-deflist", "node-html-parser", "sharp"]);
// Provided by the project, not installed by Pattern Dump: sass compiles only the project's styles, so it is the
// project's own compiler, the version its own build uses (#418). npm installs it when the project has none. The floor
// is the oldest release whose ES module exports what Pattern Dump calls (NodePackageImporter, 1.72.0); 2.x is taken
// too (#424: it drops only the legacy API and the default export, neither used). verify-install.mjs builds with the
// floor and with the latest of each major.
const PEER = { sass: ">=1.72.0 <3" };

await rm(outRoot, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

// ---- 1. Bundle: the bin, the library entry, and the accessibility check's worker --------------------
// The worker is a file of its own, started by path (a11y page-pool.ts finds it beside its module or one folder up).
const builtins = new Set([...builtinModules, ...builtinModules.map(m => `node:${m}`)]);
const result = await build({
  entryPoints: { pd: join(cliDir, "src/index.ts"), index: join(cliDir, "src/lib.ts"), "page-worker": join(repo, "packages/a11y/dist/page-worker.js") },
  outdir: dist,
  bundle: true,
  platform: "node",
  format: "esm",
  // The oldest Node the package's engines take (>=22.22).
  target: "node22",
  splitting: true,
  // Beside the entries, not in a folder of their own: the CLI imports core when a command runs, so the dev server's
  // code is a chunk, and it finds the dev-ui bundle next to its own module (dev-server/src/assets.ts, `./dev-ui/`).
  chunkNames: "[name]-[hash]",
  metafile: true,
  logLevel: "warning",
  plugins: [{
    // Bundle our own packages; externalise everything else (and remember what it was).
    name: "externalise-third-party",
    setup(b) {
      b.onResolve({ filter: /^[^./]/ }, args => {
        // An absolute path is a file of ours: on Windows an entry point (D:\…) passes the filter too.
        if (args.path.startsWith("@pattern-dump/") || isAbsolute(args.path)) return undefined;
        return { path: args.path, external: true };
      });
    },
  }],
});

// ---- 2. Dependencies from what the bundle actually imports ---------------------------------------
const packageName = spec => spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
const external = new Set(RUNTIME_RESOLVED);
for (const output of Object.values(result.metafile.outputs)) {
  for (const imp of output.imports) {
    if (imp.external && !builtins.has(imp.path) && !imp.path.startsWith("node:")) external.add(packageName(imp.path));
  }
}
const dependencies = {};
const peerDependencies = {};
for (const dep of [...external].sort()) {
  if (PEER[dep]) { peerDependencies[dep] = PEER[dep]; continue; }
  // Usually hoisted to the root; a version conflict nests it under the workspace that needs it
  // (html-validate lives in packages/renderer/node_modules). Those must agree, or pin by hand.
  const versions = new Set(Object.entries(lock.packages)
    .filter(([key]) => key === `node_modules/${dep}` || (key.startsWith("packages/") && key.endsWith(`/node_modules/${dep}`)))
    .map(([, entry]) => entry.version));
  if (versions.size === 0) throw new Error(`pack: "${dep}" is imported by the bundle but not in package-lock.json`);
  if (versions.size > 1) throw new Error(`pack: workspaces lock "${dep}" at different versions (${[...versions].join(", ")})`);
  const [locked] = versions;
  dependencies[dep] = EXACT.has(dep) ? locked : `^${locked}`;
}

for (const dep of Object.keys(PEER)) {
  if (!peerDependencies[dep]) throw new Error(`pack: the peer "${dep}" is not imported by the bundle any more: remove it from PEER`);
}

// ---- 3. The dev-ui bundle, next to the binary (dev-server/src/assets.ts looks for ./dev-ui/) ----
const devUi = join(repo, "apps/dev-ui/dist");
const devUiFiles = (await readdir(devUi)).filter(f => f === "main.js" || f === "main.css");
if (devUiFiles.length !== 2) throw new Error("pack: apps/dev-ui/dist is incomplete — run `npm run build` first");
await mkdir(join(dist, "dev-ui"), { recursive: true });
for (const f of devUiFiles) await cp(join(devUi, f), join(dist, "dev-ui", f));

// ---- 3b. The pd init templates, beside dist/ (index.ts reads ../templates/ from the binary) -------
await cp(join(cliDir, "templates"), join(stage, "templates"), { recursive: true });
// ---- 3c. The JSON Schemas for editors: a page's front matter (schemas/page-frontmatter.schema.json) ----------
await cp(join(cliDir, "schemas"), join(stage, "schemas"), { recursive: true });

// ---- 4. Type declarations for the config surface ------------------------------------------------
// tsc emits config + the contracts types it references; the workspace specifier is rewritten to the
// copy inside this package, and extensionless relative specifiers gain .js so NodeNext consumers
// resolve them too.
const dtsTmp = join(outRoot, "dts");
// Through node, not node_modules/.bin, whose tsc is a shell script on Windows.
execFileSync(process.execPath, [join(repo, "node_modules/typescript/bin/tsc"),
  "-p", join(repo, "packages/config/tsconfig.json"),
  "--declaration", "--emitDeclarationOnly", "--noEmit", "false", "--outDir", dtsTmp,
], { stdio: "inherit" });
const fixSpecifiers = (text, contractsSpecifier) => text
  .replaceAll('"@pattern-dump/contracts"', `"${contractsSpecifier}"`)
  .replace(/(from |import\()"(\.\.?\/[^"]+?)(?<!\.js)"/g, '$1"$2.js"');
for (const [pkg, target] of [["config", "config"], ["contracts", "contracts"]]) {
  const srcDir = join(dtsTmp, pkg, "src");
  await mkdir(join(dist, "types", target), { recursive: true });
  for (const f of await readdir(srcDir)) {
    if (!f.endsWith(".d.ts") || f.includes(".spec.")) continue;
    const text = await readFile(join(srcDir, f), "utf8");
    await writeFile(join(dist, "types", target, f), fixSpecifiers(text, "../contracts/index.js"));
  }
}
// The entry declares as values only what dist/index.js exports at runtime (esbuild's metafile lists them), and every
// other name as a type: `export *` would also offer the config package's own functions and constants, which
// type-check in a project and are missing at runtime. verify-install.mjs checks the installed pair.
const entry = Object.values(result.metafile.outputs).find(o => o.entryPoint?.endsWith("packages/cli/src/lib.ts"));
if (!entry) throw new Error("pack: the bundle has no output for the library entry (packages/cli/src/lib.ts)");
const runtimeExports = [...entry.exports].sort();
// The types it declares are the list the library entry names (lib.ts), never `export type *` (#231).
const libSource = await readFile(join(repo, "packages/cli/src/lib.ts"), "utf8");
// Every such block, comments taken out: a second block or a comment inside the braces never drops or invents a name.
const libTypes = from => [...libSource.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")
  .matchAll(new RegExp(`export type \\{([^}]+)\\} from "@pattern-dump/${from}"`, "g"))]
  .flatMap(m => m[1].split(",").map(n => n.trim()).filter(Boolean));
const typeList = libTypes("config");
if (!typeList.length) throw new Error("pack: packages/cli/src/lib.ts names no config types (export type { … } from \"@pattern-dump/config\")");
// The answers' types, from the contracts the package ships beside the config's.
const answerTypes = libTypes("contracts");
await writeFile(join(dist, "index.d.ts"),
  `export { ${runtimeExports.join(", ")} } from "./types/config/index.js";\n` +
  `export type { ${typeList.join(", ")} } from "./types/config/index.js";\n` +
  (answerTypes.length ? `export type { ${answerTypes.join(", ")} } from "./types/contracts/index.js";\n` : ""));
await rm(dtsTmp, { recursive: true, force: true });

// ---- 5. package.json, README, LICENSE, notices, CHANGELOG -----------------------------------------
const REPO_URL = "https://github.com/pattern-dump/pattern-dump";
const pkg = {
  name: NAME,
  version: VERSION,
  description: "A workbench for HTML and CSS design systems: live component previews, docs, checks and static publishing.",
  keywords: [
    "design-system", "pattern-library", "styleguide", "patternlab", "handlebars", "scss",
    "component-library", "workbench", "living-styleguide", "accessibility", "static-site", "htwoo",
  ],
  author: { name: "Stefan Bauer (N8D e.U.)", email: "stefan.bauer@n8d.at", url: "https://n8d.at" },
  license: "MIT",
  homepage: "https://pattern-dump.design",
  repository: { type: "git", url: `git+${REPO_URL}.git` },
  bugs: `${REPO_URL}/issues`,
  funding: [
    { type: "github", url: "https://github.com/sponsors/stfbauer" },
    { type: "github", url: "https://github.com/sponsors/n8design" },
  ],
  type: "module",
  bin: { pd: "./dist/pd.js" },
  exports: {
    ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
    "./package.json": "./package.json",
    "./schemas/*": "./schemas/*",
  },
  types: "./dist/index.d.ts",
  files: ["dist", "templates", "schemas", "README.md", "LICENSE", "THIRD-PARTY-NOTICES.md", "CHANGELOG.md"],
  engines: { node: ">=22.22" },
  dependencies,
  peerDependencies,
};
await writeFile(join(stage, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
await cp(join(repo, "LICENSE"), join(stage, "LICENSE"));
await cp(join(repo, "THIRD-PARTY-NOTICES.md"), join(stage, "THIRD-PARTY-NOTICES.md"));
await cp(join(repo, "CHANGELOG.md"), join(stage, "CHANGELOG.md"));
// The npm page. Written in packages/cli/PACKAGE-README.md so it can be read and reviewed as Markdown;
// links there are absolute, because npm does not resolve links relative to the repository.
const readme = (await readFile(join(cliDir, "PACKAGE-README.md"), "utf8"))
  .replaceAll("{{name}}", NAME)
  .replaceAll("{{version}}", VERSION)
  .replaceAll("{{repo}}", REPO_URL);
if (/\{\{\w+\}\}/.test(readme)) throw new Error("pack: PACKAGE-README.md has an unknown placeholder");
await writeFile(join(stage, "README.md"), readme);

// ---- 6. npm pack ---------------------------------------------------------------------------------
// The npm that runs this script (npm run pack:pd), through node: on Windows npm is npm.cmd, which needs a shell.
const npmCli = process.env.npm_execpath;
const npm = npmCli && /\.c?js$/.test(npmCli) ? [process.execPath, [npmCli]] : ["npm", []];
const tarball = execFileSync(npm[0], [...npm[1], "pack", "--silent", "--pack-destination", outRoot], { cwd: stage, encoding: "utf8" })
  .trim().split(/\r?\n/).pop();
console.log(`packed ${join(outRoot, tarball)}`);
console.log(`  bin pd, ${Object.keys(dependencies).length} dependencies: ${Object.keys(dependencies).join(", ")}`);
console.log(`  peer: ${Object.entries(peerDependencies).map(([d, r]) => `${d} ${r}`).join(", ")}`);

