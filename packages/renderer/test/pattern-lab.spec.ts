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

// A package that declares its own `compat` (patternLabBySource): its components keep it, the project's follow its own.
describe("Pattern Lab compatibility of a package", () => {
  let root = "";
  const put = async (path: string, text: string): Promise<void> => {
    await mkdir(join(root, path, ".."), { recursive: true });
    await save(join(root, path), text);
  };
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "pd-pattern-lab-pkg-"));
    // The package: an item with its own data, a list that includes it, a quote that needs the lookup, a dialog.
    await put("pkg/atoms/pkg-item/pkg-item.hbs", `<a href="{{ url }}">{{ headline }}</a>`);
    await put("pkg/atoms/pkg-item/pkg-item.json", JSON.stringify({ headline: "Pkg own" }));
    await put("pkg/molecules/pkg-list/pkg-list.hbs", `<ul>{{# items }}<li>{{> atoms-pkg-item }}</li>{{/ items }}</ul>`);
    await put("pkg/molecules/pkg-list/pkg-list.json", JSON.stringify({ url: "/pkg", headline: "Pkg root", items: [{}] }));
    await put("pkg/atoms/pkg-quote/pkg-quote.hbs", `{{# source }}<cite>{{ source }}</cite>{{/ source }}`);
    await put("pkg/atoms/pkg-quote/pkg-quote.json", JSON.stringify({ source: "Ada" }));
    await put("pkg/organisms/pkg-dialog/pkg-dialog.hbs", `<div>{{ text }}</div>`);
    await put("pkg/organisms/pkg-dialog/pkg-dialog.json", JSON.stringify({ text: "Hi", bodyClass: "pkg-bg" }));
    // The project: an item with its own data and a list of it, a list of the package's items, and a dialog.
    await put("own/atoms/own-item/own-item.hbs", `<a href="{{ url }}">{{ headline }}</a>`);
    await put("own/atoms/own-item/own-item.json", JSON.stringify({ headline: "Own" }));
    await put("own/molecules/own-list/own-list.hbs", `<ul>{{# items }}<li>{{> atoms-own-item }}</li>{{/ items }}</ul>`);
    await put("own/molecules/own-list/own-list.json", JSON.stringify({ url: "/own", headline: "Own root", items: [{}] }));
    await put("own/molecules/mixed/mixed.hbs", `<ul>{{# items }}<li>{{> atoms-pkg-item }}</li>{{/ items }}</ul>`);
    await put("own/molecules/mixed/mixed.json", JSON.stringify({ url: "/mixed", headline: "Mixed root", items: [{}] }));
    await put("own/organisms/own-dialog/own-dialog.hbs", `<div>{{ text }}</div>`);
    await put("own/organisms/own-dialog/own-dialog.json", JSON.stringify({ text: "Hi", bodyClass: "own-bg" }));
  });
  afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

  const renderWith = (patternLab?: PatternLabCompat) => createRenderer({
    patternsDir: join(root, "own"),
    patternRoots: [{ dir: join(root, "own") }, { dir: join(root, "pkg"), source: "@acme/ui" }],
    patternLabBySource: { "@acme/ui": MUSTACHE },
    ...(patternLab ? { patternLab } : {}),
  });

  it("applies the package's to its own components only, with the project's off", async () => {
    const r = renderWith();
    // The package's list: its item gets only the list's data (include data), found by the lookup.
    expect((await r({ component: "molecules/pkg-list" })).html).toBe(`<ul><li><a href="/pkg">Pkg root</a></li></ul>`);
    expect((await r({ component: "atoms/pkg-quote" })).html).toBe(`<cite>Ada</cite>`);
    expect((await r({ component: "organisms/pkg-dialog" })).meta?.bodyClass).toBe("pkg-bg");
    // The project's own: Pattern Dump's rules, the item's own data beneath, no lookup (the url is the list's, out of
    // the section's context), no body class.
    expect((await r({ component: "molecules/own-list" })).html).toBe(`<ul><li><a href="">Own</a></li></ul>`);
    expect((await r({ component: "organisms/own-dialog" })).meta?.bodyClass).toBeUndefined();
  });

  it("gives a package's component its rules where a project's component includes it", async () => {
    // The included package item gets only its caller's data; the project's template has no lookup, so the
    // section's context alone gives the url and headline: none.
    expect((await renderWith()({ component: "molecules/mixed" })).html).toBe(`<ul><li><a href=""></a></li></ul>`);
    // With the project's compat on too, the caller's template has the lookup and passes its contexts on.
    expect((await renderWith(MUSTACHE)({ component: "molecules/mixed" })).html).toBe(`<ul><li><a href="/mixed">Mixed root</a></li></ul>`);
  });

  it("keeps the package's when a render turns the project's off, as pd audit does", async () => {
    const r = renderWith(MUSTACHE);
    expect((await r({ component: "molecules/pkg-list", patternLab: off("includeData") })).html)
      .toBe(`<ul><li><a href="/pkg">Pkg root</a></li></ul>`);
    expect((await r({ component: "molecules/own-list", patternLab: off("includeData") })).html)
      .toBe(`<ul><li><a href="/own">Own</a></li></ul>`);
  });
});
