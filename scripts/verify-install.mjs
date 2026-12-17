#!/usr/bin/env node
// Prove the distributable works where it will actually be used: installed into a project OUTSIDE
// this monorepo. Nothing inside the repo can catch a layout bug — every workspace package resolves
// here whether or not the published package is complete — so this is the test for packaging.
//
//   npm run verify:install                 build, pack, `pd init` a temp project, boot and check it
//   npm run verify:install -- --keep       …and leave the temp project in place
//   node scripts/verify-install.mjs --project <dir>
//                                          check an already-provisioned project (no pack, no init)
//
// Checks: the starter tree; every shell asset route (dev-ui bundle, axe-core, rule tiers) serves;
// every starter component and variant renders with no diagnostics; both themes expose swatch tokens;
// `pd audit --format json`, read through a real pipe, parses and reports zero defects; `pd build
// --base /demo/` writes a snapshot that a plain file server serves, links included; the starter's
// TypeScript (installed by init) type-checks and compiles its behaviour scripts, which pd dev and
// pd build both serve. Then the website starter (pd init --with-site) in a project of its own: both
// addresses in pd dev, the page's inlined height fitter run on its own, the audit, npm run build put
// together as the GitHub Pages workflow does, served as plain files and read with axe in Chromium. Then a
// content-only website on that starter (pd init --styleguide), its pages checked by init and built without a workbench. Then a
// packed pattern package installed as a real copy: its compiled helpers render a page, pd dev does not
// watch it, and a TypeScript helper path stops pd dev with the named error. Last, the sass versions the peer range
// takes, each installed by the project: the latest 2.x, the latest 1.x and the oldest. Pattern Dump compiles with each.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createContext, runInContext } from "node:vm";
import WebSocket from "ws";
import { publishedValues } from "./published-values.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));
/** What `import … from "pattern-dump"` offers, by name, sorted: the public API of 1.0 (#231), the config
 *  and the answers of the machine-readable output (`pd graph --json`, describe, affected, components, checks, and
 *  `pd audit --format json`). */
const PUBLISHED_NAMES = [
  "AffectedAnswer", "AssetsConfig", "AuditJson", "ChecksAnswer", "ComponentsAnswer", "DescribeAnswer", "FeedPath",
  "ImageSettings", "PackageReference", "PatternDumpConfig", "PatternDumpConfigInput", "ProjectGraphJson",
  "ShellBrandConfig", "ShellConfig", "SiteAuthor", "SiteCategory", "SiteChecks", "SiteConfig", "SiteDates",
  "SiteFeeds", "SiteKiosk", "SiteKioskSection", "SiteMount", "SiteNavEntry", "SiteOrganization", "SitePage",
  "SiteTag", "SiteTermPages", "SkippableCheck", "StylesConfig", "SwatchSlots", "SymbolsConfig", "ThemeSwitch",
  "ThemesConfig", "defineConfig",
];
/** The dependencies whose results can decide whether a run passes or fails: pinned exactly,
 *  raised only on purpose (CONTRIBUTING.md). */
const DECIDING = ["axe-core", "esbuild", "html-validate", "jsdom", "node-html-parser"];
/** sass is the project's own (#418): a peer, from the oldest release Pattern Dump works with, through 2.x. */
const SASS_PEER = ">=1.72.0 <3";
const SASS_FLOOR = "1.72.0";
/** What the project installs for each check: the latest of each major the range takes, and the floor, pinned. */
const SASS_CHECKED = [{ spec: "^2", major: 2 }, { spec: "^1", major: 1 }, { spec: SASS_FLOOR, exact: true }];

const { values } = parseArgs({ options: { keep: { type: "boolean" }, project: { type: "string" } } });

const failures = [];
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(label);
};
const freePort = () => new Promise(resolve => {
  const srv = createServer().listen(0, "127.0.0.1", () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});

let tmp;
let project = values.project;
if (!project) {
  console.log("… npm run pack:pd");
  execFileSync("npm", ["run", "pack:pd"], { cwd: repo, stdio: "inherit" });
  const cliVersion = JSON.parse(await readFile(join(repo, "packages/cli/package.json"), "utf8")).version;
  const name = (await readFile(join(repo, "packages/cli/src/distribution.ts"), "utf8")).match(/PD_PACKAGE_NAME = "([^"]+)"/)[1];
  const tgz = join(repo, ".pd-pack", `${name}-${cliVersion}.tgz`);
  check(existsSync(tgz), `packed ${tgz}`);

  tmp = await mkdtemp(join(tmpdir(), "pd-verify-install-"));
  project = join(tmp, "demo");
  console.log(`… pd init in ${tmp}`);
  try {
    execFileSync("npx", ["--yes", `--package=${tgz}`, "pd", "init", "demo", "--yes", "--no-git", "--pd-source", tgz],
      { cwd: tmp, stdio: "inherit" });
    check(true, "pd init + npm install");
  } catch (e) {
    check(false, "pd init + npm install", String(e));
  }
}

