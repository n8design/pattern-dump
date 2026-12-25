// Pattern Lab merges its `_data` files with lodash's `merge` (#504): with compat "pattern-lab-mustache", a list in a
// later file is merged item by item over the same list in an earlier one. Without it, the later list replaces it.
import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergesLists, readGlobalData } from "../src/project-loaders.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-global-data-lists-"));
  // Read in name order: a.json, then b.json over it.
  await save(join(tmp, "a.json"), `{ "nav": [{ "label": "Home", "url": "/" }, { "label": "About", "url": "/about/" }] }`);
  await save(join(tmp, "b.json"), `{ "nav": [{ "current": true }] }`);
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

it("with the list merge, item by item; without it, replaced", async () => {
  expect((await readGlobalData(tmp, { mergeLists: true })).data)
    .toEqual({ nav: [{ label: "Home", url: "/", current: true }, { label: "About", url: "/about/" }] });
  expect((await readGlobalData(tmp)).data).toEqual({ nav: [{ current: true }] });
});

it("only compat pattern-lab-mustache merges lists", () => {
  expect([mergesLists({ compat: "pattern-lab-mustache" }), mergesLists({ compat: "pattern-lab-handlebars" }), mergesLists({})])
    .toEqual([true, false, false]);
});
