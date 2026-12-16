// Pattern Lab compatibility (#417): Mustache's name lookup, an include's data, and the preview's body class, each on
// its own, as each engine's value sets them, and all together; without the setting, Pattern Dump's own rules.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PATTERN_LAB_COMPAT, type PatternLabCompat } from "@pattern-dump/contracts";
import { createRenderer } from "../src/index.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
const file = async (path: string, text: string): Promise<void> => {
  await mkdir(join(tmp, path, ".."), { recursive: true });
  await save(join(tmp, path), text);
};

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-pattern-lab-"));
  // An item with demo data of its own; a list of empty items that inherit the list's url and headline.
  await file("atoms/item/item.hbs", `<a href="{{ url }}">{{ headline }}</a><i>{{ icon }}</i>`);
  await file("atoms/item/item.json", JSON.stringify({ headline: "Item own", icon: "star" }));
  await file("molecules/list/list.hbs", `<ul>{{# items }}<li>{{> atoms-item }}</li>{{/ items }}</ul>`);
  await file("molecules/list/list.json", JSON.stringify({ url: "/root", headline: "Root", items: [{}, { headline: "Second" }] }));
  // "If set, print it": the section's context is the string, so the inner name is found only by Mustache's lookup.
  await file("atoms/quote/quote.hbs", `<q>Hi</q>{{# source }}<cite>{{ source }}</cite>{{/ source }}`);
  await file("atoms/quote/quote.json", JSON.stringify({ source: "Ada" }));
  // A dialog whose preview opens with a class on <body>, and a variant that sets another.
  await file("organisms/dialog/dialog.hbs", `<div class="dialog">{{ text }}</div>`);
  await file("organisms/dialog/dialog.json", JSON.stringify({ text: "Hello", bodyClass: "dlg-background" }));
  await file("organisms/dialog/dialog~wide.json", JSON.stringify({ bodyClass: "dlg-background wide" }));
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const MUSTACHE = PATTERN_LAB_COMPAT["pattern-lab-mustache"];
const HANDLEBARS = PATTERN_LAB_COMPAT["pattern-lab-handlebars"];
const render = (patternLab?: PatternLabCompat) => createRenderer({ patternsDir: tmp, ...(patternLab ? { patternLab } : {}) });
const off = (behaviour: keyof PatternLabCompat) => ({ ...MUSTACHE, [behaviour]: false });

describe("Pattern Lab compatibility", () => {
  it("is off without the setting: an include gets its own data beneath its caller's, a name the context lacks is empty", async () => {
    const r = render();
    expect((await r({ component: "molecules/list" })).html)
      .toBe(`<ul><li><a href="">Item own</a><i>star</i></li><li><a href="">Second</a><i>star</i></li></ul>`);
    expect((await r({ component: "atoms/quote" })).html).toBe(`<q>Hi</q><cite></cite>`);
    expect((await r({ component: "organisms/dialog" })).meta?.bodyClass).toBeUndefined();
  });

  it("gives an include only its caller's data, and finds names in the enclosing contexts", async () => {
    const r = render(MUSTACHE);
    expect((await r({ component: "molecules/list" })).html)
      .toBe(`<ul><li><a href="/root">Root</a><i></i></li><li><a href="/root">Second</a><i></i></li></ul>`);
    expect((await r({ component: "atoms/quote" })).html).toBe(`<q>Hi</q><cite>Ada</cite>`);
  });

  it("with Pattern Lab's Handlebars engine: an include's data and the body class, but no Mustache lookup", async () => {
    const r = render(HANDLEBARS);
    expect((await r({ component: "molecules/list" })).html)
      .toBe(`<ul><li><a href=""></a><i></i></li><li><a href="">Second</a><i></i></li></ul>`);
    expect((await r({ component: "atoms/quote" })).html).toBe(`<q>Hi</q><cite></cite>`);
    expect((await r({ component: "organisms/dialog" })).meta?.bodyClass).toBe("dlg-background");
  });

  it("leaves a component's own page with its own data", async () => {
    expect((await render(MUSTACHE)({ component: "atoms/item" })).html).toBe(`<a href="">Item own</a><i>star</i>`);
  });

  it("names the body class of the component's data, a variant's over its base's", async () => {
    const r = render(MUSTACHE);
    expect((await r({ component: "organisms/dialog" })).meta?.bodyClass).toBe("dlg-background");
    expect((await r({ component: "organisms/dialog", variant: "wide" })).meta?.bodyClass).toBe("dlg-background wide");
    expect((await r({ component: "atoms/quote" })).meta).toBeUndefined();
  });

  it("takes each behaviour off on its own for one render", async () => {
    const r = render(MUSTACHE);
    // Lookup off: the include's data is still only the caller's, so the empty item has no url or headline.
    expect((await r({ component: "molecules/list", patternLab: off("lookup") })).html)
      .toBe(`<ul><li><a href=""></a><i></i></li><li><a href="">Second</a><i></i></li></ul>`);
    // Include data off: the item's own data returns beneath the caller's; the url still comes from the list.
    expect((await r({ component: "molecules/list", patternLab: off("includeData") })).html)
      .toBe(`<ul><li><a href="/root">Item own</a><i>star</i></li><li><a href="/root">Second</a><i>star</i></li></ul>`);
    expect((await r({ component: "organisms/dialog", patternLab: off("bodyClass") })).meta?.bodyClass).toBeUndefined();
    // And back: the renderer's own setting again for a render that names none.
    expect((await r({ component: "atoms/quote" })).html).toBe(`<q>Hi</q><cite>Ada</cite>`);
  });
});