const pd = join(project, "node_modules/.bin/pd");
check(existsSync(pd), "pd is installed in the project");

// The types offer as values only what the runtime exports: a name that type-checks must also import.
try {
  const { declared, runtime, names } = await publishedValues(project);
  check(JSON.stringify(declared) === JSON.stringify(runtime), "the types declare as values exactly what pattern-dump exports",
    `declared: ${declared.join(", ")}; runtime: ${runtime.join(", ")}`);
  // Every name the package declares is one 1.0 promises: defineConfig and the config types, never the config package's
  // own functions and constants (#231). A name added here is a deliberate change to the public API.
  check(JSON.stringify(names) === JSON.stringify(PUBLISHED_NAMES), "pattern-dump declares exactly the names 1.0 promises",
    `declared: ${names.join(", ")}`);
} catch (e) {
  check(false, "the types declare as values exactly what pattern-dump exports, and only the names 1.0 promises", String(e).slice(0, 500));
}
// What `helpers` means, as 1.0 words it (#245), in the declaration a project's editor shows.
try {
  const configTypes = await readFile(join(project, "node_modules/pattern-dump/dist/types/config/index.d.ts"), "utf8");
  check(configTypes.includes("Helpers for the project's template engine (Handlebars in 1.0)"), "the helpers key is described as 1.0 words it");
} catch (e) {
  check(false, "the helpers key is described as 1.0 words it", String(e).slice(0, 500));
}

// sharp, as the project installed it: the exact version Pattern Dump pins, with a binary for this platform. An
// image in the project's assets is asked for as a variant below, which only works if sharp loads here.
const { SHARP_VERSION, imageVariantKey } = await import(join(repo, "packages/build/dist/index.js"));
const { imageUrl } = await import(join(repo, "packages/contracts/dist/index.js"));
const sharpPkg = JSON.parse(await readFile(join(project, "node_modules/sharp/package.json"), "utf8").catch(() => "{}"));
const pdPkg = JSON.parse(await readFile(join(project, "node_modules/pattern-dump/package.json"), "utf8").catch(() => "{}"));
check(sharpPkg.version === SHARP_VERSION && pdPkg.dependencies?.sharp === SHARP_VERSION,
  `sharp ${SHARP_VERSION} is installed, pinned exactly`, `installed ${sharpPkg.version}, pattern-dump asks for ${pdPkg.dependencies?.sharp}`);
// Every dependency that can decide pass or fail, pinned exactly: a fresh install can't fail a run another passed.
const ranged = DECIDING.filter(dep => !/^\d+\.\d+\.\d+$/.test(pdPkg.dependencies?.[dep] ?? ""));
check(ranged.length === 0, `${DECIDING.join(", ")} are pinned exactly`,
  ranged.map(dep => `${dep}: ${pdPkg.dependencies?.[dep] ?? "missing"}`).join(", "));
// sass is the project's, not Pattern Dump's: a peer, which npm installed into the project beside it.
check(pdPkg.peerDependencies?.sass === SASS_PEER && pdPkg.dependencies?.sass === undefined
  && existsSync(join(project, "node_modules/sass/package.json")),
  `sass is a peer (${SASS_PEER}), installed into the project`,
  `peer ${pdPkg.peerDependencies?.sass}, dependency ${pdPkg.dependencies?.sass}`);
// "$schema" is a key of the config's type, as the validator takes it: a .ts config that sets it type-checks.
try {
  const ts = createRequire(import.meta.url)("typescript");
  const dir = await mkdtemp(join(project, ".pd-schema-key-"));
  try {
    const file = join(dir, "schema-key.mts");
    // And `pd audit --format json`'s type is what it prints, its version included (AuditJson).
    await writeFile(file, `import type { AuditJson, PatternDumpConfig } from "pattern-dump";\nconst key: keyof PatternDumpConfig = "$schema";\n`
      + `const version: AuditJson["version"] = 1;\nvoid key; void version;\n`);
    const program = ts.createProgram([file], { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
      target: ts.ScriptTarget.ES2022, noEmit: true, skipLibCheck: true, types: [] });
    const errors = ts.getPreEmitDiagnostics(program).filter(d => d.file?.fileName === file);
    check(errors.length === 0, "a config's $schema type-checks, and AuditJson has its version", errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, " ")).join("; "));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
} catch (e) {
  check(false, "a config's $schema type-checks, and AuditJson has its version", String(e).slice(0, 500));
}
const photo = join(repo, "packages/build/test/fixtures/images/photo.jpg");
await mkdir(join(project, "assets", "images"), { recursive: true });
await cp(photo, join(project, "assets", "images", "verify.jpg"));
const variant = imageUrl("images/verify", imageVariantKey(await readFile(photo), 240, { quality: 75, effort: 4 }), 240);

