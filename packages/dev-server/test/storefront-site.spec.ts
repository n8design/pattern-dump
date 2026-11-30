// site.globals, checked against the `site` property partials/document's schema declares — with the same
// checker as page frontmatter, coercion off. Declared, not inferred: every way it can be wrong, with its
// exact message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { DiscoveryMap } from "@pattern-dump/contracts";
import { validateConfig } from "@pattern-dump/config";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { checkSite } from "../src/storefront/site.js";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { readPages } from "../src/storefront/pages.js";
import { save } from "../../../test-support/save.js";

/** What these cases compare: the values and the problems (navigations have their own spec). */
const vp = (c: { values: unknown; problems: string[] }) => ({ values: c.values, problems: c.problems });

let tmp = "";
const maps: Record<string, DiscoveryMap> = {};

const FULL = {
  required: ["site"],
  properties: {
    site: {
      type: "object",
      required: ["title"],
      properties: {
        title: { type: "string" },
        version: { type: ["number", "string"] },
        theme: { type: "string", enum: ["light", "dark"] },
        year: { type: "integer" },
        links: { type: "array", items: { type: "string" } },
      },
    },
  },
};

/** A site that holds objects and lists of objects. */
const NESTED = {
  properties: {
    site: {
      type: "object",
      properties: {
        home: { type: "object", required: ["label"], properties: { page: { type: "string" }, label: { type: "string" } } },
        links: { type: "array", items: { type: "object", properties: { label: { type: "string" }, href: { type: "string" } } } },
        tags: { type: "array", items: { type: "string", enum: ["a", "b"] } },
        // An object with no type, by its properties alone; and one that declares nothing inside.
        meta: { properties: { note: { type: "string" } } },
        social: { type: "object" },
      },
    },
  },
};

/** One project per case: name → files under its patterns folder. */
const PROJECTS: Record<string, Record<string, string>> = {
  full: { "partials/document/document.hbs": "<div></div>", "partials/document/document.schema.json": JSON.stringify(FULL) },
  optional: { "partials/document/document.hbs": "<div></div>", "partials/document/document.schema.json": JSON.stringify({ properties: FULL.properties }) },
  noSchema: { "partials/document/document.hbs": "<div></div>" },
  noSite: { "partials/document/document.hbs": "<div></div>", "partials/document/document.schema.json": JSON.stringify({ properties: { other: { type: "string" } } }) },
  broken: { "partials/document/document.hbs": "<div></div>", "partials/document/document.schema.json": "{ not json" },
  noBase: { "layouts/page/page.hbs": "<main></main>" },
  // The frame by its name before 1.0, alone, and beside the new one.
  oldName: { "partials/base/base.hbs": "<div></div>", "partials/base/base.schema.json": JSON.stringify(FULL) },
  bothNames: { "partials/base/base.hbs": "<div></div>", "partials/document/document.hbs": "<div></div>",
    "partials/document/document.schema.json": JSON.stringify(FULL) },
  nested: { "partials/document/document.hbs": "<div></div>", "partials/document/document.schema.json": JSON.stringify(NESTED) },
  // A skin that lists one navigation by name, beside a value of its own.
  navs: { "partials/document/document.hbs": "<div></div>", "partials/document/document.schema.json": JSON.stringify({ properties: { site: { type: "object", properties: {
    title: { type: "string" }, navigations: { type: "object", properties: { footer: { description: "At the foot of every page" } } },
  } } } }) },
};

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-site-"));
  for (const [name, files] of Object.entries(PROJECTS)) {
    for (const [path, body] of Object.entries(files)) {
      const file = join(tmp, name, ...path.split("/"));
      await mkdir(dirname(file), { recursive: true });
      await save(file, body);
    }
    maps[name] = (await buildDiscoveryMap(join(tmp, name))).discoveryMap;
  }
});

afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("checkSite — values partials/document declares", () => {
  it("passes declared values through as they are", async () => {
    const site = { title: "Docs", version: 2, theme: "dark", year: 2026, links: ["a", "b"] };
    expect(vp(await checkSite(site, maps.full))).toEqual({ values: site, problems: [] });
  });

  it("tries a union's types in order", async () => {
    expect((await checkSite({ title: "Docs", version: "beta" }, maps.full)).problems).toEqual([]);
    expect((await checkSite({ title: "Docs", version: 3 }, maps.full)).problems).toEqual([]);
    expect((await checkSite({ title: "Docs", version: true }, maps.full)).problems).toEqual(["site.globals.version must be a number (got true)"]);
  });

  it("checks an enum", async () => {
    expect((await checkSite({ title: "Docs", theme: "sepia" }, maps.full)).problems).toEqual([`site.globals.theme must be one of "light", "dark" (got "sepia")`]);
  });

  it("coerces nothing: a config value must already be its declared type", async () => {
    expect((await checkSite({ title: 7, year: "2026", links: "a" }, maps.full)).problems).toEqual([
      "site.globals.title must be text (got 7)",
      `site.globals.year must be a whole number (got "2026")`,
      `site.globals.links must be a list (got "a")`,
    ]);
  });

  it("refuses a key it does not declare, suggesting the one probably meant, and requires what it requires", async () => {
    expect(vp(await checkSite({ titel: "Docs", colour: "red" }, maps.full))).toEqual({
      values: {},
      problems: [
        `site.globals.titel is not declared by partials/document: did you mean "title"?`,
        "site.globals.colour is not declared by partials/document",
        "site.globals.title is required by partials/document",
      ],
    });
  });
});

describe("checkSite — partials/base, the frame's name before 1.0", () => {
  it("fails a project that has it and no partials/document, with or without site values", async () => {
    expect(vp(await checkSite({ title: "Docs" }, maps.oldName))).toEqual({ values: {}, problems: ["partials/base is now partials/document: rename the file"] });
    expect((await checkSite(undefined, maps.oldName)).problems).toEqual(["partials/base is now partials/document: rename the file"]);
  });

  it("is only a component beside partials/document, which declares the site", async () => {
    expect(vp(await checkSite({ title: "Docs" }, maps.bothNames))).toEqual({ values: { title: "Docs" }, problems: [] });
  });
});

describe("checkSite — inside objects and lists", () => {
  const check = async (site: Record<string, unknown>) => (await checkSite(site, maps.nested)).problems;

  it("checks a nested value's type, with its path", async () => {
    expect(await check({ home: { page: 5, label: "Home" } })).toEqual(["site.globals.home.page must be text (got 5)"]);
  });

  it("refuses a nested key it does not declare, suggesting the one probably meant", async () => {
    expect(await check({ home: { pgae: "/", label: "Home" } }))
      .toEqual([`site.globals.home.pgae is not declared by partials/document: did you mean "page"?`]);
  });

  it("requires a nested key the schema requires", async () => {
    expect(await check({ home: { page: "/" } })).toEqual(["site.globals.home.label is required by partials/document"]);
  });

  it("checks every item of a list, with its index", async () => {
    expect(await check({ links: [{ label: "A", href: "/a" }, { label: 2, href: "/b" }], tags: ["a", "c"] })).toEqual([
      "site.globals.links[1].label must be text (got 2)",
      `site.globals.tags[1] must be one of "a", "b" (got "c")`,
    ]);
    expect(await check({ links: ["/a"] })).toEqual([`site.globals.links[0] must be an object (got "/a")`]);
  });

  it("reports every problem, not only the first", async () => {
    const r = await checkSite({ home: { page: 5 }, links: [{ label: 2 }, { lable: "x" }], meta: { note: 1 }, titel: "x" }, maps.nested);
    expect(vp(r)).toEqual({
      values: {},
      problems: [
        "site.globals.home.page must be text (got 5)",
        "site.globals.home.label is required by partials/document",
        "site.globals.links[0].label must be text (got 2)",
        `site.globals.links[1].lable is not declared by partials/document: did you mean "label"?`,
        "site.globals.meta.note must be text (got 1)",
        "site.globals.titel is not declared by partials/document",
      ],
    });
  });

  it("passes nested values through as they are, and takes an object that declares nothing inside as closed", async () => {
    const site = { home: { page: "/", label: "Home" }, links: [{ label: "A", href: "/a" }], tags: ["b"], meta: { note: "n" }, social: {} };
    expect(vp(await checkSite(site, maps.nested))).toEqual({ values: site, problems: [] });
    expect(await check({ social: { x: "@pd" } })).toEqual(["site.globals.social.x is not declared by partials/document"]);
  });
});

