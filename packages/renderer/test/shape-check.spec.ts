// render()'s shape check (SHAPE_MISMATCH, a warning): each value the merged data holds for a declared property has
// the type the schema names, at every depth: an object's properties and a list's items (#425). A list is JSON's array — not an object, though
// typeof [] is "object" — so an array field holding a list passes, and one holding anything else, or an
// object field holding a list, is a mismatch.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "../src/index";
import { save } from "../../../test-support/save.js";

const SCHEMA = JSON.stringify({
  properties: {
    rows: { type: "array", items: { type: "string" } },
    meta: { type: "object" },
    count: { type: "integer" },
    ratio: { type: "number" },
    title: { type: "string" },
    either: { type: ["array", "string"] },
    author: { type: "object", properties: { name: { type: "string" }, links: { type: "array", items: { type: "string" } } } },
    items: { type: "array", items: { type: "object", properties: { title: { type: "string" }, count: { type: "integer" } } } },
  },
});

describe("render() — the shape check", () => {
  let root = "";
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "pd-shape-check-"));
    for (const [rel, text] of Object.entries({ "atoms/shape/shape.hbs": "<p>{{title}}</p>\n", "atoms/shape/shape.schema.json": SCHEMA })) {
      await mkdir(dirname(join(root, rel)), { recursive: true });
      await save(join(root, rel), text);
    }
  });
  afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

  const mismatches = async (data: Record<string, unknown>) => {
    const { discoveryMap, handleMap } = await buildDiscoveryMap(root);
    const render = createRenderer({ patternsDir: root, discoveryMap, handleMap });
    return ((await render({ component: "atoms/shape", data })).meta?.diagnostics ?? [])
      .filter(d => d.kind === "SHAPE_MISMATCH").map(d => d.message);
  };

  it("passes a list in an array field", async () => {
    expect(await mismatches({ rows: ["a", "b"], meta: { a: 1 }, count: 2, ratio: 0.5, title: "T", either: ["x"] })).toEqual([]);
    expect(await mismatches({ rows: [], either: "x" })).toEqual([]);
  });

  it("reports anything else in an array field, and a list in an object field", async () => {
    expect(await mismatches({ rows: "a, b", meta: ["a"], either: { a: 1 } })).toEqual([
      `Field "rows" expected array but got string`,
      `Field "meta" expected object but got array`,
      `Field "either" expected array | string but got object`,
    ]);
  });

  it("keeps the scalar cases as they were", async () => {
    expect(await mismatches({ count: 2.5, ratio: 3, title: 7 })).toEqual([
      `Field "count" expected integer but got number`,
      `Field "title" expected string but got number`,
    ]);
  });

  it("reports a mismatch inside an object, with the field's path and its place in the schema", async () => {
    expect(await mismatches({ author: { name: 7, links: ["a", 2] } })).toEqual([
      `Field "author.name" expected string but got number`,
      `Field "author.links[1]" expected string but got number`,
    ]);
  });

  it("reports a mismatch in a list item, at the item", async () => {
    expect(await mismatches({ items: [{ title: "One", count: 1 }, { title: 2, count: 2 }] })).toEqual([
      `Field "items[1].title" expected string but got number`,
    ]);
  });

  it("reports the same mismatch in many items of a list once, at the first, with the count", async () => {
    const items = [{ title: "One" }, { title: 2 }, { title: 3 }, { title: "Four", count: 1.5 }, { title: 5 }];
    expect(await mismatches({ items })).toEqual([
      `Field "items[1].title" expected string but got number (and in 2 more items of the list)`,
      `Field "items[3].count" expected integer but got number`,
    ]);
  });

  it("points at the schema place, and doesn't look into a value of the wrong type", async () => {
    const { discoveryMap, handleMap } = await buildDiscoveryMap(root);
    const render = createRenderer({ patternsDir: root, discoveryMap, handleMap });
    const found = ((await render({ component: "atoms/shape", data: { items: [{ title: 1 }], author: "Ann" } })).meta?.diagnostics ?? [])
      .filter(d => d.kind === "SHAPE_MISMATCH").map(d => [d.message, d.path]);
    expect(found).toEqual([
      [`Field "author" expected object but got string`, "#/properties/author"],
      [`Field "items[0].title" expected string but got number`, "#/properties/items/items/properties/title"],
    ]);
  });
});
