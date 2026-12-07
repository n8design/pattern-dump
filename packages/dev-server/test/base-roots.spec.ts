// Which style roots' base layers a document links (document-layers.ts): a root, the project's included, only when its
// base layer has rules. A project whose base comes from a skin package links no empty /_pd/base.css (#328).
import { describe, expect, it } from "vitest";
import type { DiscoveryMap } from "@pattern-dump/contracts";
import { closureBaseRoots, pageBaseRoots } from "../src/document-layers.js";

/** A discovery map with each id from `source` (undefined: the project's). */
const map = (entries: Record<string, string | undefined>): DiscoveryMap =>
  new Map(Object.entries(entries).map(([id, source]) => [id, { id, ...(source ? { source } : {}) }])) as unknown as DiscoveryMap;

describe("the base layers a document links", () => {
  it("the project's, when it has rules", () => {
    const roots = closureBaseRoots(["atoms/a"], map({ "atoms/a": undefined }), new Map([["", ":root { --x: 1; }"]]));
    expect(roots).toEqual([""]);
  });

  it("not the project's when it is empty: a skin package's base instead (#328)", () => {
    const discovery = map({ "layouts/page": "@n8d/htwoo-theme" });
    const bySource = new Map([["@n8d/htwoo-theme", "body { margin: 0; }"], ["", ""]]);
    expect(closureBaseRoots(["layouts/page"], discovery, bySource)).toEqual(["@n8d/htwoo-theme"]);
  });

  it("nor when the project has no styles at all", () => {
    const discovery = map({ "layouts/page": "@n8d/htwoo-theme" });
    expect(closureBaseRoots(["layouts/page"], discovery, new Map([["@n8d/htwoo-theme", "body { margin: 0; }"]]))).toEqual(["@n8d/htwoo-theme"]);
  });
});

describe("the base layers a regular site page links", () => {
  const tokens = { readsOf: new Map(), declaredIn: new Map() } as unknown as Parameters<typeof pageBaseRoots>[3]["tokens"];

  it("the skin's last, when it has rules: the project's as the skin", () => {
    const roots = pageBaseRoots(["layouts/page"], map({ "layouts/page": undefined }), new Map([["", "body { margin: 0; }"]]), { tokens, skin: "" });
    expect(roots).toEqual([""]);
  });

  it("not the project's as the skin when it is empty (#328)", () => {
    const roots = pageBaseRoots(["layouts/page"], map({ "layouts/page": undefined }), new Map([["", ""]]), { tokens, skin: "" });
    expect(roots).toEqual([]);
  });

  it("a skin package's, the project's empty base left out", () => {
    const discovery = map({ "layouts/page": "skin" });
    const roots = pageBaseRoots(["layouts/page"], discovery, new Map([["skin", "body { margin: 0; }"], ["", ""]]), { tokens, skin: "skin" });
    expect(roots).toEqual(["skin"]);
  });
});
