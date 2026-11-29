// The one private rule (isPrivateNode, privateComponentIds): what the tree, the galleries, the workbench, the MCP and
// the site all ask. Colocated in src/, as dev-protocol.spec.ts explains.

import { describe, expect, it } from "vitest";
import { isPrivateNode, privateComponentIds, type TreeNode } from "./index";

const c = (path: string, extra: Partial<TreeNode> = {}): TreeNode => ({ path, title: path, kind: "component", hasOverview: false, ...extra });
const g = (path: string, children: TreeNode[], extra: Partial<TreeNode> = {}): TreeNode => ({ path, title: path, kind: "group", hasOverview: false, children, ...extra });
const PRIVATE = { visibility: "private" } as const;

describe("privateComponentIds", () => {
  it("is every component marked private, inside a private folder, or beneath a private component", () => {
    const roots = [
      g("atoms", [c("atoms/a"), c("atoms/b", PRIVATE)]),
      g("molecules", [
        g("molecules/internals", [c("molecules/internals/x"), g("molecules/internals/deep", [c("molecules/internals/deep/y")])], PRIVATE),
        c("molecules/picker", { ...PRIVATE, children: [c("molecules/picker/option")] }),
        c("molecules/field", { children: [c("molecules/field/input", PRIVATE)] }),
      ]),
    ];
    expect([...privateComponentIds(roots)].sort()).toEqual([
      "atoms/b", "molecules/field/input", "molecules/internals/deep/y", "molecules/internals/x",
      "molecules/picker", "molecules/picker/option",
    ]);
  });

  it("counts everything as private when the nodes sit beneath a private node", () => {
    expect([...privateComponentIds([c("x"), c("y")], true)]).toEqual(["x", "y"]);
  });
});

describe("isPrivateNode", () => {
  it("is true beneath a private node, whatever the node says", () => {
    expect(isPrivateNode(c("x", { visibility: "public" }), true)).toBe(true);
  });

  it("is true for a group whose every descendant is private, and false for an empty one", () => {
    expect(isPrivateNode(g("g", [c("g/a", PRIVATE), g("g/h", [c("g/h/b", PRIVATE)])]))).toBe(true);
    expect(isPrivateNode(g("g", []))).toBe(false);
  });

  it("is false for a public component whose only children are private", () => {
    expect(isPrivateNode(c("owner", { children: [c("owner/part", PRIVATE)] }))).toBe(false);
  });
});
