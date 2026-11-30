// The themes a component page offers for its examples (kiosk/example-themes.ts): the component's root's, never the
// skin's, and the theme the previews are built with when that isn't the offered default (review finding 2).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exampleThemes } from "../src/storefront/kiosk/example-themes.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-example-themes-"));
  for (const [dir, names] of [["skin", ["site"]], ["ds", ["light", "dark"]]] as const) {
    await mkdir(join(tmp, dir));
    for (const n of names) await save(join(tmp, dir, `${n}.theme.scss`), ":root {}\n");
  }
});
afterAll(async () => { await rm(tmp, { recursive: true, force: true }); });

describe("exampleThemes", () => {
  // The project is the skin, with the project's default theme; the design system is a package with its own.
  const roots = () => [{ dir: join(tmp, "skin"), default: "site" }, { dir: join(tmp, "ds"), source: "@acme/ds", default: "light" }];

  it("offers the component's own root's themes, its default, and says what the previews are built with", async () => {
    expect(await exampleThemes({ source: "@acme/ds", layoutSource: "", roots: roots(), order: [], known: ["site", "light", "dark"], defaultTheme: "site" }))
      .toEqual({ names: ["dark", "light"], default: "light", swatches: { dark: [], light: [] }, built: "site" });
  });

  it("says nothing of the build when the previews are built with the offered default", async () => {
    const t = await exampleThemes({ source: "@acme/ds", layoutSource: "", roots: roots(), order: [], known: ["site", "light", "dark"], defaultTheme: "light" });
    expect(t?.built).toBeUndefined();
  });
});
