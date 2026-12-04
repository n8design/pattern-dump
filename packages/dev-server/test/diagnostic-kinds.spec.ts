// Every member of DiagnosticKind has a producer: some package's source, outside the contracts, writes it. A kind
// nothing produces freezes a name with no meaning in 1.0; adding one later is additive (#247).
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const protocol = readFileSync(join(repo, "packages/contracts/src/dev-protocol.ts"), "utf8");
// The union with its line comments taken out: a comment may hold a ";".
const union = /export type DiagnosticKind =([\s\S]*?);/.exec(protocol.replace(/\/\/.*$/gm, ""))![1]!;
const kinds = [...union.matchAll(/\|\s*"([A-Z0-9_]+)"/g)].map(m => m[1]!);

const sources = execFileSync("git", ["ls-files", "packages/*/src/**/*.ts", "packages/*/src/*.ts"], { cwd: repo, encoding: "utf8" })
  .split("\n").filter(f => f && !f.startsWith("packages/contracts/") && !f.endsWith(".spec.ts"))
  .map(f => readFileSync(join(repo, f), "utf8")).join("\n")
  // A mention in a comment produces nothing.
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("DiagnosticKind", () => {
  it("is read from the contract", () => {
    expect(kinds).toContain("RENDER_ERROR");
    expect(kinds.length).toBeGreaterThan(10);
  });

  it("has a producer for every kind", () => {
    // A producer writes `kind: "K"`; a reader's `d.kind === "K"` produces nothing.
    expect(kinds.filter(k => !new RegExp(`\\bkind:\\s*"${k}"`).test(sources))).toEqual([]);
  });
});
