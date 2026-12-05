// The component pages' generated meta descriptions (kiosk/describe.ts): the templates and the cut.
import { describe, expect, it } from "vitest";
import { componentDescription, cutDescription, overviewDescription } from "../src/storefront/kiosk/describe.js";

const SUFFIX = "pure HTML and CSS Fluent UI components for SharePoint, SPFx and Microsoft Teams.";

describe("the overview's description", () => {
  it("names the count, the product and the first three, then the suffix", () => {
    expect(overviewDescription({ count: 98, product: "hTWOo", firsts: ["Atoms", "Molecules", "Organisms", "Templates"], suffix: SUFFIX }))
      .toBe(`Browse 98 hTWOo components, including Atoms, Molecules and Organisms: ${SUFFIX}`);
  });

  it("lists fewer than three as they are, and leaves 'including' out with none", () => {
    expect(overviewDescription({ count: 5, product: "Acme", firsts: ["Basics", "Patterns"], suffix: undefined }))
      .toBe("Browse 5 Acme components, including Basics and Patterns.");
    expect(overviewDescription({ count: 1, product: "Acme", firsts: ["Button"], suffix: undefined })).toBe("Browse 1 Acme component, including Button.");
    expect(overviewDescription({ count: 0, product: undefined, firsts: [], suffix: undefined })).toBe("Browse 0 components.");
  });
});

describe("a component page's description", () => {
  it("names the component, the count, the product and its section, then the suffix", () => {
    expect(componentDescription({ title: "Button", count: 98, product: "hTWOo", section: "Atoms", suffix: SUFFIX }))
      .toBe(`Button, one of 98 hTWOo components in Atoms: ${SUFFIX}`);
    expect(componentDescription({ title: "Card", count: 3, product: undefined, section: undefined, suffix: undefined })).toBe("Card, one of 3 components.");
  });
});

describe("cutDescription", () => {
  it("collapses whitespace and leaves text of 160 characters or fewer whole", () => {
    expect(cutDescription("  A  short\n text. ")).toBe("A short text.");
    const exact = "x".repeat(160);
    expect(cutDescription(exact)).toBe(exact);
  });

  it("cuts longer text at a word, to 160 characters with the ellipsis, without a dangling comma", () => {
    const long = `${"word ".repeat(30)}tail, end ${"more ".repeat(10)}`;
    const cut = cutDescription(long);
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut.endsWith("…")).toBe(true);
    expect(long.replace(/\s+/g, " ").startsWith(cut.slice(0, -1))).toBe(true);
    // The last word in the room ends in a comma: the comma goes with the cut.
    expect(cutDescription(`${"x".repeat(100)} ${"y".repeat(48)}, ${"z".repeat(30)}`)).toBe(`${"x".repeat(100)} ${"y".repeat(48)}…`);
  });

  it("cuts mid-word when the last word would keep less than half, never inside a character", () => {
    // One word longer than the room.
    expect(cutDescription("y".repeat(200))).toBe(`${"y".repeat(159)}…`);
    // A script without spaces after one early word: not just the first word.
    const ja = `hTWOo ${"ボ".repeat(200)}`;
    expect(cutDescription(ja)).toBe(`${ja.slice(0, 159)}…`);
    // A character outside the BMP is two UTF-16 units: the cut keeps both or neither.
    const cut = cutDescription("😀".repeat(100));
    expect(cut).toBe(`${"😀".repeat(79)}…`);
    expect(cut).not.toMatch(/[\uD800-\uDBFF]…$/u);
  });
});
