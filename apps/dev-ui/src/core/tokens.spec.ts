import { describe, expect, it } from "vitest";
import type { TokenEntry, TokensAnswer } from "@pattern-dump/contracts";
import { columnsOf, mergedColumns } from "./tokens.js";

type Value = TokenEntry["values"][number];
const token = (name: string, values: Value[]): TokenEntry => ({
  name, path: null, origin: { project: true }, type: "color", description: null, deprecated: false,
  values, declared: [], usedBy: [], usedByBase: [],
} as unknown as TokenEntry);
/** A project with a light theme, a dark one, and a "system" theme in both schemes, as most have them. */
const themes: TokensAnswer["themes"] = [
  { name: "light", scheme: "light" }, { name: "dark", scheme: "dark" }, { name: "system", scheme: "system" },
] as TokensAnswer["themes"];
const v = (theme: string, scheme: "light" | "dark", value: string | null, problem?: string): Value =>
  ({ theme, scheme, value, ...(problem ? { problem } : {}) });
/** A token whose system theme repeats light and dark, as a system theme usually does. */
const repeating = (name: string, light: string, dark: string): TokenEntry => token(name, [
  v("light", "light", light), v("dark", "dark", dark), v("system", "light", light), v("system", "dark", dark),
]);
const answerOf = (tokens: TokenEntry[]): TokensAnswer => ({ themes, tokens } as unknown as TokensAnswer);
const labels = (tokens: TokenEntry[]): string[] => mergedColumns(columnsOf(answerOf(tokens)), tokens).map(c => c.label);

describe("the value columns as shown (#306)", () => {
  it("are one where every token of a section shows the same, labelled with every theme, light before dark", () => {
    const section = [repeating("--color-text", "#111111", "#eeeeee"), repeating("--color-surface", "#ffffff", "#1f1f1f")];
    expect(labels(section)).toEqual(["Light, System (light)", "Dark, System (dark)"]);
  });

  it("stay apart where one token of the section differs, and merge where none does", () => {
    const differs = token("--color-link", [
      v("light", "light", "#0f6cbd"), v("dark", "dark", "#479ef5"), v("system", "light", "#0f6cbd"), v("system", "dark", "#62abf5"),
    ]);
    const section = [repeating("--color-text", "#111111", "#eeeeee"), differs];
    expect(labels(section)).toEqual(["Light, System (light)", "Dark", "System (dark)"]);
  });

  it("are per token in the Inspector: the same value in two themes is one", () => {
    const t = repeating("--color-text", "#111111", "#eeeeee");
    const shown = mergedColumns(columnsOf(answerOf([t])), [t]);
    expect(shown.map(c => c.columns.map(x => `${x.theme}/${x.scheme}`))).toEqual([
      ["light/light", "system/light"], ["dark/dark", "system/dark"],
    ]);
  });

  it("merge two values that can't be resolved only for the same reason, and two themes that don't have it", () => {
    const t = token("--space-l", [
      v("light", "light", null, "the theme \"light\" doesn't declare it"),
      v("dark", "dark", null, "the theme \"dark\" doesn't declare it"),
      v("system", "light", null, "the theme \"system\" doesn't declare it"),
      v("system", "dark", null, "the theme \"system\" doesn't declare it"),
    ]);
    expect(labels([t])).toEqual(["Light", "Dark", "System (light), System (dark)"]);
    // The Inspector's tab doesn't show the reason: there all four look the same, and are one.
    expect(mergedColumns(columnsOf(answerOf([t])), [t], { problems: false }).map(c => c.label))
      .toEqual(["Light, Dark, System (light), System (dark)"]);
    // --space-m is in no dark theme: "not in this theme" under both dark columns, which --space-s fills alike.
    // --space-s is the same in light and dark, but --space-m isn't: those two stay apart.
    const missing = token("--space-m", [v("light", "light", "1rem"), v("system", "light", "1rem")]);
    const other = repeating("--space-s", "0.5rem", "0.5rem");
    expect(labels([missing, other])).toEqual(["Light, System (light)", "Dark, System (dark)"]);
  });

  it("name each theme by the label rule, as the theme picker does; the keys stay the file names", () => {
    const answer = { themes: [{ name: "high-contrast", scheme: "dark" }, { name: "system", scheme: "system" }],
      tokens: [token("--color-text", [v("high-contrast", "dark", "#ffffff"), v("system", "light", "#111111"), v("system", "dark", "#eeeeee")])] } as unknown as TokensAnswer;
    expect(columnsOf(answer)).toEqual([
      { theme: "high-contrast", scheme: "dark", label: "High contrast" },
      { theme: "system", scheme: "light", label: "System (light)" },
      { theme: "system", scheme: "dark", label: "System (dark)" },
    ]);
  });

  it("keep every column when no two are the same", () => {
    const t = token("--color-accent", [
      v("light", "light", "#0f6cbd"), v("dark", "dark", "#479ef5"), v("system", "light", "#115ea3"), v("system", "dark", "#62abf5"),
    ]);
    expect(labels([t])).toEqual(["Light", "Dark", "System (light)", "System (dark)"]);
  });
});

describe("the value columns of a project without themes", () => {
  const plain = (values: Array<["light" | "dark", string]>): TokensAnswer =>
    ({ themes: [], tokens: [token("--color-text", values.map(([scheme, value]) => ({ theme: null, scheme, value })))] } as unknown as TokensAnswer);

  it("are Light and Dark with a dark scheme", () => {
    expect(columnsOf(plain([["light", "#111111"], ["dark", "#eeeeee"]])).map(c => c.label)).toEqual(["Light", "Dark"]);
  });

  it("are one, Value, without one", () => {
    expect(columnsOf(plain([["light", "#111111"]])).map(c => c.label)).toEqual(["Value"]);
  });
});

describe("the value columns' names", () => {
  it("are a theme's title (themes.titles) where it has one, else its file name as a label", () => {
    const titled = [{ name: "light", scheme: "light" }, { name: "hc", scheme: "dark", title: "High contrast" },
      { name: "system", scheme: "system", title: "Follows the device" }] as TokensAnswer["themes"];
    const t = token("--c", [v("light", "light", "#111"), v("hc", "dark", "#000"), v("system", "light", "#222"), v("system", "dark", "#333")]);
    expect(columnsOf({ themes: titled, tokens: [t] } as unknown as TokensAnswer).map(c => c.label))
      .toEqual(["Light", "High contrast", "Follows the device (light)", "Follows the device (dark)"]);
  });
});
