// Pattern Lab's data merge (#504), with compat "pattern-lab-mustache": lodash's `merge`, as Pattern Lab merges a
// pattern's data over the global data and a pseudo-pattern's over its pattern's. A list over a list is merged item
// by item, and the longer list's further items stay. Every expected value below is lodash 4.17.21's
// `_.merge({}, ...sources)` for the same sources. Without compat, and with "pattern-lab-handlebars", a list is
// replaced, as before.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PATTERN_LAB_COMPAT, type PatternLabCompat } from "@pattern-dump/contracts";
import { createRenderer } from "../src/index.js";
import { deepFreeze, mergeDataAsPatternLab } from "../src/source-store.js";
import { save } from "../../../test-support/save.js";

describe("mergeDataAsPatternLab, as lodash's merge", () => {
  it("merges a list item by item, by index", () => {
    expect(mergeDataAsPatternLab(
      { items: [{ title: "A", body: "a" }, { title: "B", body: "b" }, { title: "C" }] },
      { items: [{ mod: "small" }, { title: "B2" }] },
    )).toEqual({ items: [{ title: "A", body: "a", mod: "small" }, { title: "B2", body: "b" }, { title: "C" }] });
  });

  it("keeps the longer list's further items, also of values", () => {
    expect(mergeDataAsPatternLab({ tags: ["x", "y", "z"] }, { tags: ["q"] })).toEqual({ tags: ["q", "y", "z"] });
  });

  it("descends into objects inside list items", () => {
    expect(mergeDataAsPatternLab(
      { page: { posts: [{ a: 1, img: { src: "s" } }] } },
      { page: { posts: [{ img: { alt: "t" } }, { a: 2 }] } },
    )).toEqual({ page: { posts: [{ a: 1, img: { src: "s", alt: "t" } }, { a: 2 }] } });
  });

  it("over three sources, in order", () => {
    expect(mergeDataAsPatternLab(
      { items: [{ a: 1 }, { a: 2 }] }, { items: [{ b: 1 }] }, { items: [{ c: 1 }, { c: 2 }, { c: 3 }] },
    )).toEqual({ items: [{ a: 1, b: 1, c: 1 }, { a: 2, c: 2 }, { c: 3 }] });
  });

  it("a list over an object, a value over a list, and null are taken as they are", () => {
    expect(mergeDataAsPatternLab({ v: { a: 1 } }, { v: [1, 2] })).toEqual({ v: [1, 2] });
    expect(mergeDataAsPatternLab({ v: [1, 2], w: "s", n: { a: 1 } }, { v: "text", w: [3], n: null }))
      .toEqual({ v: "text", w: [3], n: null });
  });

  it("an object over a list adds its keys to the list", () => {
    const { v } = mergeDataAsPatternLab({ v: [1, 2] }, { v: { a: 1 } });
    expect(Array.isArray(v)).toBe(true);
    expect(Object.keys(v as object)).toEqual(["0", "1", "a"]);
  });

  it("changes no source, frozen ones included, and leaves out prototype keys", () => {
    const global = deepFreeze({ items: [{ title: "A" }] });
    const own = JSON.parse(`{ "items": [{ "mod": "m" }], "__proto__": { "polluted": true } }`) as Record<string, unknown>;
    const out = mergeDataAsPatternLab(global, own);
    expect(out).toEqual({ items: [{ title: "A", mod: "m" }] });
    expect(global).toEqual({ items: [{ title: "A" }] });
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
});

let tmp = "";
const file = async (path: string, text: string): Promise<void> => {
  await mkdir(join(tmp, path, ".."), { recursive: true });
  await save(join(tmp, path), text);
};

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-pl-merge-"));
  await file("organisms/posts/posts.hbs", `{{# posts }}<h3 class="{{ mod }}">{{ title }}</h3>{{/ posts }}`);
  // The page sets a modifier on its first two posts only, as the demo's pages do over the global posts.
  await file("organisms/posts/posts.json", JSON.stringify({ posts: [{ mod: "small" }, { mod: "small" }] }));
  // A pseudo-pattern over its pattern: the second post's modifier only.
  await file("organisms/posts/posts~wide.json", JSON.stringify({ posts: [{}, { mod: "wide" }] }));
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const GLOBAL = { posts: [{ title: "One", mod: "" }, { title: "Two", mod: "" }, { title: "Three", mod: "" }] };
const render = (patternLab?: PatternLabCompat) =>
  createRenderer({ patternsDir: tmp, globalData: GLOBAL, ...(patternLab ? { patternLab } : {}) });

describe("a render's data, with Pattern Lab's list merge", () => {
  it(`compat "pattern-lab-mustache": a component's list over the global one, item by item`, async () => {
    const { html } = await render(PATTERN_LAB_COMPAT["pattern-lab-mustache"])({ component: "organisms/posts" });
    expect(html).toBe(`<h3 class="small">One</h3><h3 class="small">Two</h3><h3 class="">Three</h3>`);
  });

  it("a variant's over its component's", async () => {
    const { html } = await render(PATTERN_LAB_COMPAT["pattern-lab-mustache"])({ component: "organisms/posts", variant: "wide" });
    expect(html).toBe(`<h3 class="small">One</h3><h3 class="wide">Two</h3><h3 class="">Three</h3>`);
  });

  it(`without compat, and with "pattern-lab-handlebars": the list is replaced`, async () => {
    for (const r of [render(), render(PATTERN_LAB_COMPAT["pattern-lab-handlebars"])]) {
      expect((await r({ component: "organisms/posts" })).html).toBe(`<h3 class="small"></h3><h3 class="small"></h3>`);
    }
  });
});
