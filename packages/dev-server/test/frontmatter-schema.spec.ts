// The published schema of a page's front matter (packages/cli/schemas/page-frontmatter.schema.json), for editors: it
// names every key the build reads for a page, no key the build doesn't read, and every bench's pages pass it.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RESERVED_KEYS, SINCE_1_0 } from "../src/storefront/frontmatter-contract.js";
import { SEO_KEYS } from "../src/storefront/seo.js";
import { CHILD_DEFAULTS, readFrontmatterStrict, type FrontmatterValue } from "../src/frontmatter.js";
import { isOldRoute } from "../src/storefront/redirects.js";
import { OLD_ROUTES_REFUSED, OLD_ROUTES_TAKEN, OTHER_FILES } from "./redirect-cases.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
interface Schema {
  type?: string | string[]; const?: unknown; enum?: unknown[]; pattern?: string; minLength?: number; minimum?: number; maximum?: number; $ref?: string;
  properties?: Record<string, Schema>; additionalProperties?: boolean; items?: Schema; anyOf?: Schema[];
  definitions?: Record<string, Schema>;
}
const schema = JSON.parse(readFileSync(`${repo}packages/cli/schemas/page-frontmatter.schema.json`, "utf8")) as Schema;

/** The draft-07 keywords the schema uses, and no others: the problems of `value` against `s`, by path. */
function check(value: unknown, s: Schema, at: string): string[] {
  if (s.$ref) return check(value, schema.definitions![s.$ref.replace("#/definitions/", "")]!, at);
  if (s.anyOf) return s.anyOf.some(o => check(value, o, at).length === 0) ? [] : [`${at}: matches none of its forms`];
  const out: string[] = [];
  const type = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  const types = s.type === undefined ? undefined : Array.isArray(s.type) ? s.type : [s.type];
  if (types && !types.some(t => t === "integer" ? Number.isInteger(value) : t === type)) return [`${at}: is ${type}, not ${types.join(" or ")}`];
  if ("const" in s && value !== s.const) out.push(`${at}: is not ${String(s.const)}`);
  if (s.enum && !s.enum.includes(value)) out.push(`${at}: is not one of ${s.enum.join(", ")}`);
  if (typeof value === "string" && s.pattern && !new RegExp(s.pattern).test(value)) out.push(`${at}: doesn't match ${s.pattern}`);
  if (typeof value === "string" && s.minLength !== undefined && value.length < s.minLength) out.push(`${at}: is too short`);
  if (typeof value === "number" && s.minimum !== undefined && value < s.minimum) out.push(`${at}: is below ${s.minimum}`);
  if (typeof value === "number" && s.maximum !== undefined && value > s.maximum) out.push(`${at}: is above ${s.maximum}`);
  if (Array.isArray(value) && s.items) value.forEach((v, i) => out.push(...check(v, s.items!, `${at}[${i}]`)));
  if (type === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const p = s.properties?.[k];
      if (p) out.push(...check(v, p, `${at}.${k}`));
      else if (s.additionalProperties === false) out.push(`${at}.${k}: is not a key here`);
    }
  }
  return out;
}

/** A scalar as YAML's core schema reads it: true and false are booleans, a number is a number. */
const scalar = (v: FrontmatterValue): unknown =>
  Array.isArray(v) ? v : v === "true" ? true : v === "false" ? false : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
function frontmatterOf(md: string): Record<string, unknown> {
  const r = readFrontmatterStrict(md);
  const out: Record<string, unknown> = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, scalar(v)]));
  for (const [k, map] of Object.entries(r.maps)) out[k] = Object.fromEntries(Object.entries(map).map(([mk, mv]) => [mk, scalar(mv)]));
  if (r.childDefaults) out[CHILD_DEFAULTS] = {};
  return out;
}

