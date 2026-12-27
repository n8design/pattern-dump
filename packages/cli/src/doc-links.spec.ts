// What `pd init` writes links to the documentation where it stays: pattern-dump.design, the one public documentation
// from 1.0 on, at addresses the docs site promises, never into the repository's guide, which a generated project
// could never have corrected (#246). Read over the templates and the init source, which writes the rest.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../", import.meta.url));

/** The docs site's addresses a generated project may link to: each must stay (the docs session keeps them). */
const PROMISED = [
  "https://pattern-dump.design/guide/add-a-site/",
  "https://pattern-dump.design/guide/a-site-on-a-style-guide/",
  "https://pattern-dump.design/reference/frontmatter/",
  "https://pattern-dump.design/reference/markdown/#placed-components",
  // "The `patternDump` field": the docs site's heading id keeps a code span's text without its backticks.
  "https://pattern-dump.design/reference/pattern-packages/#the-patterndump-field",
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}
const sources = [...files(join(cli, "templates")), ...files(join(cli, "src", "init")).filter(f => !f.endsWith(".spec.ts"))];

describe("the links pd init writes", () => {
  it("never point into the repository's guide", () => {
    // The repository's address now and before the move: GitHub redirects the old one.
    const guide = ["github.com/pattern-dump/pattern-dump/blob", "github.com/n8design/pattern-dump/blob"];
    const found = sources.flatMap(f => guide.some(g => readFileSync(f, "utf8").includes(g)) ? [relative(cli, f)] : []);
    expect(found).toEqual([]);
  });

  it("point to pattern-dump.design at addresses the docs site promises", () => {
    const links = sources.flatMap(f => [...readFileSync(f, "utf8").matchAll(/https:\/\/pattern-dump\.design[^\s)"'`>\]]*/g)]
      .map(m => `${relative(cli, f)}: ${m[0]}`));
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter(l => !PROMISED.includes(l.slice(l.indexOf(": ") + 2)))).toEqual([]);
  });
});
