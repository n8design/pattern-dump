// The values of the contracts' string unions are what JSON answers carry, and readers switch on them: one word or
// hyphenated, never with a space (#237). Colocated in src/, as dev-protocol.spec.ts explains.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL(".", import.meta.url));

/** The string literals a line uses as union members: each beside a `|`. Comments are left out. */
export function unionValues(line: string): string[] {
  const code = line.replace(/\/\/.*$/, "").trim();
  if (code.startsWith("*") || code.startsWith("/*")) return [];
  return [...code.matchAll(/"([^"\n]*)"\s*\||\|\s*"([^"\n]*)"/g)].map(m => m[1] ?? m[2]!);
}

describe("the contracts' string unions", () => {
  it("are read beside a |, on either side", () => {
    expect(unionValues(`from: "workbench" | "last-audit" | null;`)).toEqual(["workbench", "last-audit"]);
    expect(unionValues(`// "a b" | "c"`)).toEqual([]);
  });

  it("have no value with a space", () => {
    const found = readdirSync(src).filter(f => f.endsWith(".ts") && !f.endsWith(".spec.ts"))
      .flatMap(f => readFileSync(join(src, f), "utf8").split("\n").flatMap((line, i) =>
        unionValues(line).filter(v => /\s/.test(v)).map(v => `${f}:${i + 1}: "${v}"`)));
    expect(found).toEqual([]);
  });
});
