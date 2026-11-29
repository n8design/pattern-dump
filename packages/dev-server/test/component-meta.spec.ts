import { describe, expect, it } from "vitest";
import { componentVisibilityOf, statusOf } from "../src/component-meta.js";
import { readFrontmatter } from "../src/frontmatter.js";

const fm = (...lines: string[]) => readFrontmatter(["---", ...lines, "---", ""].join("\n"));

describe("statusOf", () => {
  it("reads each of PD's four values", () => {
    for (const s of ["draft", "stable", "deprecated", "removed"]) expect(statusOf(fm(`status: ${s}`))).toBe(s);
  });

  it("is draft without a status, and for a value PD doesn't know", () => {
    expect(statusOf(fm("title: x"))).toBe("draft");
    expect(statusOf(fm("status: retired"))).toBe("draft");
  });

  it("reads Pattern Lab's state when status is absent", () => {
    expect(statusOf(fm("state: inprogress"))).toBe("draft");
    expect(statusOf(fm("state: inreview"))).toBe("draft");
    expect(statusOf(fm("state: complete"))).toBe("stable");
    expect(statusOf(fm("state: other"))).toBe("draft");
  });

  it("never lets state override a status that is set", () => {
    expect(statusOf(fm("status: deprecated", "state: complete"))).toBe("deprecated");
    expect(statusOf(fm("status: retired", "state: complete"))).toBe("draft");
  });
});

describe("componentVisibilityOf", () => {
  it("reads visibility, and hidden: true as private", () => {
    expect(componentVisibilityOf(fm("visibility: private"))).toEqual({ visibility: "private", fromHidden: false });
    expect(componentVisibilityOf(fm("hidden: true"))).toEqual({ visibility: "private", fromHidden: true });
    expect(componentVisibilityOf(fm("hidden: false"))).toEqual({ fromHidden: false });
    expect(componentVisibilityOf(fm("hidden: true", "visibility: public"))).toEqual({ visibility: "public", fromHidden: false });
  });
});
