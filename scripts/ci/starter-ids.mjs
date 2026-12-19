#!/usr/bin/env node
// The examples starter's component ids, as `pd build` and `pd audit` give them, checked on the system this runs on.
// CI runs it on Windows, where a file path has `\` between its segments and an id must still have `/`: the
// workbench finds a component by its address (`pages/example`), so an id made of a Windows path is found nowhere.
//
//   node scripts/ci/starter-ids.mjs <project>          the examples starter (`pd init`)
//   node scripts/ci/starter-ids.mjs <project> --site   the website starter (`pd init --with-site --no-examples`)
//
// Checks: pd build writes the snapshot (for the website starter: the website and the workbench beside it); its tree
// names the starter's components by their / ids; each id has its api answer and its preview where the workbench asks
// for them; pd audit --format json checks the same ids, with no
// defects, and names no component with a `\`. One line per check, then the verdict; the exit code says the same.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const project = resolve(process.argv[2] ?? ".");
const withSite = process.argv.includes("--site");
const STARTER = withSite ? ["components/note"] : ["atoms/button", "molecules/search-field", "molecules/search-field/input", "pages/example"];

const failures = [];
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? `: ${detail}` : ""}`);
  if (!ok) failures.push(label);
};

// pd through node: node_modules/.bin/pd is a shell script on Windows, pd.cmd needs a shell.
const pkg = JSON.parse(await readFile(join(project, "node_modules/pattern-dump/package.json"), "utf8"));
const bin = join(project, "node_modules/pattern-dump", typeof pkg.bin === "string" ? pkg.bin : pkg.bin.pd);
const pd = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: project, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// The website starter's own build, as its npm run build: the website to site/, the workbench to dist/.
const built = withSite ? pd("build") : pd("build", "--out", "site");
check(built.status === 0, "pd build", `exit ${built.status}\n${(built.stderr || built.stdout).slice(-2000)}`);

const site = join(project, withSite ? "dist" : "site");
if (withSite && built.status === 0) {
  const home = join(project, "site", "index.html");
  check(existsSync(home), "the website's home page, site/index.html");
  check(existsSync(home) && (await readFile(home, "utf8")).includes("/components/note/"), "the home page shows the note from the workbench");
}
const read = async rel => JSON.parse(await readFile(join(site, ...rel.split("/")), "utf8"));
if (built.status === 0) {
  const tree = await read("api/tree.json");
  const ids = [];
  const walk = nodes => nodes.forEach(n => { if (n.kind === "component") ids.push(n.path); walk(n.children ?? []); });
  walk(tree.roots);
  if (withSite) {
    // The website starter's tree is its layouts, partials, views and components: no id with a \, the note among them.
    check(ids.length > 0 && ids.every(id => !id.includes("\\")) && STARTER.every(id => ids.includes(id)),
      "the tree names the starter's components by their / ids", JSON.stringify(ids));
  } else check(JSON.stringify(ids) === JSON.stringify(STARTER), "the tree names the starter's components by their / ids", JSON.stringify(ids));
  for (const id of ids) {
    for (const file of [`api/component/${id}/index.json`, `preview/${id}/index.html`]) {
      check(existsSync(join(site, ...file.split("/"))), `${file} is where the workbench asks for it`);
    }
  }
  const last = STARTER.at(-1);
  const detail = await read(`api/component/${last}/index.json`);
  check(detail.diagnostics?.length === 0 && detail.document?.length > 0, `${last} renders with no diagnostics`,
    JSON.stringify(detail.diagnostics));
  if (!withSite) check(existsSync(join(site, "_pd", "components", "atoms", "button.css")), "_pd/components/atoms/button.css");
}

const audit = pd("audit", "--format", "json");
try {
  const report = JSON.parse(audit.stdout);
  // Every id the report carries, wherever it is: a component's, an owner's, a finding's.
  const named = [];
  const walk = v => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
      if (["id", "component", "owner", "from"].includes(k) && typeof x === "string") named.push(x); else walk(x);
    }
  };
  walk(report);
  check(named.every(id => !id.includes("\\")), "pd audit names components with / ids", JSON.stringify(named.filter(id => id.includes("\\"))));
  check(report.renderOutcomes.error === 0 && report.renderOutcomes.blank === 0, "pd audit: every component renders",
    JSON.stringify(report.renderOutcomes));
  check(report.totals.defects === 0 && report.totals.components >= STARTER.length, `pd audit: ${report.totals.components} components, 0 defects`,
    report.headline);
} catch (e) {
  check(false, "pd audit --format json parses", `${String(e)}\n${(audit.stderr || audit.stdout).slice(-2000)}`);
}

console.log(failures.length ? `STARTER IDS FAILED: ${failures.join("; ")}` : `STARTER IDS PASSED on ${process.platform}${withSite ? " (website starter)" : ""}`);
process.exit(failures.length ? 1 : 0);
