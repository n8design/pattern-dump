// A pattern package's `patternDump` field (#242): a known field with the wrong type is an error, an unknown field a
// warning with "did you mean", never an error, so a package written for a later 1.x still loads. Colocated in src/.
import { describe, expect, it } from "vitest";
import { manifestProblems } from "./manifest";

const who = `pattern package "@acme/ui"`;

describe("manifestProblems", () => {
  it("takes a valid manifest without a word", () => {
    expect(manifestProblems({
      patterns: "patterns", data: "data", helpers: "dist/helpers.js", assets: ["assets/ui"], scripts: "scripts",
      globalScripts: ["boot"], exclude: ["**/_*"],
      styles: { dir: "styles", entry: ["a.scss"], documentBase: ["base"], tokens: "styles/design.tokens.json" }, themes: { dir: "themes", default: "light", switch: "stylesheet", titles: { light: "Light", "hc": "High contrast" } },
      compat: "pattern-lab-handlebars",
    }, who)).toEqual({ errors: [], warnings: [] });
  });

  it("refuses a known field of the wrong type, naming the package and the field", () => {
    expect(manifestProblems({ styles: 5, assets: "assets", themes: { dir: "t", switch: "both" } }, who).errors).toEqual([
      `pattern package "@acme/ui": "patternDump.styles" must be an object, such as { "dir": "styles" }, not 5`,
      `pattern package "@acme/ui": "patternDump.assets" must be a list of strings, not "assets"`,
      `pattern package "@acme/ui": "patternDump.themes.switch" must be "attribute" or "stylesheet", not "both"`,
    ]);
    expect(manifestProblems({ themes: { dir: "t", titles: { dark: "" } } }, who).errors).toEqual([
      `pattern package "@acme/ui": "patternDump.themes.titles" must be an object of each theme's title by its file name, such as { "dark": "Dark mode" }, not {"dark":""}`,
    ]);
    expect(manifestProblems({ compat: "pattern-lab" }, who).errors).toEqual([
      `pattern package "@acme/ui": "patternDump.compat" must be "pattern-lab-handlebars" or "pattern-lab-mustache", not "pattern-lab"`,
    ]);
    expect(manifestProblems({ styles: { dir: "s", tokens: false } }, who).errors)
      .toEqual([`pattern package "@acme/ui": "patternDump.styles.tokens" must be a string, not false`]);
    expect(manifestProblems({ styles: { entry: "a.scss" } }, who).errors)
      .toEqual([`pattern package "@acme/ui": "patternDump.styles.dir" is required in "patternDump.styles"`]);
    expect(manifestProblems("patterns", who).errors)
      .toEqual([`pattern package "@acme/ui": "patternDump" must be an object of the package's folders, such as { "patterns": "patterns" }`]);
  });

  it("says an unknown field with the nearest name, and never refuses it", () => {
    expect(manifestProblems({ pattern: "patterns", styles: { dir: "s", entries: ["a.scss"] }, later: true }, who)).toEqual({
      errors: [],
      warnings: [
        `pattern package "@acme/ui": "patternDump.pattern" is not a field Pattern Dump reads, so it is ignored: did you mean "patternDump.patterns"?`,
        `pattern package "@acme/ui": "patternDump.styles.entries" is not a field Pattern Dump reads, so it is ignored: did you mean "patternDump.styles.entry"?`,
        `pattern package "@acme/ui": "patternDump.later" is not a field Pattern Dump reads, so it is ignored`,
      ],
    });
  });
});
