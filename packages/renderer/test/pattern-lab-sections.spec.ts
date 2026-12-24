// Mustache's empty values in sections (#503), with compat "pattern-lab-mustache": a section over "" or 0 is skipped
// and an inverted section over them renders, as mustache.js 4.2.0 does (the expected strings are its output). Without
// the name lookup (no compat, or "pattern-lab-handlebars"), Handlebars' own rule stays. Per template: an include
// keeps its own rule, and its caller's comes back after it.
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

const SECTIONS = `[{{# note }}n{{ note }}{{/ note }}|{{^ note }}no note{{/ note }}]`
  + `[{{# count }}c{{ count }}{{/ count }}|{{^ count }}no count{{/ count }}]`
  + `[{{# items }}i{{/ items }}|{{^ items }}no items{{/ items }}]`
  + `[{{# off }}o{{/ off }}|{{^ off }}not on{{/ off }}]`
  + `[{{# label }}{{ label }}{{/ label }}|{{# total }}{{ total }}{{/ total }}]`;

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-pl-sections-"));
  await file("atoms/field/field.hbs", SECTIONS);
  await file("atoms/field/field.json", JSON.stringify({ note: "", count: 0, items: [], off: false, label: "Name", total: 3 }));
  // The same sections in an include, then in the caller again after it.
  await file("molecules/form/form.hbs", `{{> atoms-field }}{{# note }}after{{/ note }}`);
  await file("molecules/form/form.json", JSON.stringify({ note: "", count: 0, items: [], off: false, label: "Name", total: 3 }));
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const render = (patternLab?: PatternLabCompat) => createRenderer({ patternsDir: tmp, ...(patternLab ? { patternLab } : {}) });

// mustache.js 4.2.0, Mustache.render(SECTIONS, { note: "", count: 0, items: [], off: false, label: "Name", total: 3 }).
const MUSTACHE = "[|no note][|no count][|no items][|not on][Name|3]";
// Handlebars: "" and 0 are not empty in a section; without the name lookup, a name inside a section over a value
// is looked up on that value, so it gives nothing.
const HANDLEBARS = "[n|][c|][|no items][|not on][|]";

describe("sections over empty values", () => {
  it(`compat "pattern-lab-mustache": "" and 0 are empty, as in Mustache`, async () => {
    const { html } = await render(PATTERN_LAB_COMPAT["pattern-lab-mustache"])({ component: "atoms/field" });
    expect(html).toBe(MUSTACHE);
  });

  it("in an include, and in its caller after it", async () => {
    const { html } = await render(PATTERN_LAB_COMPAT["pattern-lab-mustache"])({ component: "molecules/form" });
    expect(html).toBe(MUSTACHE);
  });

  it(`without compat, and with "pattern-lab-handlebars": Handlebars' own rule`, async () => {
    expect((await render()({ component: "atoms/field" })).html).toBe(HANDLEBARS);
    expect((await render(PATTERN_LAB_COMPAT["pattern-lab-handlebars"])({ component: "atoms/field" })).html).toBe(HANDLEBARS);
  });
});
