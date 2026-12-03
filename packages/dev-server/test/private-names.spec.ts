// No message Pattern Dump shows names one of its own private packages (@pattern-dump/contracts, …): they are bundled
// into the one published package, `pattern-dump`, so a user can neither install nor open them (#230). Imports,
// exports and comments name them as code does; a string a user can see never does.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
/** Where a private name in a string is a note for contributors, not a message: each with why. */
const ALLOWED: Record<string, string> = {
  // The generated file's own note on how to regenerate it, in the repository.
  "packages/a11y/src/classify-pages.ts": "npm run classify-pages --workspace @pattern-dump/a11y",
  // The packages whose code a check's verdict depends on, by name: identifiers the code hashes, never shown.
  "packages/dev-server/src/check-code.ts": "@pattern-dump/",
};

/** The strings in a source line that name a private package, outside imports, exports and comments. */
export function privateNames(line: string): string[] {
  const code = line.trim();
  if (/^import\b|^(\/\/|\*|\/\*)/.test(code) || /\bfrom\s+["']@pattern-dump\//.test(code) || /import\(["']@pattern-dump\//.test(code)) return [];
  return [...code.matchAll(/["'`]([^"'`]*@pattern-dump\/[a-z-]+[^"'`]*)["'`]/g)].map(m => m[1]!);
}

describe("private package names", () => {
  it("are found in a string, never in an import, an export or a comment", () => {
    expect(privateNames(`throw new Error("See X in @pattern-dump/contracts.");`)).toEqual(["See X in @pattern-dump/contracts."]);
    expect(privateNames(`import { a } from "@pattern-dump/contracts";`)).toEqual([]);
    expect(privateNames(`// see @pattern-dump/contracts`)).toEqual([]);
    expect(privateNames(`export * from "@pattern-dump/contracts";`)).toEqual([]);
    expect(privateNames(`export const HINT = "See @pattern-dump/contracts";`)).toEqual(["See @pattern-dump/contracts"]);
    expect(privateNames(`const m = await import("@pattern-dump/core");`)).toEqual([]);
  });

  it("are in no message of any package's source", () => {
    const files = execFileSync("git", ["ls-files", "packages/*/src/*.ts", "packages/*/src/**/*.ts", "apps/*/src/**/*.ts"], { cwd: repo, encoding: "utf8" })
      .split("\n").filter(f => f && !f.endsWith(".spec.ts"));
    const found = files.flatMap(f => readFileSync(join(repo, f), "utf8").split("\n").flatMap((line, i) =>
      privateNames(line).filter(s => !ALLOWED[f] || !s.includes(ALLOWED[f]!)).map(s => `${f}:${i + 1}: ${s}`)));
    expect(found).toEqual([]);
  });
});
