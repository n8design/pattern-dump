// The published package's entry exports the config's types, with the site's Site* names; their Storefront* names
// were removed in 1.0. Checked by the type checker (npm run typecheck).
import { describe, expectTypeOf, it } from "vitest";
import type { PatternDumpConfig, SiteConfig, SiteNavEntry } from "./lib.js";
import { defineConfig } from "./lib.js";

// @ts-expect-error StorefrontConfig was removed in 1.0: SiteConfig
type GoneConfig = import("./lib.js").StorefrontConfig;

describe("the package's library entry", () => {
  it("exports the Site* types, and no Storefront* ones", () => {
    expectTypeOf<NonNullable<NonNullable<SiteConfig["globals"]>["navigations"]>[string]>().toEqualTypeOf<SiteNavEntry[]>();
    expectTypeOf<PatternDumpConfig["site"]>().toEqualTypeOf<SiteConfig | undefined>();
    expectTypeOf<GoneConfig>().toBeAny();
    expectTypeOf(defineConfig).toBeFunction();
  });
});