describe("the page front matter schema", () => {
  it("names every key the build reads for a page, and seo: with exactly its keys", () => {
    const named = Object.keys(schema.properties!).sort();
    expect(named).toEqual([...RESERVED_KEYS, ...Object.keys(SINCE_1_0), "nav", CHILD_DEFAULTS, "title", "description"].sort());
    expect(Object.keys(schema.properties!["seo"]!.properties!)).toEqual([...SEO_KEYS]);
    expect(schema.properties!["seo"]!.additionalProperties).toBe(false);
    // The layout declares the rest: any other key is the layout's to check.
    expect(schema.additionalProperties).toBe(true);
  });

  it("passes every page of the benches, the skin demo and pd init's templates", () => {
    // The benches' and the skin demo's pages, and those pd init writes.
    const files = execFileSync("git", ["ls-files", "--", "storefront-bench/pages", "package-bench/pages", "mounts-bench/site/pages",
      "kiosk-bench/site/pages", "skins/experimental/demo/pages", "packages/cli/templates"], { cwd: repo, encoding: "utf8" })
      .split("\n").filter(f => /\/pages\/.*\.md$/.test(f));
    expect(files.length).toBeGreaterThan(10);
    const problems = files.flatMap(f => check(frontmatterOf(readFileSync(`${repo}${f}`, "utf8")), schema, f));
    expect(problems).toEqual([]);
  });

  it("takes what an editor's YAML types and the build reads as text: a number for a text, a quoted true or false", () => {
    expect(check({ title: 1984, order: [2024, 2025], tags: [2026], categories: "news", author: 7, index: "false", draft: "true",
      redirectFrom: ["/old/", "/a/b.html"], socialImage: false, feed: "false" }, schema, "p")).toEqual([]);
  });

  it("refuses what the build refuses: an unknown seo key, an empty seo text, index as a word", () => {
    expect(check(frontmatterOf("---\ntitle: T\nseo:\n  descripton: X\n---\n"), schema, "p")).toEqual(["p.seo.descripton: is not a key here"]);
    expect(check({ seo: { title: "" } }, schema, "p")).toEqual([`p.seo.title: doesn't match \\S`]);
    expect(check({ seo: { description: "   " } }, schema, "p")).toEqual([`p.seo.description: doesn't match \\S`]);
    expect(check({ index: "no" }, schema, "p")).toEqual(["p.index: matches none of its forms"]);
    expect(check({ tags: ["Design"] }, schema, "p")).toEqual(["p.tags: matches none of its forms"]);
    for (const route of ["/", "//", "/../x/", "/old.pdf"]) expect(check({ redirectFrom: route }, schema, "p")).toEqual(["p.redirectFrom: matches none of its forms"]);
    expect(check({ date: "2026-12-3" }, schema, "p")).toEqual([`p.date: doesn't match ^\\d{4}-\\d{2}-\\d{2}$`]);
    expect(check({ perPage: 20 }, schema, "p")).toEqual([]);
    expect(check({ listed: false }, schema, "p")).toEqual([]);
    expect(check({ listed: "no" }, schema, "p")).toHaveLength(1);
    for (const c of ["https://example.com/post/", "/", "/articles/post/"]) expect(check({ canonical: c }, schema, "p"), c).toEqual([]);
    for (const c of ["post/", "/post", "mailto:me@example.com", "https://example.com/#top"]) expect(check({ canonical: c }, schema, "p"), c).toHaveLength(1);
    expect(check({ perPage: 0 }, schema, "p")).toEqual(["p.perPage: is below 1"]);
    expect(check({ perPage: 1001 }, schema, "p")).toEqual(["p.perPage: is above 1000"]);
    expect(check({ perPage: 2.5 }, schema, "p")).toEqual(["p.perPage: is number, not integer"]);
  });

  it("takes and refuses the old addresses the build takes and refuses (redirect-cases.ts), but for what a pattern can't check", () => {
    const takes = (old: string) => check({ redirectFrom: old }, schema, "p").length === 0;
    // Refused by the build alone: whether a percent-escape decodes to UTF-8 is past what a pattern can check. An
    // editor takes these; pd build reports them.
    const BUILD_ONLY = { "/%C3/": "an escape that starts a character and ends there", "/%FF.html": "an escape no character starts with",
      "/caf%C3%A9%C3/": "a character cut short at the end" };
    // The build's lists, a few the build spec checks together, and whitespace a pattern's \s must refuse too.
    const cases = [...OLD_ROUTES_TAKEN, ...OLD_ROUTES_REFUSED, ...OTHER_FILES, "old/", "/a?b/", "/a/../b/", "/", "//x/",
      "/a\u00a0b/", "/a\u2028b/", "/a\u0001b/", "/a%7Fb/", "/.../", "/a/b:c/", "/mailto:x", "/A%41/"];
    expect(OLD_ROUTES_TAKEN.length).toBeGreaterThan(5);
    for (const old of cases) expect(takes(old), JSON.stringify(old)).toBe(isOldRoute(old));
    for (const old of Object.keys(BUILD_ONLY)) {
      expect(isOldRoute(old), old).toBe(false);
      // Should the schema learn to refuse one, it leaves this list.
      expect(takes(old), old).toBe(true);
    }
    expect(check({ redirectFrom: OLD_ROUTES_TAKEN }, schema, "p")).toEqual([]);
  });
});
