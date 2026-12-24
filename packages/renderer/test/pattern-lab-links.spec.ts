// Pattern Lab's link. paths (#357), with compat, both engines: `{{ link.pages-about }}` in a template and a data string
// that is exactly `link.pages-about` give the pattern's workbench address under the base path. Only a whole value is
// replaced. A handle that names no pattern gives nothing in a template, stays as written in the data, and is a
// LINK_UNRESOLVED warning. Without compat, nothing changes.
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
  tmp = await mkdtemp(join(tmpdir(), "pd-pl-links-"));
  await file("pages/about/about.hbs", `<h1>About</h1>`);
  await file("pages/homepage/homepage.hbs", `<h1>Home</h1>`);
  // A link in the template, and links in the data: whole values, one inside a sentence, one in a list of items.
  await file("molecules/nav/nav.hbs", `<a href="{{ link.pages-homepage }}">Home</a>{{# items }}<a href="{{ url }}">{{ label }}</a>{{/ items }}<p>{{ note }}</p>`);
  await file("molecules/nav/nav.json", JSON.stringify({
    items: [{ url: "link.pages-about", label: "About" }],
    note: "see link.pages-about",
  }));
  // An include that writes its own link, inside a section where the context is an item.
  await file("atoms/back/back.hbs", `<a class="back" href="{{ link.pages-homepage }}">Back</a>`);
  await file("organisms/footer/footer.hbs", `{{# items }}{{> atoms-back }}{{/ items }}`);
  await file("organisms/footer/footer.json", JSON.stringify({ items: [{ x: 1 }] }));
  await file("molecules/broken/broken.hbs", `<a href="{{ link.pages-abuot }}">x</a><a href="{{ url }}">y</a>`);
  await file("molecules/broken/broken.json", JSON.stringify({ url: "link.pages-missing" }));
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const render = (patternLab?: PatternLabCompat, linkBase?: string) =>
  createRenderer({ patternsDir: tmp, ...(patternLab ? { patternLab } : {}), ...(linkBase ? { linkBase } : {}) });

describe("Pattern Lab's link. paths", () => {
  for (const engine of ["pattern-lab-mustache", "pattern-lab-handlebars"] as const) {
    it(`${engine}: a template's link and a data string that is exactly link.<handle> give the workbench address`, async () => {
      const r = render(PATTERN_LAB_COMPAT[engine]);
      const { html, meta } = await r({ component: "molecules/nav" });
      expect(html).toBe(`<a href="/pages/homepage/">Home</a><a href="/pages/about/">About</a><p>see link.pages-about</p>`);
      expect((meta?.diagnostics ?? []).filter(d => d.kind === "LINK_UNRESOLVED")).toEqual([]);
    });
  }

  it("in an include, also inside a section whose context is an item", async () => {
    const { html } = await render(PATTERN_LAB_COMPAT["pattern-lab-handlebars"])({ component: "organisms/footer" });
    expect(html).toBe(`<a class="back" href="/pages/homepage/">Back</a>`);
  });

  it("under the build's base path", async () => {
    const { html } = await render(PATTERN_LAB_COMPAT["pattern-lab-mustache"], "/pd/")({ component: "molecules/nav" });
    expect(html).toContain(`<a href="/pd/pages/homepage/">Home</a><a href="/pd/pages/about/">About</a>`);
  });

  it("a handle that names no pattern: nothing in the template, the data as written, a warning for each", async () => {
    const { html, meta } = await render(PATTERN_LAB_COMPAT["pattern-lab-mustache"])({ component: "molecules/broken" });
    expect(html).toBe(`<a href="">x</a><a href="link.pages-missing">y</a>`);
    expect((meta?.diagnostics ?? []).filter(d => d.kind === "LINK_UNRESOLVED").map(d => [d.severity, d.message.split(" (")[0]])).toEqual([
      ["warning", "link.pages-missing names no pattern"],
      ["warning", "link.pages-abuot names no pattern"],
    ]);
  });

  it("without compat, or with the behaviour off: nothing changes", async () => {
    for (const r of [render(), render({ ...PATTERN_LAB_COMPAT["pattern-lab-mustache"], links: false })]) {
      const { html, meta } = await r({ component: "molecules/nav" });
      expect(html).toBe(`<a href="">Home</a><a href="link.pages-about">About</a><p>see link.pages-about</p>`);
      expect((meta?.diagnostics ?? []).filter(d => d.kind === "LINK_UNRESOLVED")).toEqual([]);
    }
  });
});
