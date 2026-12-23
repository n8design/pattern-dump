#!/usr/bin/env node
// pd dev on the examples starter, as it runs for a person: the server starts, the workbench answers, and one preview
// answers with every script and stylesheet it loads. The search field's preview has a TypeScript behaviour script
// (compiled by esbuild while pd dev runs) and its styles (sass), so a package manager that leaves out an install
// script (pnpm 10 skips esbuild's) shows here. Then pd dev is stopped.
//
//   node scripts/ci/dev-smoke.mjs <project> [port]
//
// One line per check, then the verdict; the exit code says the same.

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const project = resolve(process.argv[2] ?? ".");
const port = Number(process.argv[3] ?? 4610);
const base = `http://localhost:${port}`;
const PREVIEW = "/preview/molecules/search-field/";

const failures = [];
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? `: ${detail}` : ""}`);
  if (!ok) failures.push(label);
};

const pkg = JSON.parse(await readFile(join(project, "node_modules/pattern-dump/package.json"), "utf8"));
const bin = join(project, "node_modules/pattern-dump", typeof pkg.bin === "string" ? pkg.bin : pkg.bin.pd);
let output = "";
const dev = spawn(process.execPath, [bin, "dev", "--port", String(port), "--no-clear-screen"], { cwd: project, stdio: ["ignore", "pipe", "pipe"] });
dev.stdout.on("data", c => { output += c; });
dev.stderr.on("data", c => { output += c; });
const exited = new Promise(r => dev.on("exit", code => r(code)));

const get = async path => {
  const res = await fetch(new URL(path, base));
  return { status: res.status, type: res.headers.get("content-type") ?? "", body: await res.text() };
};

try {
  // Up when the workbench answers; a server that exits or takes over a minute is the finding.
  let home;
  const until = Date.now() + 60_000;
  while (!home && Date.now() < until && dev.exitCode === null) {
    try { home = await get("/"); } catch { await new Promise(r => setTimeout(r, 500)); }
  }
  check(home?.status === 200 && home.body.includes("<title"), "pd dev serves the workbench", home ? `status ${home.status}` : output.slice(-2000));
  if (home) {
    const tree = await get("/api/tree");
    check(tree.status === 200 && tree.body.includes("molecules/search-field"), "the workbench's tree names the starter's components", `status ${tree.status}`);
    const preview = await get(PREVIEW);
    check(preview.status === 200 && preview.body.includes("search"), `the preview ${PREVIEW}`, `status ${preview.status}`);
    const assets = [...preview.body.matchAll(/<(?:script[^>]*\bsrc|link[^>]*\brel="stylesheet"[^>]*\bhref)="([^"]+)"/g)].map(m => m[1])
      .filter(url => !/^[a-z]+:/i.test(url) || url.startsWith(base));
    check(assets.some(a => /\.js(\?|$)/.test(a)) && assets.some(a => /\.css(\?|$)/.test(a)), "the preview loads scripts and stylesheets", JSON.stringify(assets));
    for (const asset of assets) {
      const res = await get(asset);
      check(res.status === 200 && res.body.length > 0, `${asset} answers`, `status ${res.status}: ${res.body.slice(0, 300)}`);
    }
  }
} finally {
  dev.kill("SIGTERM");
  const code = await Promise.race([exited, new Promise(r => setTimeout(() => r("timeout"), 10_000))]);
  if (code === "timeout") dev.kill("SIGKILL");
  check(code !== "timeout", "pd dev stops when asked");
}

if (failures.length) {
  console.log(`\npd dev's output:\n${output.slice(-4000)}`);
  console.log(`DEV SMOKE FAILED: ${failures.join("; ")}`);
  process.exit(1);
}
console.log(`DEV SMOKE PASSED on ${process.platform}`);
