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
