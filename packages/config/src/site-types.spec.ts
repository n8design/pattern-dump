// The website's types are named Site*. Their Storefront* names from before 0.8.0 were removed in 1.0, and the loaded
// config carries the website under `site`, as the file writes it. Checked by the type checker (npm run typecheck).
import { describe, expectTypeOf, it } from "vitest";
import type { PatternDumpConfig, PatternDumpConfigInput, SiteConfig } from "./index.js";

// @ts-expect-error StorefrontConfig was removed in 1.0: SiteConfig
type GoneConfig = import("./index.js").StorefrontConfig;
// @ts-expect-error StorefrontNavEntry was removed in 1.0: SiteNavEntry
type GoneNavEntry = import("./index.js").StorefrontNavEntry;

describe("the site's type names", () => {
  it("has no Storefront* names", () => {
    expectTypeOf<GoneConfig>().toBeAny();
    expectTypeOf<GoneNavEntry>().toBeAny();
  });

  it("carries the website under site, with its globals, in the loaded config and the written one alike", () => {
    expectTypeOf<PatternDumpConfig["site"]>().toEqualTypeOf<SiteConfig | undefined>();
    expectTypeOf<PatternDumpConfigInput["site"]>().toEqualTypeOf<SiteConfig | undefined>();
    expectTypeOf<keyof PatternDumpConfig>().not.toEqualTypeOf<"storefront">();
    expectTypeOf<"storefront">().not.toMatchTypeOf<keyof PatternDumpConfigInput>();
    expectTypeOf<"site">().not.toMatchTypeOf<keyof SiteConfig>();
    expectTypeOf<"globals">().toMatchTypeOf<keyof SiteConfig>();
  });
});
