// Discovery on real files hands out no `\` in anything: ids, handles, paths, keys. It only bites when the suite runs on
// Windows; the id rules are checked on every system in windows-ids.spec.ts.
import { afterEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildDiscoveryMap } from "./index.js";
import { save } from "../../../test-support/save.js";

describe("buildDiscoveryMap hands out no `\\`", () => {
  let tmp = "";
  afterEach(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); tmp = ""; });

  /** Every string in `value`, Map keys included. */
  const strings = (value: unknown): string[] => {
    if (typeof value === "string") return [value];
    if (value instanceof Map) return [...value].flatMap(([k, v]) => [...strings(k), ...strings(v)]);
    if (Array.isArray(value)) return value.flatMap(strings);
    if (value && typeof value === "object") return Object.values(value).flatMap(strings);
    return [];
  };

  it("in ids, handles, paths and every key, for a nested tree with variants and a folder with a space", async () => {
    tmp = await mkdtemp(join(tmpdir(), "pd-win-paths-"));
    const root = join(tmp, "my patterns");
    for (const f of [
      "atoms/button/button.hbs", "atoms/button/button.json", "atoms/button/button~icon.json",
      "molecules/search-field/search-field.hbs", "molecules/search-field/input.hbs",
      "pages/example/example.hbs", "pages/example/example.md",
      "atoms/badge/badge~info.hbs",
    ]) {
      await mkdir(dirname(join(root, f)), { recursive: true });
      await save(join(root, f), f.endsWith(".hbs") ? "<p>x</p>\n" : f.endsWith(".md") ? "# x\n" : "{}\n");
    }
    const r = await buildDiscoveryMap(root);
    expect([...r.discoveryMap.keys()].sort()).toEqual([
      "atoms/badge", "atoms/badge~info", "atoms/button", "atoms/button~icon",
      "molecules/search-field", "molecules/search-field/input", "pages/example",
    ]);
    expect(strings(r).filter(s => s.includes("\\"))).toEqual([]);
  });
});
