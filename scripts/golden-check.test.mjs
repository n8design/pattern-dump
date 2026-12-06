// The golden check (scripts/golden): what counts as a change of the output, and that every changed file must be
// named in what a pull request adds to GOLDEN-CHANGES.md. Run: npm run test:scripts
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { changedFiles, compare } from "./golden/diff.mjs";
import { addedLines, baseOf, namedIn, verdict } from "./golden/check.mjs";

/** A build folder with `files` (path: text). */
function build(files) {
  const dir = mkdtempSync(join(tmpdir(), "pd-golden-test-"));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}
const version = mtime => JSON.stringify({ pdVersion: "golden", serverBundleMtime: mtime });

test("compare: files only in one, files that differ, and api/version.json without serverBundleMtime", async () => {
  const a = build({ "index.html": "a", "gone.json": "{}", "api/version.json": version(1), "_pd/main.js": "x" });
  const b = build({ "index.html": "a", "new.json": "{}", "api/version.json": version(2), "_pd/main.js": "y" });
  const r = await compare(a, b);
  assert.deepEqual([r.missing, r.extra, r.differs, r.problems], [["gone.json"], ["new.json"], ["_pd/main.js"], []]);
  assert.deepEqual(changedFiles(r), ["_pd/main.js", "gone.json", "new.json"]);
});

test("compare: api/version.json differs outside serverBundleMtime, and the field must be there", async () => {
  const a = build({ "api/version.json": JSON.stringify({ pdVersion: "1", serverBundleMtime: 1 }) });
  const b = build({ "api/version.json": JSON.stringify({ pdVersion: "2" }) });
  const r = await compare(a, b);
  assert.deepEqual(r.differs, ["api/version.json"]);
  assert.deepEqual(r.problems, ["api/version.json: serverBundleMtime missing in candidate"]);
});

test("namedIn: paths in backticks, several on a line", () => {
  assert.deepEqual([...namedIn(["- `_pd/main.js`, `_pd/main.css`: the Console.", "no name here", "`api/tree.json` too"])],
    ["_pd/main.js", "_pd/main.css", "api/tree.json"]);
});

test("verdict: every changed file must be named; a name that didn't change is a note", () => {
  const changed = ["_pd/main.css", "_pd/main.js", "api/tree.json"];
  assert.deepEqual(verdict(changed, ["- `_pd/main.js`, `_pd/main.css`: the Console."]),
    { unnamed: ["api/tree.json"], unchanged: [] });
  assert.deepEqual(verdict(changed, ["- `_pd/main.js`, `_pd/main.css`, `api/tree.json`: why.", "- `api/audit.json`: undone."]),
    { unnamed: [], unchanged: ["api/audit.json"] });
  // A path named without backticks doesn't count; nor does an added line that only mentions code.
  assert.deepEqual(verdict(["api/tree.json"], ["- api/tree.json: why.", "`--pd-code-<kind>`"]).unnamed, ["api/tree.json"]);
});

/** A repository shaped like a pull request's merge ref (#293): main had `base` when the pull request was last pushed,
 *  then moved on with an entry another pull request added; the merge ref merges the pull request into main's tip. */
function movedBase() {
  const dir = mkdtempSync(join(tmpdir(), "pd-golden-git-"));
  // Apart from the user's git config: no hooks, no signing.
  const id = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"];
  const git = (...args) => execFileSync("git", [...id, ...args], { cwd: dir, encoding: "utf8" }).trim();
  const write = (rel, text) => writeFileSync(join(dir, rel), text);
  git("init", "-q", "-b", "main");
  const intro = "# Golden changes\n\nHow to write an entry.\n\nWhy entries are kept.\n\nOne more line.\n";
  write("GOLDEN-CHANGES.md", intro);
  git("add", "."); git("commit", "-q", "-m", "base");
  const base = git("rev-parse", "HEAD");
  git("switch", "-q", "-c", "pr");
  write("GOLDEN-CHANGES.md", intro.replace("# Golden changes\n", "# Golden changes\n\n- `_pd/main.js`: this pull request.\n"));
  git("commit", "-qam", "the pull request");
  git("switch", "-q", "main");
  write("other.txt", "x");
  write("GOLDEN-CHANGES.md", `${intro}\n- \`_pd/main.css\`: another pull request, merged meanwhile.\n`);
  git("add", "."); git("commit", "-q", "-m", "main moves");
  const tip = git("rev-parse", "HEAD");
  git("merge", "-q", "--no-ff", "--no-edit", "pr");
  return { dir, base, tip, merge: git("rev-parse", "HEAD") };
}

test("baseOf: the merge ref's first parent, so an entry main gained meanwhile isn't the pull request's (#293)", () => {
  const r = movedBase();
  assert.equal(baseOf(r.merge, r.dir), r.tip);
  const added = addedLines(baseOf(r.merge, r.dir), r.merge, "GOLDEN-CHANGES.md", r.dir);
  assert.deepEqual(verdict(["_pd/main.css", "_pd/main.js"], added).unnamed, ["_pd/main.css"]);
  // The event's base, which #290 used: main's entry passed the pull request's change.
  assert.deepEqual(verdict(["_pd/main.css"], addedLines(r.base, r.merge, "GOLDEN-CHANGES.md", r.dir)).unnamed, []);
});

test("baseOf: a commit that isn't a merge is refused", () => {
  const r = movedBase();
  assert.throws(() => baseOf(r.tip, r.dir), /not a merge/);
});
