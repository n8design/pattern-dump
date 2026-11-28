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

/**
 * `text` with every comment blanked out, line breaks kept, so a comment opener inside a string (a glob such as
 * "**" + "/*") is read as text and a label in a trailing comment as a comment. Strings, template literals (with their
 * ${} expressions) and regular expression literals are kept as code.
 */
export function code(text) {
  const blank = s => s.replace(/[^\n]/g, " ");
  const templates = []; // one entry per open template literal: the brace depth inside its current ${}
  let out = "";
  let prev = ""; // the last character of code that isn't white space, to tell a regex from a division
  let i = 0;
  /** The index past the end of a literal that started before `j` and ends at `close` (or at a line break). */
  const past = (j, close, stopAtLine) => {
    while (j < text.length && !close(j) && !(stopAtLine && text[j] === "\n")) j += text[j] === "\\" ? 2 : 1;
    return j;
  };
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === "/" && n === "/") {
      const e = text.indexOf("\n", i);
      const j = e < 0 ? text.length : e;
      out += blank(text.slice(i, j)); i = j; continue;
    }
    if (c === "/" && n === "*") {
      const e = text.indexOf("*/", i + 2);
      const j = e < 0 ? text.length : e + 2;
      out += blank(text.slice(i, j)); i = j; continue;
    }
    if (c === "'" || c === '"') {
      const j = past(i + 1, k => text[k] === c, true);
      out += text.slice(i, j + 1); i = j + 1; prev = c; continue;
    }
    if (c === "`" || (c === "}" && templates.length > 0 && templates[templates.length - 1] === 0)) {
      if (c === "}") templates.pop();
      const j = past(i + 1, k => text[k] === "`" || (text[k] === "$" && text[k + 1] === "{"), false);
      if (text[j] === "$") { templates.push(0); out += text.slice(i, j + 2); i = j + 2; prev = "{"; continue; }
      out += text.slice(i, j + 1); i = j + 1; prev = "`"; continue;
    }
    if (c === "/" && (prev === "" || "(,=:[!&|?{};+-*%<>~^".includes(prev))) {
      let cls = false;
      const j = past(i + 1, k => {
        if (text[k] === "[") cls = true;
        else if (text[k] === "]") cls = false;
        return !cls && text[k] === "/";
      }, true);
      out += text.slice(i, j + 1); i = j + 1; prev = "/"; continue;
    }
    if (templates.length > 0) {
      if (c === "{") templates[templates.length - 1]++;
      else if (c === "}") templates[templates.length - 1]--;
    }
    if (!/\s/.test(c)) prev = c;
    out += c; i++;
  }
  return out;
}

/** The lines of `text` that carry `[dev-server]` outside a comment, as "line: text". */
export function offending(text) {
  const lines = text.split("\n");
  return code(text).split("\n").flatMap((l, i) => l.includes("[dev-server]") ? [`${i + 1}: ${lines[i].trim()}`] : []);
}

test("the guard finds the old label in code, not in comments", () => {
  assert.deepEqual(offending('// says [dev-server] once\n/* [dev-server] */\nconsole.warn(`[dev-server] ${m}`);'), ["3: console.warn(`[dev-server] ${m}`);"]);
});

test("a comment opener in a string, a template or a regex is text; a trailing comment is a comment", () => {
  assert.deepEqual(offending('context.route("**/*", r);\nconsole.warn("[dev-server] x");'), ['2: console.warn("[dev-server] x");']);
  assert.deepEqual(offending("const g = '/*';\nlog(`[dev-server] ${'*/'}`);"), ["2: log(`[dev-server] ${'*/'}`);"]);
  assert.deepEqual(offending("const r = /\\/\\*/;\nwarn('[dev-server]');"), ["2: warn('[dev-server]');"]);
  assert.deepEqual(offending("say(`${a ? `x` : '}'} [dev-server]`);"), ["1: say(`${a ? `x` : '}'} [dev-server]`);"]);
  assert.deepEqual(offending("const a = 1; // [dev-server] note\nconst b = 2; /* [dev-server] */"), []);
});

test("the source files are found", () => {
  assert.ok(files.includes("packages/dev-server/src/watch.ts"), `${files.length} files`);
});

test("no console line in packages/*/src is labelled [dev-server]", () => {
  const found = files.flatMap(f => offending(readFileSync(f, "utf-8")).map(l => `${f}:${l}`));
  assert.deepEqual(found, []);
});