describe("checkSite — navigations", () => {
  const PAGES = new Set(["index.md", "about.md"]);

  it("takes navigations apart from the other values, checked by their own shape", async () => {
    const r = await checkSite({ title: "Docs", navigations: { footer: [{ page: "about.md" }] } }, maps.navs!, PAGES);
    expect(r).toEqual({ values: { title: "Docs" }, navigations: { footer: [{ page: "about.md" }] }, listed: ["footer"], collections: [], categories: false, problems: [], notes: [] });
  });

  it("reports a navigation's problem once, by its own check, beside the other values' problems", async () => {
    expect((await checkSite({ title: 3, navigations: { footer: [{ page: 5 }], legal: [] } }, maps.navs!, PAGES)).problems).toEqual([
      "site.globals.title must be text (got 3)",
      `site.globals.navigations.footer[0].page must be the path of a page in the pages folder, such as "about.md" (got 5)`,
      `site.globals.navigations.legal is not a navigation partials/document lists (it lists "footer")`,
    ]);
  });

  it("lists the skin's navigations even when the config sets none", async () => {
    expect(await checkSite({ title: "Docs" }, maps.navs!, PAGES)).toMatchObject({ navigations: {}, listed: ["footer"], problems: [] });
  });
});

describe("checkSite — when there is nothing to check against", () => {
  it("requires site.globals when partials/document requires a site", async () => {
    expect(vp(await checkSite(undefined, maps.full))).toEqual({ values: {}, problems: ["site.globals is required by partials/document"] });
    expect(vp(await checkSite(undefined, maps.optional))).toEqual({ values: {}, problems: [] });
  });

  it("refuses a site that nothing declares", async () => {
    expect((await checkSite({ title: "Docs" }, maps.noSchema)).problems).toEqual(["site.globals is set, but partials/document declares no site, so no layout can use it"]);
    expect((await checkSite({ title: "Docs" }, maps.noSite)).problems).toEqual(["site.globals is set, but partials/document declares no site, so no layout can use it"]);
    expect((await checkSite({ title: "Docs" }, maps.noBase)).problems).toEqual(["site.globals is set, but there is no partials/document to declare what it holds"]);
  });

  it("is fine with no site where none is declared", async () => {
    for (const name of ["noSchema", "noSite", "noBase"]) expect(vp(await checkSite(undefined, maps[name])), name).toEqual({ values: {}, problems: [] });
  });

  it("reports a schema it cannot read", async () => {
    const r = await checkSite({ title: "Docs" }, maps.broken);
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatch(/^the schema of partials\/document cannot be read: /);
  });
});

describe("checkSite — the storefront bench", () => {
  it("accepts the bench's site against its partials/document", async () => {
    const bench = fileURLToPath(new URL("../../../storefront-bench/", import.meta.url));
    const map = (await buildDiscoveryMap(join(bench, "src", "patterns"))).discoveryMap;
    const site = validateConfig(benchConfig, "storefront-bench").site?.globals;
    const pages = new Set([...(await readPages(join(bench, "pages"))).files.values()].map(f => f.path));
    const r = await checkSite(site, map, pages);
    expect(vp(r)).toEqual({
      values: { title: "Storefront bench", tagline: "A website written in markdown", href: "/", year: "2026", footer: "Built with Pattern Dump from the storefront bench." },
      problems: [],
    });
    expect(r.listed).toEqual(["footer"]);
    expect(Object.keys(r.navigations)).toEqual(["footer"]);
  });
});