let server;
if (failures.length === 0) {
  const port = await freePort();
  const wsPort = await freePort();
  server = spawn(pd, ["dev", "--port", String(port), "--ws-port", String(wsPort)], { cwd: project, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout.on("data", d => { log += d; });
  server.stderr.on("data", d => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  const get = p => fetch(`${base}${p}`);

  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    up = await get("/api/version").then(r => r.ok, () => false);
    if (!up) await new Promise(r => setTimeout(r, 500));
  }
  check(up, "pd dev boots", log.slice(-2000));

  if (up) {
    const tree = await (await get("/api/tree")).json();
    const ids = [];
    const walk = nodes => nodes.forEach(n => { if (n.kind === "component") ids.push(n.path); walk(n.children ?? []); });
    walk(tree.roots);
    check(JSON.stringify(ids) === JSON.stringify(["atoms/button", "molecules/search-field", "molecules/search-field/input", "pages/example"]),
      "the starter tree", JSON.stringify(ids));

    for (const [route, min] of [["/_pd/main.js", 10_000], ["/_pd/main.css", 1_000], ["/_pd/axe-core.js", 100_000], ["/_pd/rule-tiers.json", 50], ["/_pd/shiki.css", 1], ["/_pd/code.css", 500]]) {
      const res = await get(route);
      const size = (await res.arrayBuffer()).byteLength;
      check(res.ok && size >= min, `serves ${route}`, `${res.status}, ${size} bytes`);
    }

    for (const [id, variant] of [["atoms/button"], ["atoms/button", "secondary"], ["atoms/button", "icon"],
      ["molecules/search-field"], ["molecules/search-field/input"], ["pages/example"]]) {
      const label = variant ? `${id}~${variant}` : id;
      const res = await get(`/api/component/${id}${variant ? `?variant=${variant}` : ""}`);
      const detail = res.ok ? await res.json() : null;
      check(res.ok && detail.diagnostics.length === 0 && detail.document.length > 0,
        `${label} renders with no diagnostics`, detail ? JSON.stringify(detail.diagnostics) : `HTTP ${res.status}`);
    }

    const search = await (await get("/api/component/molecules/search-field")).json();
    const script = await get("/_pd/scripts/search-field.js");
    check(search.document.includes('src="/_pd/scripts/search-field.js') && script.ok && (await script.text()).includes("form.search-field"),
      "search-field loads its compiled behaviour script", `HTTP ${script.status}`);

    const image = await get(variant);
    const webp = Buffer.from(await image.arrayBuffer());
    check(image.ok && image.headers.get("content-type") === "image/webp" && webp.subarray(8, 12).toString("latin1") === "WEBP",
      "an image variant is encoded by the installed sharp", `HTTP ${image.status}: ${image.ok ? "" : webp.toString("utf8").slice(0, 300)}`);

    const themes = await (await get("/api/themes")).json();
    check(themes.length === 2 && themes.every(t => Object.values(t.tokens ?? {}).every(v => v !== null)),
      "both themes expose swatch tokens", JSON.stringify(themes));
  }

  // Through a real shell pipe: how CI consumes the report.
  try {
    const json = execFileSync("bash", ["-o", "pipefail", "-c", `"${pd}" audit --format json 2>/dev/null | cat`], { cwd: project, encoding: "utf8" });
    const report = JSON.parse(json);
    // Every component the starter has, whatever their number (a new starter component must not break this): 0 defects.
    check(report.totals.defects === 0 && report.totals.components > 0, `pd audit: ${report.totals.components} components, 0 defects`, report.headline);
    check(report.version === 1, "pd audit --format json says its version, 1", `version: ${report.version}`);
  } catch (e) {
    check(false, "pd audit --format json parses through a pipe", String(e).slice(0, 500));
  }
}

server?.kill();

// The starter's own TypeScript setup, with the TypeScript `pd init` installed into the project.
if (failures.length === 0) {
  for (const script of ["typecheck", "build:scripts"]) {
    try {
      execFileSync("npm", ["run", script], { cwd: project, stdio: "pipe" });
      check(true, `npm run ${script}`);
    } catch (e) {
      check(false, `npm run ${script}`, String(e.stdout ?? e).slice(0, 800));
    }
  }
  check(["search-field.js", "search-field.d.ts"].every(f => existsSync(join(project, "lib/scripts", f))),
    "build:scripts writes lib/scripts JavaScript and declarations");
}

// pd build: the installed package produces a static snapshot that a plain file server serves.
if (failures.length === 0) {
  const site = join(project, "site");
  try {
    execFileSync(pd, ["build", "--out", "site", "--base", "/demo/"], { cwd: project, stdio: "pipe" });
    check(true, "pd build --base /demo/");
  } catch (e) {
    check(false, "pd build --base /demo/", String(e.stderr ?? e).slice(0, 800));
  }
  const port = await freePort();
  const fileServer = spawn(process.execPath, [join(repo, "apps/dev-ui/e2e/static-server.mjs"), "--dir", site, "--base", "/demo/", "--port", String(port)], { stdio: "ignore" });
  const staticGet = p => fetch(`http://127.0.0.1:${port}/demo/${p}`);
  let served = false;
  for (let i = 0; i < 40 && !served; i++) {
    served = await staticGet("index.html").then(r => r.ok, () => false);
    if (!served) await new Promise(r => setTimeout(r, 250));
  }
  check(served, "the snapshot is served as plain files");
  if (served) {
    const shell = await (await staticGet("atoms/button")).text();
    check(shell.includes('"mode":"static"') && /src="\/demo\/_pd\/main\.js\?v=[0-9a-f]{10}"/.test(shell), "a route's shell page is the static shell under /demo/");
    for (const file of ["api/tree.json", "api/component/atoms/button/index.json", "preview/atoms/button/index.html",
      "_pd/main.js", "_pd/components/atoms/button.css", "_pd/themes/light.css", "api/audit.json",
      "_pd/scripts/search-field.js"]) {
      const res = await staticGet(file);
      check(res.ok && (await res.arrayBuffer()).byteLength > 0, `static ${file}`, `HTTP ${res.status}`);
    }
    const preview = await (await staticGet("preview/atoms/button/index.html")).text();
    check(preview.includes('href="/demo/_pd/components/atoms/button.css"'), "preview links carry the base path");
  }
  fileServer.kill();
}

// The website starter, from the installed package: `pd init --with-site` in a project of its own (the
// demo above stays the examples starter, whose tree is checked exactly). pd dev serves the website on
// live.localhost and the workbench on pd.localhost and prints both addresses; the page's height fitter is
// inlined from the packed bundle, so it is run on its own here, in an empty context, the way a browser runs
// the page's script. Then `npm run build`, the two output roots put together as the GitHub Pages workflow
// does (the workbench under /workbench/), served as plain files, and read in Chromium with axe-core.
if (failures.length === 0 && tmp) {
  const cliVersion = JSON.parse(await readFile(join(repo, "packages/cli/package.json"), "utf8")).version;
  const name = (await readFile(join(repo, "packages/cli/src/distribution.ts"), "utf8")).match(/PD_PACKAGE_NAME = "([^"]+)"/)[1];
  const source = join(repo, ".pd-pack", `${name}-${cliVersion}.tgz`);
  const starter = join(tmp, "website");
  const inited = spawnSync("npx", ["--yes", `--package=${source}`, "pd", "init", "website", "--yes", "--no-git", "--no-examples", "--with-site", "--pd-source", source],
    { cwd: tmp, encoding: "utf8" });
  const initLog = `${inited.stdout}${inited.stderr}`;
  check(inited.status === 0, "pd init --with-site + npm install", initLog.slice(-800));
  // Pattern Dump's own install scripts are allowed in the package.json init writes (allowScripts), so npm has
  // nothing to warn about.
  check(!initLog.includes("install-scripts"), "npm doesn't warn about Pattern Dump's install scripts", initLog.split("\n").filter(l => l.includes("install-scripts")).join("\n"));
  check(initLog.includes("The GitHub Pages workflow installs with npm ci, which can't reach it"),
    "pd init warns that the workflow can't install a local-file dependency", initLog.slice(-800));
  check(initLog.includes("the website at http://live.localhost:4000/, the workbench at http://pd.localhost:4000/"),
    "pd init's next steps name the website's and the workbench's addresses", initLog.slice(-400));
  const spd = join(starter, "node_modules/.bin/pd");

  const port = await freePort();
  const wsPort = await freePort();
  const dev = spawn(spd, ["dev", "--port", String(port), "--ws-port", String(wsPort)], { cwd: starter, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  dev.stderr.on("data", d => { log += d; });
  const ready = new Promise(resolve => {
    dev.stdout.on("data", d => { log += d; if (log.includes("[pd] Ready in")) resolve(true); });
    dev.once("exit", () => resolve(false));
  });
  check(await ready, "pd dev starts on the website starter", log.slice(-1500));
  check(log.includes(`[site] Website:   http://live.localhost:${port}/\n[pd] Workbench: http://pd.localhost:${port}/\n`),
    "pd dev prints the website's and the workbench's addresses", log.slice(-1500));
  // fetch() ignores an overridden Host header, so the hosts are asked for through node:http.
  const onHost = (host, path) => new Promise(resolve => {
    request({ host: "127.0.0.1", port, path, headers: { host: `${host}:${port}` } }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", c => { body += c; });
      res.on("end", () => resolve({ status: res.statusCode, body }));
    }).on("error", e => resolve({ status: 0, body: String(e) })).end();
  });
  const page = await onHost("live.localhost", "/");
  check(page.status === 200 && page.body.includes(`<aside class="note note-tip" role="note">`),
    "pd dev serves the home page on live.localhost, with its placed note", `${page.status} ${page.body.slice(0, 300)}`);
  check(page.body.includes(`<iframe src="/preview/components/note/"`) && page.body.includes(`href="http://pd.localhost:${port}/components/note/"`),
    "the page's live example is a frame with a workbench link");
  const missing = await onHost("live.localhost", "/no-such-page/");
  check(missing.status === 404 && missing.body.includes("Page not found"), "an unknown address gets the 404 page, with status 404", String(missing.status));
  const workbench = await onHost("pd.localhost", "/");
  check(workbench.status === 200 && workbench.body.includes('<div id="app"'), "pd dev serves the workbench on pd.localhost");

  // The inlined fitter, run alone: accept, park at the steady height, ignore, start over after reset.
  const start = page.body.indexOf("var createHeightFitter=(") + "var createHeightFitter=(".length;
  const end = page.body.indexOf(");var fitter=", start);
  try {
    const factory = runInContext(`(${page.body.slice(start, end)})`, createContext({ WeakMap, WeakSet }));
    const writes = [];
    const fit = factory({ write: (_f, h) => writes.push(h) });
    const frame = {};
    const accepted = [200, 900, 900, 1800, 3600, 7200].map(h => fit.accept(frame, h));
    fit.reset(frame);
    accepted.push(fit.accept(frame, 300));
    check(start > 23 && JSON.stringify({ writes, accepted }) === JSON.stringify({ writes: [200, 900, 900, 1800, 900, 300], accepted: [true, true, true, true, true, false, true] }),
      "the page's inlined height fitter runs on its own", JSON.stringify({ writes, accepted }));
  } catch (e) {
    check(false, "the page's inlined height fitter runs on its own", String(e).slice(0, 500));
  }
  dev.kill();

  try {
    const json = execFileSync("bash", ["-o", "pipefail", "-c", `"${spd}" audit --format json 2>/dev/null | cat`], { cwd: starter, encoding: "utf8" });
    const report = JSON.parse(json);
    check(report.totals.defects === 0 && report.totals.components > 0, `pd audit on the website starter: ${report.totals.components} components, 0 defects`, report.headline);
  } catch (e) {
    check(false, "pd audit on the website starter", String(e).slice(0, 500));
  }

  const built = spawnSync("npm", ["run", "build"], { cwd: starter, encoding: "utf8" });
  check(built.status === 0, "npm run build on the website starter", `${built.stdout}${built.stderr}`.slice(-800));
  check(!`${built.stdout}${built.stderr}`.includes("add its rule"),
    "the build doesn't ask for the workbench's robots rule: the website's robots.txt carries it", `${built.stdout}`.slice(-800));
  // A new site starts inside its design system: no class on its pages that the style guide doesn't define.
  check(built.stdout.includes("classes: every class on the site's pages is the style guide's"),
    "the website starter's pages carry only the style guide's classes", built.stdout.split("\n").filter(l => /class/.test(l)).join("\n").slice(-800));
  check(existsSync(join(starter, "site", "llms.txt")), "the website starter's build writes llms.txt");
  // Pagefind is a devDependency of a new website (pinned), so its build writes the search index.
  check(existsSync(join(starter, "site", "_pd", "search", "pagefind.js")), "the website starter's build writes its search index", built.stdout.slice(-400));
  // As the workflow does it: the website at the root, the workbench copied in under /workbench/.
  const out = join(tmp, "website-pages");
  await cp(join(starter, "site"), out, { recursive: true });
  await cp(join(starter, "dist"), join(out, "workbench"), { recursive: true });
  const robots = existsSync(join(out, "robots.txt")) ? await readFile(join(out, "robots.txt"), "utf8") : "";
  check(robots === "User-agent: *\nDisallow: /preview/\nDisallow: /workbench/preview/\n", "the website's robots.txt keeps the workbench's previews out", JSON.stringify(robots));
  const home = existsSync(join(out, "index.html")) ? await readFile(join(out, "index.html"), "utf8") : "";
  check(home.includes('href="/workbench/components/note/"') && !home.includes("data-pd-live"),
    "the built page links into the workbench at /workbench/, with no live client");

  const sport = await freePort();
  const fileServer = spawn(process.execPath, [join(repo, "apps/dev-ui/e2e/static-server.mjs"), "--dir", out, "--port", String(sport)], { stdio: "ignore" });
  const origin = `http://127.0.0.1:${sport}`;
  let served = false;
  for (let i = 0; i < 40 && !served; i++) {
    served = await fetch(`${origin}/`).then(r => r.ok, () => false);
    if (!served) await new Promise(r => setTimeout(r, 250));
  }
  check(served, "the assembled site is served as plain files");
  if (served) {
    const wb = await fetch(`${origin}/workbench/components/note/`);
    check(wb.ok && (await wb.text()).includes('"basePath":"/workbench/"'), "the workbench is served under /workbench/, built for that path");
    const lost = await fetch(`${origin}/no-such-page/`);
    check(lost.status === 404 && (await lost.text()).includes("Page not found"), "a missing address gets the built 404 page");
    // axe in a real browser (colour contrast needs layout), with the axe-core the built workbench ships.
    const axe = await readFile(join(out, "workbench", "_pd", "axe-core.js"), "utf8").catch(() => "");
    check(axe.length > 100_000, "the built workbench ships axe-core");
    const { chromium } = await import(join(repo, "node_modules", "playwright", "index.mjs"));
    const browser = await chromium.launch();
    try {
      const tab = await browser.newPage();
      for (const path of ["/", "/about/", "/404.html"]) {
        await tab.goto(`${origin}${path}`, { waitUntil: "load" });
        await tab.addScriptTag({ content: axe });
        const violations = await tab.evaluate(async () => (await globalThis.axe.run(globalThis.document, { resultTypes: ["violations"] }))
          .violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(", ")}`));
        check(violations.length === 0, `axe finds no violation on the built ${path}`, violations.join("; "));
      }
    } finally {
      await browser.close();
    }
  }
  fileServer.kill();
}

// A content-only website on the starter above (`pd init --styleguide ../website`), as the getting started guide sets one
// up: the style guide is a pattern package as init made it (its patternDump field, the same folders as its config),
// and the site is pages and a config. Init checks its pages with the style guide; its build writes the website only
// (build.workbench: false), checked as always, with its search index.
if (failures.length === 0 && tmp) {
  const cliVersion = JSON.parse(await readFile(join(repo, "packages/cli/package.json"), "utf8")).version;
  const name = (await readFile(join(repo, "packages/cli/src/distribution.ts"), "utf8")).match(/PD_PACKAGE_NAME = "([^"]+)"/)[1];
  const source = join(repo, ".pd-pack", `${name}-${cliVersion}.tgz`);
  const guide = join(tmp, "website");
  const manifest = JSON.parse(await readFile(join(guide, "package.json"), "utf8"));
  const expected = {
    patterns: "src/patterns", styles: { dir: "src/styles", documentBase: ["base"] },
    themes: { dir: "themes", default: "system", switch: "attribute" }, scripts: "src/scripts", assets: ["assets"],
  };
  check(JSON.stringify(manifest.patternDump) === JSON.stringify(expected), "pd init writes the patternDump field, naming its config's folders",
    JSON.stringify(manifest.patternDump));
  const siteDir = join(tmp, "site");
  const inited = spawnSync("npx", ["--yes", `--package=${source}`, "pd", "init", "site", "--styleguide", "./website", "--yes", "--no-git", "--pd-source", source],
    { cwd: tmp, encoding: "utf8" });
  const initLog = `${inited.stdout}${inited.stderr}`;
  check(inited.status === 0, "pd init --styleguide + npm install", initLog.slice(-800));
  check(!initLog.includes(`has no "patternDump" field`), "pd init --styleguide on a style guide init made: no warning about the field", initLog.slice(-800));
  // The folder name "website" is generic, so the style guide's package is scoped by the folder it is in.
  check(initLog.includes(`✓ every page renders with ${manifest.name}`), "pd init --styleguide checks the pages with the style guide", initLog.slice(-800));
  const sitePkg = JSON.parse(await readFile(join(siteDir, "package.json"), "utf8").catch(() => "{}"));
  check(sitePkg.devDependencies?.[manifest.name] === "file:../website" && /^\d+\.\d+\.\d+$/.test(sitePkg.devDependencies?.pagefind ?? ""),
    "the site depends on the style guide's folder, and on Pagefind pinned exactly", JSON.stringify(sitePkg.devDependencies));
  check(["src", "themes", "assets", ".github"].every(d => !existsSync(join(siteDir, d))), "the site holds no components, themes, assets or workflow of its own");
  const built = spawnSync("npm", ["run", "build"], { cwd: siteDir, encoding: "utf8" });
  check(built.status === 0, "npm run build on the site", `${built.stdout}${built.stderr}`.slice(-800));
  check(built.stdout.includes("workbench: not built (build.workbench: false)") && !existsSync(join(siteDir, "dist")),
    "the site's build writes no workbench", built.stdout.slice(-800));
  check(built.stdout.includes("classes: every class on the site's pages is the style guide's"),
    "the site's pages carry only the style guide's classes", built.stdout.split("\n").filter(l => /class/.test(l)).join("\n").slice(-800));
  const home = await readFile(join(siteDir, "site", "index.html"), "utf8").catch(() => "");
  check(home.includes(`<header class="site-header">`) && home.includes("<title>Home · "),
    "the site's home page renders through the style guide's skin", home.slice(0, 400));
  check(existsSync(join(siteDir, "site", "_pd", "search", "pagefind.js")), "the site's build writes its search index");
}

// A packed pattern package, installed as a real copy (as from a registry) into a second project outside
// the repo: the package bench's skin, with its compiled helpers. A storefront page renders with them;
// pd dev says the package is an installed copy and does not watch it; and the same package naming a
// TypeScript helper stops pd dev at startup with the named error.
if (failures.length === 0 && tmp) {
  execFileSync("npm", ["run", "build"], { cwd: join(repo, "package-bench"), stdio: "pipe" });
  execFileSync("npm", ["pack", "--pack-destination", tmp], { cwd: join(repo, "package-bench", "vendor", "fixture-skin"), stdio: "pipe" });
  const site = join(tmp, "pkgsite");
  await mkdir(join(site, "src", "patterns"), { recursive: true });
  await mkdir(join(site, "src", "styles"), { recursive: true });
  await mkdir(join(site, "pages"), { recursive: true });
  await writeFile(join(site, "package.json"), JSON.stringify({ name: "pkgsite", private: true, type: "module" }));
  await writeFile(join(site, "pattern-dump.config.json"), JSON.stringify({
    sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
    styles: { strategy: "parallel", dir: "./src/styles" }, packages: ["pd-fixture-skin"],
    site: { pagesDir: "./pages", outDir: "./site", workbenchUrl: "https://workbench.example.test/", globals: { title: "Installed", footer: "From a packed package." } },
  }));
  await writeFile(join(site, "pages", "index.md"), "---\ntitle: Installed site\n---\n\nA page in the installed skin.\n");
  execFileSync("npm", ["install", "--no-audit", "--no-fund", join(tmp, "pd-fixture-skin-1.0.0.tgz")], { cwd: site, stdio: "pipe" });
  const installed = join(site, "node_modules", "pd-fixture-skin");
  check(existsSync(join(installed, "dist", "helpers.js")) && !lstatSync(installed).isSymbolicLink(),
    "the packed skin is installed as a real copy, with its compiled helpers");

  const port = await freePort();
  const wsPort = await freePort();
  const dev = spawn(pd, ["dev", "--port", String(port), "--ws-port", String(wsPort)], { cwd: site, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  dev.stderr.on("data", d => { log += d; });
  const ready = new Promise(resolve => {
    dev.stdout.on("data", d => { log += d; if (log.includes("[pd] Ready in")) resolve(true); });
    dev.once("exit", () => resolve(false));
  });
  check(await ready, "pd dev starts on the installed copy", log.slice(-1500));
  check(log.includes("[components] pattern package pd-fixture-skin@1.0.0: an installed copy, not watched"),
    "pd dev says the installed copy is not watched", log.slice(-1500));
  const page = await new Promise(resolve => {
    request({ host: "127.0.0.1", port, path: "/", headers: { host: `live.localhost:${port}` } }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", c => { body += c; });
      res.on("end", () => resolve({ status: res.statusCode, body }));
    }).on("error", e => resolve({ status: 0, body: String(e) })).end();
  });
  check(page.status === 200 && page.body.includes(`<h1 class="sk-title">INSTALLED SITE</h1>`),
    "a storefront page renders with the installed package's compiled helper", `${page.status} ${page.body.slice(0, 300)}`);

  // An edit to the project's page sends its page-changed, and nothing else arrives before it. The installed
  // copy is edited first, so a message from it could come first, but nothing here can prove it sends none:
  // across processes there is no barrier, and changes in two folders are not ordered, so a late message
  // goes unseen. That the installed copy is not watched is proved by the check above ("pd dev says the
  // installed copy is not watched", read from the watch list) and by packages/dev-server/test/
  // package-watch.spec.ts (in process, with the watcher's hook).
  const ws = new WebSocket(`ws://127.0.0.1:${wsPort}`);
  const messages = [];
  ws.on("message", d => messages.push(String(d)));
  await new Promise((resolve, reject) => { ws.once("open", resolve); ws.once("error", reject); });
  const pageChanged = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no page-changed within 5000 ms; got ${JSON.stringify(messages)}`)), 5_000);
    ws.on("message", d => { if (String(d).includes(`"page-changed"`)) { clearTimeout(timer); resolve(); } });
  });
  await writeFile(join(installed, "patterns", "layouts", "page", "page.hbs"), "<!-- edited in node_modules -->\n", { flag: "a" });
  await writeFile(join(site, "pages", "index.md"), "\nEdited.\n", { flag: "a" });
  try {
    await pageChanged;
    // What was sent, by type and route: every live-reload message also carries the generation it belongs
    // to, which differs on every run and is not what this checks (the other live-reload specs leave it
    // out the same way). The one message so far is the project page's own.
    const sent = messages.map(m => JSON.parse(m)).filter(m => m.type !== "hello").map(({ type, route }) => ({ type, route }));
    check(JSON.stringify(sent) === JSON.stringify([{ type: "page-changed", route: "/" }]),
      "an edit to the project's page sends its page-changed, and nothing else arrives before it", JSON.stringify(messages));
  } catch (e) {
    check(false, "an edit to the project's page sends its page-changed, and nothing else arrives before it", String(e));
  }
  ws.close();
  dev.kill();

  // The same package naming its TypeScript helper source instead.
  const manifestFile = join(installed, "package.json");
  const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  manifest.patternDump.helpers = "helpers/index.ts";
  await writeFile(manifestFile, JSON.stringify(manifest, null, 2));
  const failed = spawnSync(pd, ["dev", "--port", String(await freePort()), "--ws-port", String(await freePort())], { cwd: site, encoding: "utf8", timeout: 30_000 });
  const named = `pattern package "pd-fixture-skin": its helpers are TypeScript (helpers/index.ts), which Node does not load from an installed package. Ship compiled helpers`;
  check(failed.status !== 0 && `${failed.stdout}${failed.stderr}`.includes(named),
    "a TypeScript helper path stops pd dev at startup with the named error", `${failed.status} ${(failed.stderr ?? "").slice(0, 500)}`);
}

// Each sass the peer range takes, as a project that installs it has it: npm takes it without a peer warning, Pattern
// Dump uses the project's copy (none of its own), and pd build compiles the starter's styles with it.
for (const { spec, major, exact } of SASS_CHECKED) {
  if (failures.length !== 0 || !tmp) break;
  const name = `sass@${spec}`;
  try {
    const installed = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--save-dev", ...(exact ? ["--save-exact"] : []), name],
      { cwd: project, encoding: "utf8" });
    check(installed.status === 0 && !/ERESOLVE|peer dependency/i.test(`${installed.stdout}${installed.stderr}`),
      `npm installs ${name} beside pattern-dump without a peer warning`, `${installed.status} ${(installed.stderr ?? "").slice(0, 800)}`);
    // sass exports no package.json: its version is read from the project's copy, and Pattern Dump has none of its own.
    const version = JSON.parse(await readFile(join(project, "node_modules/sass/package.json"), "utf8")).version;
    const own = existsSync(join(project, "node_modules/pattern-dump/node_modules/sass"));
    const right = exact ? version === spec : Number(version.split(".")[0]) === major;
    check(right && !own, `pattern-dump uses the project's sass ${version} (${name})`, `project ${version}, own copy ${own}`);
    const out = `site-sass-${version}`;
    execFileSync(pd, ["build", "--out", out], { cwd: project, stdio: "pipe" });
    const css = await readFile(join(project, out, "_pd/components/atoms/button.css"), "utf8").catch(() => "");
    check(css.length > 0, `pd build with sass ${version}`, `no ${out}/_pd/components/atoms/button.css`);
  } catch (e) {
    check(false, `pd build with ${name}`, String(e.stderr ?? e).slice(0, 800));
  }
}

if (tmp && !values.keep) await rm(tmp, { recursive: true, force: true });
else if (tmp) console.log(`kept ${project}`);

console.log(failures.length ? `\n✗ ${failures.length} check(s) failed` : "\n✓ the installed package works");
process.exit(failures.length ? 1 : 0);
