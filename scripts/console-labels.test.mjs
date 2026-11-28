// Every console line names its source ([ts], [sass], [reload], [components], [site], [images], [audit], [mcp], [pd]),
// through @pattern-dump/config/console: no line in shipped source is labelled [dev-server] any more. Checked on the
// text of every tracked source file in packages/*/src, specs and comments left out, so a new console.* call, or a
// string handed to a log callback, can't bring the old label back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "-z", ":(glob)packages/*/src/**/*.ts"], { encoding: "utf-8" })
  .split("\0").filter(f => f && !/\.(spec|test)\.ts$/.test(f));

/** The lines of `text` that carry `[dev-server]` outside a comment, as "line: text". */
export function offending(text) {
  const out = [];
  let block = false;
  text.split("\n").forEach((line, i) => {
    let rest = line;
    if (block) { if (!rest.includes("*/")) return; rest = rest.slice(rest.indexOf("*/") + 2); block = false; }
    const t = rest.trim();
    if (t.startsWith("//") || t.startsWith("*")) return;
    rest = rest.replace(/\/\*.*?\*\//g, "");
    if (rest.includes("/*")) { block = true; rest = rest.slice(0, rest.indexOf("/*")); }
    if (rest.includes("[dev-server]")) out.push(`${i + 1}: ${line.trim()}`);
  });
  return out;
}

test("the guard finds the old label in code, not in comments", () => {
  assert.deepEqual(offending('// says [dev-server] once\n/* [dev-server] */\nconsole.warn(`[dev-server] ${m}`);'), ["3: console.warn(`[dev-server] ${m}`);"]);
});

test("the source files are found", () => {
  assert.ok(files.includes("packages/dev-server/src/watch.ts"), `${files.length} files`);
});

test("no console line in packages/*/src is labelled [dev-server]", () => {
  const found = files.flatMap(f => offending(readFileSync(f, "utf-8")).map(l => `${f}:${l}`));
  assert.deepEqual(found, []);
});
