// Ids on Windows: a file path there has `\` between its segments, an id always has `/`. Run with path.win32, so the
// Windows rules are checked on every system.
import { describe, expect, it } from "vitest";
import { win32, posix } from "node:path";
import { componentIdOf, deriveHandle, variantBaseIdOf } from "./index.js";

const root = "C:\\work\\site\\src\\patterns";
const at = (rel: string) => `${root}\\${rel}`;

describe("component ids from Windows paths", () => {
  it("have / between their segments", () => {
    expect(componentIdOf(root, at("pages\\example.hbs"), win32)).toBe("pages/example");
    expect(componentIdOf(root, at("atoms\\button\\button.hbs"), win32)).toBe("atoms/button");
    expect(componentIdOf(root, at("00-atoms\\01-global\\00-colors.hbs"), win32)).toBe("00-atoms/01-global/00-colors");
  });

  it("give the same id and handle as the same files on macOS and Linux", () => {
    for (const rel of ["pages/example.hbs", "atoms/button/button.hbs", "molecules/quick-links/ql-list-button.hbs"]) {
      const id = componentIdOf(root, at(rel.replaceAll("/", "\\")), win32);
      expect(id).toBe(componentIdOf("/work/site/src/patterns", `/work/site/src/patterns/${rel}`, posix));
      expect(deriveHandle(id)).not.toContain("\\");
    }
  });

  it("name a variant's base with / too", () => {
    expect(variantBaseIdOf(root, at("atoms\\button\\button~save.hbs"), win32)).toBe("atoms/button");
    expect(variantBaseIdOf(root, at("atoms\\chip~danger.json"), win32)).toBe("atoms/chip");
    expect(variantBaseIdOf(root, at("pages\\home\\landing~dark.hbs"), win32)).toBe("pages/home/landing");
  });
});
