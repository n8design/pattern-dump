// The examples' theme control names each theme by the one label rule (label.ts, #254), from its file's stem: any name,
// not a list of known ones (#287). The radio's value stays the stem.
import { describe, expect, it } from "vitest";
import { themeControl } from "../src/storefront/kiosk/markup.js";

describe("the theme control's names", () => {
  it("are the file stem in sentence case, a hyphen a space, the value the stem", () => {
    const html = themeControl({ names: ["light", "high-contrast", "system"], default: "light" });
    const names = [...html.matchAll(/value="([^"]+)"[^>]*>.*?<span class="component-theme-name">([^<]+)<\/span>/g)].map(m => [m[1], m[2]]);
    expect(names).toEqual([["light", "Light"], ["high-contrast", "High contrast"], ["system", "System"]]);
  });
});

// themes.titles: a theme's own name for people, the label rule for one without (#287 follow-up).
describe("the theme control's titles", () => {
  it("name a theme by its title, the others by the label rule; the value stays the stem", () => {
    const html = themeControl({ names: ["light", "hc"], default: "light", titles: { hc: "High contrast mode" } });
    const names = [...html.matchAll(/value="([^"]+)"[^>]*>.*?<span class="component-theme-name">([^<]+)<\/span>/g)].map(m => [m[1], m[2]]);
    expect(names).toEqual([["light", "Light"], ["hc", "High contrast mode"]]);
  });
});

// A theme without a swatch value has no swatch: no empty span, no gap before its name (#338).
describe("the theme control's swatches", () => {
  it("are written only for a theme with a colour to show", () => {
    const html = themeControl({ names: ["light", "dark", "plain"], default: "light",
      swatches: { light: ["#ffffff"], dark: ["var(--ground)"] } });
    const option = (name: string): string => html.match(new RegExp(`<label class="component-theme-option"><input[^>]*value="${name}"[^>]*>(.*?)</label>`))?.[1] ?? "";
    expect(option("light")).toMatch(/^ <span class="component-theme-swatch" aria-hidden="true"><svg [^>]*><rect [^>]*fill="#ffffff"/);
    // An alias only (no band) and no value at all: the name alone, one space after the radio.
    expect(option("dark")).toBe(` <span class="component-theme-name">Dark</span>`);
    expect(option("plain")).toBe(` <span class="component-theme-name">Plain</span>`);
  });
});

// The coverage line for one of each (#329): "1 with a text of its own", "1 of 1 variant has a text of its own".
describe("the overview's coverage line", () => {
  it("reads each count in the singular for one", async () => {
    const { overviewMarkup } = await import("../src/storefront/kiosk/markup.js");
    const curation = { path: "/components/", flat: true, sections: [], notes: [] } as unknown as Parameters<typeof overviewMarkup>[0];
    const one = overviewMarkup(curation, { components: 1, documented: 1, withText: 1, withSchema: 1, variants: 1, variantsWithText: 1 }, () => null).html;
    expect(one).toContain("1 component has a page: 1 documented, 1 with a text of its own, 1 with a schema. 1 of 1 variant has a text of its own.");
    const many = overviewMarkup(curation, { components: 3, documented: 0, withText: 2, withSchema: 0, variants: 2, variantsWithText: 0 }, () => null).html;
    expect(many).toContain("3 components have a page: 0 documented, 2 with a text of their own, 0 with a schema. 0 of 2 variants have a text of their own.");
  });
});
