// A theme's scheme, as its compiled CSS declares it (Stefan, 1.0): `color-scheme` on its own selector makes it a Light,
// Dark or System theme in the workbench's picker; anything else is a brand theme with colour swatches. A theme that
// uses light-dark() or a prefers-color-scheme query without declaring a scheme stays a brand theme, with a warning
// naming it.

import { describe, expect, it, vi } from "vitest";
import { surfaceThemeScheme, themeScheme } from "../src/themes.js";

describe("themeScheme", () => {
  it("reads the scheme from color-scheme on the theme's own selector, in any quoting", () => {
    expect(themeScheme("light", "[data-theme=light]{color-scheme:light;--a:#fff}")).toEqual({ scheme: "light" });
    expect(themeScheme("light", "[data-theme=\"light\"]{color-scheme:only light}")).toEqual({ scheme: "light" });
    expect(themeScheme("dark", "[data-theme='dark']{color-scheme:dark}")).toEqual({ scheme: "dark" });
    expect(themeScheme("system", "[data-theme=system]{color-scheme:light dark}")).toEqual({ scheme: "system" });
    expect(themeScheme("system", "[data-theme=system]{color-scheme:dark light}")).toEqual({ scheme: "system" });
  });

  it("is a brand theme without one, or with one on another selector", () => {
    expect(themeScheme("brand", "[data-theme=brand]{--themePrimary:#0078d4}")).toEqual({});
    expect(themeScheme("brand", ":root{color-scheme:dark}[data-theme=brand]{--a:#000}")).toEqual({});
    expect(themeScheme("brand", "[data-theme=other]{color-scheme:dark}")).toEqual({});
    expect(themeScheme("brand", "[data-theme=brand]{color-scheme:normal}")).toEqual({});
  });

  it("names what needs a scheme the theme doesn't declare: light-dark() first, then a prefers-color-scheme query", () => {
    expect(themeScheme("t", "[data-theme=t]{--s:light-dark(#fff,#000)}")).toEqual({ needsScheme: "light-dark()" });
    expect(themeScheme("t", "@media (prefers-color-scheme: dark){[data-theme=t]{--s:#000}}"))
      .toEqual({ needsScheme: "prefers-color-scheme" });
    expect(themeScheme("t", "@media (prefers-color-scheme: dark){[data-theme=t]{--s:light-dark(#fff,#000)}}"))
      .toEqual({ needsScheme: "light-dark()" });
    // A color-scheme elsewhere in the sheet (on :root) gives light-dark() its scheme: no warning, still a brand theme.
    expect(themeScheme("t", ":root{color-scheme:light dark}[data-theme=t]{--s:light-dark(#fff,#000)}")).toEqual({});
    // Declared: nothing is needed.
    expect(themeScheme("t", "[data-theme=t]{color-scheme:light dark;--s:light-dark(#fff,#000)}")).toEqual({ scheme: "system" });
  });
});

describe("surfaceThemeScheme", () => {
  it("warns, naming the theme, when light-dark() has no color-scheme to resolve by; nothing otherwise", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    surfaceThemeScheme("ocean", "[data-theme=ocean]{--s:light-dark(#fff,#000)}");
    surfaceThemeScheme("light", "[data-theme=light]{color-scheme:light}");
    surfaceThemeScheme("brand", "[data-theme=brand]{--a:#000}");
    expect(warn.mock.calls.map(c => c[0])).toEqual([
      `[sass] The theme "ocean" uses light-dark(), which needs a color-scheme, but declares no color-scheme on `
        + `[data-theme="ocean"]: the picker shows it as a brand theme until it declares one (light, dark, or light dark `
        + "to follow the viewer)",
    ]);
    warn.mockRestore();
  });
});
