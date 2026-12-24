import { describe, it, expect } from "vitest";
import { configProblems, sameHostWorkbenchPath, storefrontBasePath, validateConfig } from "./validate.js";
import { defineConfig } from "./index.js";

const valid = {
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles", entry: "styles.scss" },
  themes: { dir: "./themes", default: "light", switch: "attribute", order: ["teal", "red"], swatch: { slots: ["--a"] } },
  assets: { strategy: "central", dir: ["./assets/images", "./assets/css"], css: ["css/fonts.css"] },
  scriptsDir: "./src/scripts", globalScripts: ["nav", "https://cdn.example/x.js"],
  dataDir: "./src/data", helpers: "./src/helpers", documentBase: ["base"], overviews: false,
  shell: { brand: { title: "T", logo: { light: "/a.svg", dark: "/b.svg" }, logoAlt: "T", href: "/" } },
  packages: ["pkg-a", { name: "pkg-b", exclude: ["x/**"] }, { name: "pkg-c", styles: false }], exclude: ["drafts/**"],
  build: { outDir: "./site", basePath: "/docs/", audit: false, skipChecks: ["a11y"], workbench: true },
  dev: { clearScreen: false },
  images: { quality: 75, effort: 4 },
  site: {
    pagesDir: "./pages", outDir: "./site-www", host: "docs.localhost", workbenchUrl: "https://workbench.example.com/",
    globals: { title: "Docs", footer: "Made here", social: { links: ["a"] } },
    images: { quality: 80 },
  },
};

const siteProblems = (sf: Record<string, unknown>) => configProblems({ ...valid, site: sf });

describe("inputs refused before 1.0, so they never need to become warnings later (#243)", () => {
  it("names a key a packages object doesn't have, with the nearest", () => {
    expect(configProblems({ ...valid, packages: [{ name: "@acme/ui", excludes: ["**/_*"] }] }))
      .toEqual([`unknown key "packages[0].excludes": did you mean "packages[0].exclude"?`]);
    expect(configProblems({ ...valid, packages: ["@acme/a", { name: "@acme/ui", exclude: ["x"], styles: false }] })).toEqual([]);
  });

  it("names a key the logo object doesn't have", () => {
    expect(configProblems({ ...valid, shell: { brand: { logo: { light: "/l.svg", dark: "/d.svg", darkk: "/x.svg" } } } }))
      .toEqual([`unknown key "shell.brand.logo.darkk": did you mean "shell.brand.logo.dark"?`]);
    expect(configProblems({ ...valid, shell: { brand: { logo: { light: "/l.svg", dark: "/d.svg" } } } })).toEqual([]);
  });

  it("refuses a site host that is the workbench's or the MCP server's, with no mcp key", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const host of ["localhost", "pd.localhost", "127.0.0.1"]) {
      expect(siteProblems({ ...base, host }), host).toEqual([`"site.host": "${host}" is the workbench's: give the site a name of its own, such as "live.localhost"`]);
    }
    expect(siteProblems({ ...base, host: "mcp.localhost" })).toEqual([`"site.host": "mcp.localhost" is the MCP server's: give the site a name of its own, such as "live.localhost"`]);
    for (const host of ["::1", "[::1]"]) {
      expect(siteProblems({ ...base, host }), host).toEqual([`"site.host": "${host}" is the workbench's: give the site a name of its own, such as "live.localhost"`]);
      expect(configProblems({ ...valid, mcp: { host } }), host).toEqual([`"mcp.host": "${host}" is the workbench's: give the MCP server a name of its own, such as "mcp.localhost"`]);
    }
    expect(siteProblems({ ...base, host: "docs.localhost" })).toEqual([]);
    // With an mcp host of its own, mcp.localhost is free for the site.
    expect(configProblems({ ...valid, mcp: { host: "agent.localhost" }, site: { ...base, host: "mcp.localhost" } })).toEqual([]);
  });
});

describe("configProblems", () => {
  it("accepts every documented option", () => {
    expect(configProblems(valid)).toEqual([]);
  });

  it("dev.clearScreen: true or false", () => {
    expect(configProblems({ ...valid, dev: { clearScreen: true } })).toEqual([]);
    expect(configProblems({ ...valid, dev: { clearScreen: "no" } })).toEqual([expect.stringContaining("dev.clearScreen")]);
    expect(configProblems({ ...valid, dev: { clear: false } })).toEqual([expect.stringContaining('unknown key "dev.clear"')]);
  });

  it("build.skipChecks: a list of the checks pd build may skip", () => {
    const build = (skipChecks: unknown) => configProblems({ ...valid, build: { skipChecks } });
    expect(build([])).toEqual([]);
    expect(build(["a11y", "html"])).toEqual([]);
    const said = `"build.skipChecks" must be a list of the checks pd build may skip: "a11y", "html"`;
    expect(build(["links"])).toEqual([said]);
    expect(build("a11y")).toEqual([said]);
  });

  it("shell.start: a string (whether it names a component is checked at start)", () => {
    expect(configProblems({ ...valid, shell: { start: "layouts/home" } })).toEqual([]);
    expect(configProblems({ ...valid, shell: { start: 3 } })).toEqual([`"shell.start" must be a string`]);
  });

  it("shell.inset: rem from 0 to 8", () => {
    for (const ok of [0, 1, 0.5, 8]) expect(configProblems({ ...valid, shell: { inset: ok } }), String(ok)).toEqual([]);
    for (const no of [-1, 9, "1rem", Number.NaN]) {
      expect(configProblems({ ...valid, shell: { inset: no } }), String(no)).toEqual([`"shell.inset" must be a number of rem from 0 to 8, such as 1 (0 for none)`]);
    }
  });

  it("generator: \"version\", \"name\" or false; shell.credit: true or false", () => {
    for (const ok of ["version", "name", false]) expect(configProblems({ ...valid, generator: ok }), String(ok)).toEqual([]);
    for (const no of [true, "Pattern Dump", "off", null]) {
      expect(configProblems({ ...valid, generator: no }), String(no))
        .toEqual([`"generator" must be "version" (Pattern Dump and its version), "name" (Pattern Dump alone) or false (none)`]);
    }
    for (const ok of [true, false]) expect(configProblems({ ...valid, shell: { credit: ok } })).toEqual([]);
    expect(configProblems({ ...valid, shell: { credit: "no" } })).toEqual([`"shell.credit" must be true or false`]);
  });

  it("mcp.host: a host name of its own", () => {
    expect(configProblems({ ...valid, mcp: { host: "tools.localhost" } })).toEqual([]);
    expect(configProblems({ ...valid, mcp: { host: "http://tools.localhost:4000" } })).toEqual([`"mcp.host" must be a host name with no scheme, port or path, such as "live.localhost"`]);
    expect(configProblems({ ...valid, mcp: { host: "pd.localhost" } })).toEqual([`"mcp.host": "pd.localhost" is the workbench's: give the MCP server a name of its own, such as "mcp.localhost"`]);
    expect(configProblems({ ...valid, mcp: { host: "docs.localhost" } })).toEqual([`"mcp.host": "docs.localhost" is the site's host as well: give the MCP server a name of its own, such as "mcp.localhost"`]);
    expect(configProblems({ ...valid, mcp: { port: 1 } })).toEqual([`unknown key "mcp.port": did you mean "mcp.host"?`]);
  });

  it("build.graph: a boolean", () => {
    expect(configProblems({ ...valid, build: { graph: false } })).toEqual([]);
    expect(configProblems({ ...valid, build: { graph: "no" } })).toEqual([`"build.graph" must be true or false`]);
  });

  it("styles.tokens: a path to the DTCG file, or false", () => {
    expect(configProblems({ ...valid, styles: { dir: "s", tokens: "s/design.tokens.json" } })).toEqual([]);
    expect(configProblems({ ...valid, styles: { dir: "s", tokens: false } })).toEqual([]);
    for (const tokens of [true, "", ["a.json"]]) {
      expect(configProblems({ ...valid, styles: { dir: "s", tokens } }))
        .toEqual([`"styles.tokens" must be a path to the DTCG file, such as "src/styles/design.tokens.json", or false for none`]);
    }
  });

  it("build.workbench: a boolean", () => {
    expect(configProblems({ ...valid, build: { workbench: false } })).toEqual([]);
    expect(configProblems({ ...valid, build: { workbench: "no" } })).toEqual([`"build.workbench" must be true or false`]);
  });

  it("images: quality a whole number from 1 to 100, effort from 0 to 6, for the project and per site", () => {
    expect(configProblems({ ...valid, images: { quality: 1, effort: 0 } })).toEqual([]);
    expect(configProblems({ ...valid, images: { quality: 100, effort: 6 } })).toEqual([]);
    expect(configProblems({ ...valid, images: { quality: 0, effort: 7 } })).toEqual([
      `"images.quality" must be a whole number from 1 to 100 (WebP quality)`,
      `"images.effort" must be a whole number from 0 to 6 (WebP effort: 0 fastest, 6 smallest)`,
    ]);
    expect(configProblems({ ...valid, images: { quality: 75.5, effort: "4" } })).toEqual([
      `"images.quality" must be a whole number from 1 to 100 (WebP quality)`,
      `"images.effort" must be a whole number from 0 to 6 (WebP effort: 0 fastest, 6 smallest)`,
    ]);
    expect(siteProblems({ ...valid.site, images: { quality: 101 } })).toEqual([
      `"site.images.quality" must be a whole number from 1 to 100 (WebP quality)`,
    ]);
    expect(configProblems({ ...valid, images: { qualty: 80 } })[0]).toMatch(/"images\.qualty"/);
  });

  it("accepts the minimal config, with no strategy", () => {
    // Also a type check: defineConfig must accept it, so `npm run typecheck` fails if strategy
    // becomes required again.
    const minimal = defineConfig({ sourceDir: "s", patternsDir: "p", outDir: "o", styles: { dir: "d" } });
    expect(configProblems(minimal)).toEqual([]);
  });

  it("names a missing required key, and the typo that probably meant it", () => {
    const { outDir, ...rest } = valid;
    expect(configProblems({ ...rest, outdir: outDir }))
      .toEqual([`missing required "outDir" (found "outdir": did you mean "outDir"?)`]);
    expect(configProblems({ ...rest })).toEqual([`missing required "outDir"`]);
    // styles is optional, so a typo of it is an unknown key.
    const { styles, ...noStyles } = valid;
    expect(configProblems({ ...noStyles, style: styles })).toEqual([`unknown key "style": did you mean "styles"?`]);
  });

  it("sourceDir, patternsDir and styles are optional: a site whose patterns all come from packages names none", () => {
    expect(configProblems({ outDir: "o" })).toEqual([]);
    const defaults = { sourceDir: "./src", patternsDir: "./src/patterns", styles: { strategy: "parallel", dir: "./src/styles" } };
    expect(validateConfig({ outDir: "o" }, "test")).toEqual({ outDir: "o", ...defaults });
    // defineConfig fills none of them: a default is not a folder the config names (withOwnManifest).
    const written = { outDir: "o" };
    expect(defineConfig(written)).toBe(written);
    expect(defineConfig(written)).toEqual({ outDir: "o" });
    // The other two follow sourceDir.
    expect(validateConfig({ outDir: "o", sourceDir: "./site" }, "test")).toMatchObject({ patternsDir: "./site/patterns", styles: { dir: "./site/styles" } });
    // What is given is kept, and still checked.
    expect(validateConfig({ outDir: "o", patternsDir: "./p", styles: { dir: "./s" } }, "test")).toMatchObject({ sourceDir: "./src", patternsDir: "./p", styles: { dir: "./s" } });
    expect(configProblems({ outDir: "o", patternsDir: 3 })).toEqual([`"patternsDir" must be a string`]);
  });

  it("rejects unknown keys at any depth, with a suggestion when one is close", () => {
    expect(configProblems({ ...valid, dataDirectory: "x", colour: 1 })).toEqual([
      `unknown key "dataDirectory"`,
      `unknown key "colour"`,
    ]);
    expect(configProblems({ ...valid, overview: true })).toEqual([`unknown key "overview": did you mean "overviews"?`]);
    expect(configProblems({ ...valid, styles: { ...valid.styles, entries: "x" } }))
      .toEqual([`unknown key "styles.entries": did you mean "styles.entry"?`]);
  });

  it("reports wrong value types by path", () => {
    expect(configProblems({ ...valid, overviews: "no", assets: { dir: 3 }, themes: { dir: "t" } })).toEqual([
      `missing required "themes.default"`,
      `"assets.dir" must be a string or a list of strings`,
      `"overviews" must be true or false`,
    ]);
  });

  it("themes.titles: each theme's title by its file name, a text that isn't empty", () => {
    expect(configProblems({ ...valid, themes: { default: "blue", titles: { blue: "Blue", "teams.hc": "Teams high contrast" } } })).toEqual([]);
    const message = `"themes.titles" must be an object of each theme's title by its file name, such as { dark: "Dark mode" }`;
    for (const bad of [["Blue"], "Blue", { blue: "" }, { blue: 3 }]) {
      expect(configProblems({ ...valid, themes: { default: "blue", titles: bad } }), JSON.stringify(bad)).toEqual([message]);
    }
  });

  it("globalScripts: ids, URLs, and { src, classic } for a classic script", () => {
    expect(configProblems({ ...valid, globalScripts: ["dialog", "https://cdn.example/x.js", { src: "legacy", classic: true }, { src: "nav" }] })).toEqual([]);
    const message = `"globalScripts" must be a list of script ids or URLs, each one written as { src: "legacy-menu", classic: true } to load it as a classic script`;
    for (const bad of ["dialog", [{ classic: true }], [{ src: "x", classic: "yes" }], [{ src: "x", type: "classic" }], [3]]) {
      expect(configProblems({ ...valid, globalScripts: bad }), JSON.stringify(bad)).toEqual([message]);
    }
  });

  it("themes.order: a list of theme names (whether each names a theme is a warning at start)", () => {
    expect(configProblems({ ...valid, themes: { default: "blue", order: [] } })).toEqual([]);
    expect(configProblems({ ...valid, themes: { default: "blue", order: ["teal", "teams.light"] } })).toEqual([]);
    expect(configProblems({ ...valid, themes: { default: "blue", order: "teal" } })).toEqual([`"themes.order" must be a list of strings`]);
    expect(configProblems({ ...valid, themes: { default: "blue", ordr: ["teal"] } })).toEqual([`unknown key "themes.ordr": did you mean "themes.order"?`]);
  });

  it("accepts themes with only a default, for a theme a package provides", () => {
    expect(configProblems({ ...valid, themes: { default: "blue" } })).toEqual([]);
  });

  it("rejects a package option of the wrong type", () => {
    expect(configProblems({ ...valid, packages: [{ name: "pkg-a", styles: "no" }] })).toEqual([
      `"packages" must be a list of package names or { name, exclude, styles } objects`,
    ]);
  });

  it("rejects the strategies that are not implemented, instead of ignoring them", () => {
    expect(configProblems({ ...valid, styles: { ...valid.styles, strategy: "co-located" } }))
      .toEqual([`"styles.strategy": "co-located" is not supported yet: use "parallel", or leave it out`]);
    expect(configProblems({ ...valid, assets: { strategy: "component-relative" } }))
      .toEqual([`"assets.strategy": "component-relative" is not supported yet: use "central", or leave it out`]);
    expect(configProblems({ ...valid, styles: { ...valid.styles, strategy: "flat" } }))
      .toEqual([`"styles.strategy" must be "parallel"`]);
  });

  it("rejects a config that is not an object", () => {
    expect(configProblems(undefined)).toHaveLength(1);
    expect(configProblems([])).toHaveLength(1);
  });
});

describe("configProblems — storefront", () => {
  it("needs only pagesDir and outDir", () => {
    expect(siteProblems({ pagesDir: "./pages", outDir: "./www" })).toEqual([]);
  });

  it("names a missing required key, and the typo that probably meant it", () => {
    expect(siteProblems({ outDir: "./www" })).toEqual([`missing required "site.pagesDir"`]);
    expect(siteProblems({ pageDir: "./pages", outDir: "./www" }))
      .toEqual([`missing required "site.pagesDir" (found "site.pageDir": did you mean "site.pagesDir"?)`]);
  });

  it("has no layouts key: layouts are the fixed layouts/ folder of the patterns", () => {
    expect(siteProblems({ pagesDir: "./pages", outDir: "./www", layouts: "skin/layouts" }))
      .toEqual([`unknown key "site.layouts"`]);
  });

  it("reports wrong value types by path", () => {
    expect(siteProblems({ pagesDir: 3, outDir: ["./www"] })).toEqual([
      `"site.pagesDir" must be a string`,
      `"site.outDir" must be a string`,
    ]);
  });

  it("takes an absolute http(s) URL for the workbench, and nothing else", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of ["https://workbench.example.com", "http://localhost:4000", "https://example.com/docs/workbench/",
      // A workbench on the storefront's own host: a root-relative path.
      "/workbench/", "/workbench", "/docs/workbench/", "/Docs/v2.1/work_bench~x/"]) {
      expect(siteProblems({ ...base, workbenchUrl: ok }), ok).toEqual([]);
    }
    const message = `"site.workbenchUrl" must be an absolute http(s) URL for a workbench on its own host, such as "https://workbench.example.com/", or a path for one on the site's host, such as "/workbench/"`;
    for (const bad of ["workbench.example.com", "ftp://example.com", "javascript:alert(1)", "", 42,
      "https://htwoo.io/workbench/?v=1", "https://htwoo.io/workbench/#top", "https://htwoo.io/workbench?",
      // Paths: "//host/" is another host to a browser; a relative path depends on the page; "/" is the storefront.
      "//evil.test/", "//evil.test/workbench/", "workbench/", "./workbench/", "/", "/workbench?x=1", "/workbench#top",
      "/work bench/", "/workbench//", "/../workbench/"]) {
      expect(siteProblems({ ...base, workbenchUrl: bad }), String(bad)).toEqual([message]);
    }
  });

  it("takes the site's address, with or without a path, and no query or fragment", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of ["https://example.com", "https://example.com/", "http://localhost:4300", "https://docs.example.com/",
      "https://example.com/docs/", "https://example.com/docs", "https://n8design.github.io/pattern-dump-demo/", "https://example.com/a/b/"]) {
      expect(siteProblems({ ...base, url: ok }), ok).toEqual([]);
    }
    const message = `"site.url" must be the site's absolute http(s) address, with no query or fragment, such as "https://example.com/", or "https://example.github.io/project/" for a site published under a path`;
    for (const bad of ["example.com", "/", "/docs/", "ftp://example.com", "", 42, "https://example.com/?v=1", "https://example.com/#top",
      "https://example.com?", "https://example.com/docs/?v=1", "https://example.com/docs#top", "https://example.com/a//b/"]) {
      expect(siteProblems({ ...base, url: bad }), String(bad)).toEqual([message]);
    }
  });

  it("takes a Handlebars file relative to the root for head", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of ["./head.hbs", "head.hbs", "site/head.hbs"]) expect(siteProblems({ ...base, head: ok }), ok).toEqual([]);
    const message = `"site.head" must be a Handlebars file relative to the project's root, such as "./head.hbs"`;
    for (const bad of ["./head.html", "/abs/head.hbs", "", 42]) expect(siteProblems({ ...base, head: bad }), String(bad)).toEqual([message]);
  });

  it("takes a language tag for lang", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of ["en", "de", "de-AT", "zh-Hant-TW", "es-419", "sl-rozaj", "de-CH-1901"]) {
      expect(siteProblems({ ...base, lang: ok }), ok).toEqual([]);
    }
    const message = `"site.lang" must be a language tag, such as "en", "de-AT" or "zh-Hant-TW"`;
    for (const bad of ["", "english", "e", "de_AT", "de-", "-de", "de AT", 7]) {
      expect(siteProblems({ ...base, lang: bad }), String(bad)).toEqual([message]);
    }
  });

  it("takes a title template with {title}, and {site} beside it, and no other placeholder", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of ["{title} | {site}", "{site}: {title}", "{title}"]) expect(siteProblems({ ...base, titleTemplate: ok }), ok).toEqual([]);
    const message = `"site.titleTemplate" must be a text with {title} in it (and {site} for the site's title, if wanted), such as "{title} | {site}"`;
    for (const bad of ["", "{site}", "Title | {site}", 7]) expect(siteProblems({ ...base, titleTemplate: bad }), String(bad)).toEqual([message]);
    expect(siteProblems({ ...base, titleTemplate: "{title} | {brand}" }))
      .toEqual([`"site.titleTemplate": {brand} is not a placeholder: a title template takes {title} and {site}`]);
  });

  it("takes feeds: true, false, or its settings; an Atom feed needs an author", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    const author = { name: "The team" };
    for (const ok of [false, { author }, { format: "rss" }, { format: "both", author, path: { atom: "feed.xml", rss: "index.xml" } },
      { format: "rss", path: "index.xml" }, { author: { name: "T", url: "https://example.com/about/" }, limit: 50, collections: ["articles"], site: false, content: "summary" }]) {
      expect(siteProblems({ ...base, feeds: ok }), JSON.stringify(ok)).toEqual([]);
    }
    const needsAuthor = `"site.feeds.author.name": an Atom feed needs an author: set site.feeds.author to { name: "<who writes the site>" }, or format: "rss"`;
    expect(siteProblems({ ...base, feeds: true })).toEqual([needsAuthor]);
    expect(siteProblems({ ...base, feeds: { format: "both" } })).toEqual([needsAuthor]);
    expect(siteProblems({ ...base, feeds: { author: { name: " " } } })).toEqual([needsAuthor]);
    expect(siteProblems({ ...base, feeds: { author, content: "full" } })).toEqual([`"site.feeds.content": "full" is not supported yet: use "summary", or leave it out`]);
    expect(siteProblems({ ...base, feeds: { author, limit: 0 } })).toEqual([`"site.feeds.limit" must be a whole number of 1 or more, such as 20`]);
    expect(siteProblems({ ...base, feeds: { author, format: "json" } })).toEqual([`"site.feeds.format" must be "atom" or "rss" or "both"`]);
    expect(siteProblems({ ...base, feeds: { authr: author } })).toEqual([`unknown key "site.feeds.authr": did you mean "site.feeds.author"?`]);
    expect(siteProblems({ ...base, feeds: "atom" })).toEqual([`"site.feeds" must be true, false, or an object of the feeds' settings, such as { author: { name: "The team" } }`]);
    expect(siteProblems({ ...base, feeds: { author: { name: "T", url: "/about/" } } })).toEqual([`"site.feeds.author.url" must be an absolute http(s) URL, such as "https://example.com/about/"`]);
    // The name before 1.0, uri, is refused with the one it has now (#236).
    expect(siteProblems({ ...base, feeds: { author: { name: "T", uri: "https://example.com/about/" } } })).toEqual([`unknown key "site.feeds.author.uri": did you mean "site.feeds.author.url"?`]);
  });

  it("takes a feed's path: a file name for one format, { atom, rss } for both, never another root file's", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    const feeds = (f: Record<string, unknown>) => siteProblems({ ...base, feeds: { author: { name: "T" }, ...f } });
    const shape = `"site.feeds.path" must be a file name ending in .xml, such as "index.xml", or { atom, rss } for a feed in both formats, such as { atom: "feed.xml", rss: "index.xml" }`;
    for (const bad of ["feed", "a/feed.xml", ".feed.xml", "", { atom: "feed.xml" }, { atom: "a.xml", rss: "b.xml", json: "c.xml" }, 3]) {
      expect(feeds({ path: bad }), JSON.stringify(bad)).toEqual([shape]);
    }
    expect(feeds({ format: "both", path: "index.xml" })).toEqual([
      `"site.feeds.path": the feed is written in both formats, so it needs a file name for each: { atom: "feed.xml", rss: "index.xml" }`]);
    expect(feeds({ path: { atom: "a.xml", rss: "b.xml" } })).toEqual([
      `"site.feeds.path": { atom, rss } is for a feed in both formats; with format "atom", give one file name, such as "a.xml"`]);
    expect(feeds({ format: "both", path: { atom: "a.xml", rss: "a.xml" } })).toEqual([`"site.feeds.path": the Atom and the RSS feed are both "a.xml": give each a name of its own`]);
    expect(feeds({ path: "sitemap.xml" })).toEqual([`"site.feeds.path": "sitemap.xml" is the site's sitemap: give the feed another name`]);
  });

  it("takes mounts: folders relative to the root, each at a route of its own", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    const mounts = (m: unknown) => siteProblems({ ...base, mounts: m });
    expect(mounts([{ from: "../docs/htwoo-core", to: "/htwoo-core/" }, { from: "./root", to: "/", sitemap: true },
      { from: "tools/a", to: "/a/b.c/" }])).toEqual([]);
    expect(mounts({ from: "./x", to: "/x/" })).toEqual([`"site.mounts" must be a list of { from, to }, such as [{ from: "../docs/tool", to: "/tool/" }]`]);
    expect(mounts(["./x"])).toEqual([`"site.mounts[0]" must be { from, to }, such as { from: "../docs/tool", to: "/tool/" }`]);
    expect(mounts([{ from: "./x" }])).toEqual([`missing required "site.mounts[0].to"`]);
    expect(mounts([{ form: "./x", to: "/x/" }])).toEqual([`missing required "site.mounts[0].from" (found "site.mounts[0].form": did you mean "site.mounts[0].from"?)`]);
    expect(mounts([{ from: "./x", to: "/x/", sitemap: "yes" }])).toEqual([`"site.mounts[0].sitemap" must be true or false`]);
    const fromRule = `"site.mounts[0].from" must be a folder relative to the project's root, such as "../docs/tool"`;
    for (const bad of ["/abs/tool", "C:/tool", "~/tool", " "]) expect(mounts([{ from: bad, to: "/x/" }]), bad).toEqual([fromRule]);
    const toRule = `"site.mounts[0].to" must be a route that starts and ends with "/", such as "/tool/", or "/" for the site's root`;
    for (const bad of ["tool/", "/tool", "", "//", "/a//b/", "/../", "/a/./", "/a b/", "https://x.test/"]) {
      expect(mounts([{ from: "./x", to: bad }]), bad).toEqual([toRule]);
    }
    expect(mounts([{ from: "./a", to: "/x/" }, { from: "./b", to: "/y/" }, { from: "./c", to: "/x/" }])).toEqual([
      `"site.mounts[2].to": "/x/" is site.mounts[0]'s route too: publish each folder at a route of its own`]);
  });

  it("takes pages: markdown files outside the pages folder, each at a route of its own, with a title", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    const pages = (p: unknown) => siteProblems({ ...base, pages: p });
    const ok = { from: "../core/CHANGELOG.md", route: "/changelog/core/", title: "Changelog" };
    expect(pages([ok, { from: "docs/notes.md", route: "/notes/", title: "Notes", layout: "doc", headingOffset: 5 }])).toEqual([]);
    expect(pages(ok)).toEqual([`"site.pages" must be a list of { from, route, title, layout?, headingOffset? }, such as [{ from: "../core/CHANGELOG.md", route: "/changelog/core/", title: "Changelog" }]`]);
    expect(pages([{ from: "../core/CHANGELOG.md", route: "/changelog/core/" }])).toEqual([`missing required "site.pages[0].title"`]);
    const fromRule = `"site.pages[0].from" must be a markdown file relative to the project's root, such as "../core/CHANGELOG.md"`;
    for (const bad of ["/abs/CHANGELOG.md", "C:/x.md", "~/x.md", "../core/CHANGELOG.txt", "../core/"]) expect(pages([{ ...ok, from: bad }]), bad).toEqual([fromRule]);
    const routeRule = `"site.pages[0].route" must be a route below the site's root that starts and ends with "/", each segment lowercase letters, digits and hyphens, such as "/changelog/core/"`;
    for (const bad of ["/", "changelog/", "/changelog", "/Changelog/", "/a b/", "/a//b/", "/../"]) expect(pages([{ ...ok, route: bad }]), bad).toEqual([routeRule]);
    expect(pages([{ ...ok, title: " " }])).toEqual([`"site.pages[0].title" must be the page's title, such as "Changelog"`]);
    const offsetRule = `"site.pages[0].headingOffset" must be a whole number from 1 to 5: how many levels the file's headings move down (1: # becomes <h2>)`;
    for (const bad of [0, 6, 1.5, "1"]) expect(pages([{ ...ok, headingOffset: bad }]), String(bad)).toEqual([offsetRule]);
    expect(pages([ok, { ...ok, from: "../b.md" }])).toEqual([`"site.pages[1].route": "/changelog/core/" is site.pages[0]'s route too: each page needs a route of its own`]);
  });

  it("takes kiosk: the component pages' path below the root, sections of folders or ids, a list of ids and slugs", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    const kiosk = (k: unknown) => siteProblems({ ...base, kiosk: k });
    expect(kiosk({ path: "/components/", sections: [{ title: "Forms", folders: ["atoms/inputs"] }], components: ["atoms/button"],
      slugs: { "atoms/button": "button" } })).toEqual([]);
    expect(kiosk(true)).toEqual([`"site.kiosk" must be { path }, such as { path: "/components/" }`]);
    expect(kiosk({})).toEqual([`missing required "site.kiosk.path"`]);
    const pathRule = `"site.kiosk.path" must be a route below the site's root that starts and ends with "/", such as "/components/"`;
    for (const bad of ["/", "components/", "/components", "/a//b/"]) expect(kiosk({ path: bad }), bad).toEqual([pathRule]);
    const sectionsRule = `"site.kiosk.sections" must be a list of { title, folders?, components? }, such as [{ title: "Forms", folders: ["atoms/inputs"] }]`;
    expect(kiosk({ path: "/c/", sections: { title: "x" } })).toEqual([sectionsRule]);
    // A section lists folders, component ids, or both.
    expect(kiosk({ path: "/c/", sections: [{ title: "Overlays", components: ["atoms/tooltip"] }, { title: "Forms", folders: ["atoms/inputs"], components: ["molecules/field"] }] })).toEqual([]);
    expect(kiosk({ path: "/c/", sections: [{ title: "x" }] })).toEqual([
      `"site.kiosk.sections[0]" must list folders, components or both, such as { title: "Forms", folders: ["atoms/inputs"], components: ["molecules/field"] }`]);
    expect(kiosk({ path: "/c/", sections: [{ folders: ["a"] }] })).toEqual([`missing required "site.kiosk.sections[0].title"`]);
    expect(kiosk({ path: "/c/", sections: [{ title: "x", components: "atoms/a" }] })).toEqual([`"site.kiosk.sections[0].components" must be a list of strings`]);
    expect(kiosk({ path: "/c/", components: "atoms/button" })).toEqual([`"site.kiosk.components" must be a list of strings`]);
    expect(kiosk({ path: "/c/", slugs: { "atoms/button": "Button" } })).toEqual([
      `"site.kiosk.slugs.atoms/button" must be one URL segment of lower-case letters, digits and dashes, such as "button"`]);
    expect(kiosk({ path: "/c/", layout: "x" })).toEqual([`unknown key "site.kiosk.layout"`]);
  });

  it("takes kiosk.product and kiosk.descriptionSuffix as texts, never empty", () => {
    const kiosk = (k: Record<string, unknown>) => siteProblems({ pagesDir: "./pages", outDir: "./www", kiosk: { path: "/c/", ...k } });
    expect(kiosk({ product: "hTWOo", descriptionSuffix: "pure HTML and CSS components." })).toEqual([]);
    expect(kiosk({ product: 3 })).toEqual([`"site.kiosk.product" must be a string`]);
    expect(kiosk({ descriptionSuffix: ["a"] })).toEqual([`"site.kiosk.descriptionSuffix" must be a string`]);
    expect(kiosk({ product: " ", descriptionSuffix: "" })).toEqual([
      `"site.kiosk.product" must be a text, not empty`, `"site.kiosk.descriptionSuffix" must be a text, not empty`]);
  });

  it("refuses a mount at the workbench's path on the site's own host, or under it", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    const tail = `publish the mount at another route, or give the workbench another address`;
    expect(siteProblems({ ...base, workbenchUrl: "/htwoo-core/", mounts: [{ from: "../docs/htwoo-core", to: "/htwoo-core/" }, { from: "./root", to: "/" }] }))
      .toEqual([`"site.mounts[0].to": "/htwoo-core/" is the workbench's path, site.workbenchUrl "/htwoo-core/": ${tail}`]);
    expect(siteProblems({ ...base, workbenchUrl: "/docs", mounts: [{ from: "./x", to: "/docs/old/" }] }))
      .toEqual([`"site.mounts[0].to": "/docs/old/" is inside the workbench's path, site.workbenchUrl "/docs": ${tail}`]);
    // An absolute address on the site's own origin is the same host.
    expect(siteProblems({ ...base, url: "https://example.com/", workbenchUrl: "https://example.com/wb/", mounts: [{ from: "./x", to: "/wb/" }] }))
      .toEqual([`"site.mounts[0].to": "/wb/" is the workbench's path, site.workbenchUrl "https://example.com/wb/": ${tail}`]);
    // A workbench on a host of its own, or at another path, leaves the mount alone.
    for (const workbenchUrl of ["https://wb.example.com/htwoo-core/", "/workbench/"]) {
      expect(siteProblems({ ...base, workbenchUrl, mounts: [{ from: "./x", to: "/htwoo-core/" }] }), workbenchUrl).toEqual([]);
    }
  });

  it("takes the options of a day for dates", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of [{ dateStyle: "long" }, { dateStyle: "medium" }, { day: "numeric", month: "short", year: "numeric" },
      { weekday: "long", day: "2-digit", month: "2-digit", era: "short" }, { dateStyle: "full", calendar: "gregory", numberingSystem: "latn" }, {}]) {
      expect(siteProblems({ ...base, dates: ok }), JSON.stringify(ok)).toEqual([]);
    }
    // A time, or a time zone, by name.
    for (const key of ["timeZone", "timeStyle", "hour", "minute", "second", "dayPeriod", "fractionalSecondDigits", "hour12", "hourCycle", "timeZoneName"]) {
      const problems = siteProblems({ ...base, dates: { dateStyle: "long", [key]: "x" } });
      expect(problems, key).toHaveLength(1);
      expect(problems[0], key).toMatch(new RegExp(`^"site\\.dates\\.${key}": a page's date is a day, so site\\.dates takes no time`));
    }
    expect(siteProblems({ ...base, dates: { timeZone: "Europe/Vienna" } })).toEqual([
      `"site.dates.timeZone": a page's date is a day, so site.dates takes no time zone (the day is written as it is, wherever the site is built): leave it out`,
    ]);
    expect(siteProblems({ ...base, dates: { mnth: "long" } })).toEqual([
      `unknown key "site.dates.mnth": site.dates takes dateStyle, weekday, era, year, month, day, calendar, numberingSystem: did you mean "site.dates.month"?`,
    ]);
    // A whole style with a part of one.
    expect(siteProblems({ ...base, dates: { dateStyle: "long", day: "numeric", year: "numeric" } })).toEqual([
      `"site.dates": dateStyle is a whole style, so it can't be set with year, day: use dateStyle alone, or the parts alone, such as { day: "numeric", month: "long", year: "numeric" }`,
    ]);
    // A value Intl doesn't take.
    const bad = siteProblems({ ...base, dates: { month: "longest" } });
    expect(bad).toHaveLength(1);
    expect(bad[0]).toMatch(/^"site\.dates": .*longest/);
    expect(siteProblems({ ...base, dates: "long" })).toEqual([`"site.dates" must be an object of Intl.DateTimeFormat options for a day, such as { dateStyle: "long" }`]);
  });

  it("takes a colour token's name for assets.symbols.currentColor", () => {
    const symbols = (currentColor: unknown) => configProblems({ ...valid, assets: { symbols: { currentColor } } });
    for (const ok of ["--color-text", "--color-on_dark-2"]) expect(symbols(ok), ok).toEqual([]);
    const message = `"assets.symbols.currentColor" must be a colour token's name, such as "--color-text"`;
    for (const bad of ["color-text", "--text", "var(--color-text)", "#000", "", 7]) expect(symbols(bad), String(bad)).toEqual([message]);
    expect(configProblems({ ...valid, assets: { symbols: { currentColour: "--color-text" } } })[0]).toMatch(/currentColour.*currentColor/);
  });

  it("takes true or false for index", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, index: false })).toEqual([]);
    expect(siteProblems({ ...base, index: true })).toEqual([]);
    expect(siteProblems({ ...base, index: "no" })).toEqual([`"site.index" must be true or false`]);
  });

  it("takes a path to a file in the assets for image", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, image: "/assets/images/share.png" })).toEqual([]);
    const message = `"site.image" must be a path to a file in the assets, such as "/assets/images/share.png"`;
    for (const bad of ["images/share.png", "/images/share.png", "https://example.com/share.png", "/assets/", "/assets/images/",
      "/assets/share.png?v=1", 3]) {
      expect(siteProblems({ ...base, image: bad }), String(bad)).toEqual([message]);
    }
  });

  it("takes categories: each key a URL segment, with a label, an optional description and old keys (aliases)", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, categories: {
      guides: { label: "Guides" },
      "design-systems": { label: "Design systems", description: "How they are built", aliases: ["ds", "systems"] },
    } })).toEqual([]);
    expect(siteProblems({ ...base, categories: {} })).toEqual([]);
    expect(siteProblems({ ...base, categories: ["guides"] })).toEqual([
      `"site.categories" must be an object of categories by key, such as { guides: { label: "Guides" } }`,
    ]);
    expect(siteProblems({ ...base, categories: {
      Guides: { label: "Guides" },
      news: {},
      css: { label: 3, description: false, aliases: "style" },
      tools: { label: "Tools", title: "Tools" },
    } })).toEqual([
      `"site.categories.Guides": a category's key is part of a URL, so it is lowercase letters, digits and hyphens only`,
      `missing required "site.categories.news.label"`,
      `"site.categories.css.label" must be a string`,
      `"site.categories.css.description" must be a string`,
      `"site.categories.css.aliases" must be a list of strings`,
      `unknown key "site.categories.tools.title"`,
    ]);
  });

  it("refuses an alias that is not a URL segment, is a category's own key, or is claimed by two categories", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, categories: {
      guides: { label: "Guides", aliases: ["How To", "news"] },
      news: { label: "News", aliases: ["updates"] },
      blog: { label: "Blog", aliases: ["updates"] },
    } })).toEqual([
      `"site.categories.guides.aliases": "How To" is not a key: an old key is lowercase letters, digits and hyphens, as a key is`,
      `"site.categories.guides.aliases": "news" is a category of its own, so it can't be an old key of "guides"`,
      `"site.categories.blog.aliases": "updates" is an old key of "news" already: one old key leads to one category`,
    ]);
  });

  it("takes tags as categories are: each key a URL segment, with a label, an optional description and old keys", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, tags: { css: { label: "CSS", aliases: ["styles"] }, "design-tokens": { label: "Design tokens" } } })).toEqual([]);
    expect(siteProblems({ ...base, tags: ["css"] })).toEqual([
      `"site.tags" must be an object of tags by key, such as { css: { label: "CSS" } }`,
    ]);
    expect(siteProblems({ ...base, tags: { CSS: { label: "CSS" }, js: {}, html: { label: "HTML", aliases: ["js"] } } })).toEqual([
      `"site.tags.CSS": a tag's key is part of a URL, so it is lowercase letters, digits and hyphens only`,
      `missing required "site.tags.js.label"`,
      `"site.tags.html.aliases": "js" is a tag of its own, so it can't be an old key of "html"`,
    ]);
  });

  it("takes search: true or false", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, search: true })).toEqual([]);
    expect(siteProblems({ ...base, search: false })).toEqual([]);
    expect(siteProblems({ ...base, search: "pagefind" })).toEqual([`"site.search" must be true or false`]);
  });

  it("takes llms: true or false", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, llms: false })).toEqual([]);
    expect(siteProblems({ ...base, llms: "no" })).toEqual([`"site.llms" must be true or false`]);
  });

  it("takes checks: classes warning, error or off, and lists of allowed classes and properties", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, checks: { classes: "error", allowClasses: ["chart-*"], allowProperties: ["--x"] } })).toEqual([]);
    expect(siteProblems({ ...base, checks: { classes: "strict", allowClasses: "chart-*", allowProperty: [] } })).toEqual([
      `unknown key "site.checks.allowProperty": did you mean "site.checks.allowProperties"?`,
      `"site.checks.classes" must be "warning" or "error" or "off"`,
      `"site.checks.allowClasses" must be a list of strings`,
    ]);
  });

  it("takes tagPages and categoryPages: true, false, or { path, title }", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of [true, false, {}, { path: "topics" }, { title: "Topics" }, { path: "t2", title: "All tags" }, { perPage: 20 }]) {
      expect(siteProblems({ ...base, tagPages: ok }), JSON.stringify(ok)).toEqual([]);
      expect(siteProblems({ ...base, categoryPages: ok }), JSON.stringify(ok)).toEqual([]);
    }
    expect(siteProblems({ ...base, tagPages: "yes" })).toEqual([
      `"site.tagPages" must be true, false, or { path, title }, such as { path: "topics" }`,
    ]);
    expect(siteProblems({ ...base, categoryPages: { path: "Topics/x", slug: 1 } })).toEqual([
      `"site.categoryPages.path": the pages' first URL segment, so lowercase letters, digits and hyphens only, such as "topics"`,
      `unknown key "site.categoryPages.slug"`,
    ]);
    for (const perPage of [0, 2.5, 1001, "20"]) {
      expect(siteProblems({ ...base, tagPages: { perPage } }), String(perPage)).toEqual([
        `"site.tagPages.perPage" must be a whole number from 1 to 1000, such as 20`,
      ]);
    }
    expect(siteProblems({ ...base, tagPages: { path: "topics" }, categoryPages: { path: "topics" } })).toEqual([
      `"site.tagPages.path" and "site.categoryPages.path" are both "topics": tag pages and category pages need a path each`,
    ]);
    expect(siteProblems({ ...base, categoryPages: { path: "tags" } })).toEqual([
      `"site.tagPages.path" and "site.categoryPages.path" are both "tags": tag pages and category pages need a path each`,
    ]);
  });

  it("accepts a workbench URL with a subpath", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    expect(siteProblems({ ...base, workbenchUrl: "https://htwoo.io/workbench/" })).toEqual([]);
    expect(siteProblems({ ...base, workbenchUrl: "https://htwoo.io/workbench" })).toEqual([]);
  });

  // site.pagesDir, patternsDir ("./src/patterns" in the fixture) and site.outDir must be
  // pairwise disjoint: for each pair, the same folder or either one inside the other is a problem.
  const same = (a: string, va: string, b: string, vb: string) =>
    `"${a}" ("${va}") and "${b}" ("${vb}") are the same folder: each needs a folder of its own`;
  const nested = (a: string, va: string, b: string, vb: string) =>
    `"${a}" ("${va}") is inside "${b}" ("${vb}"): each needs a folder of its own, outside the other`;
  const P = "site.pagesDir", T = "patternsDir", O = "site.outDir", PATTERNS = "./src/patterns";

  const cases: Array<[label: string, pagesDir: string, outDir: string, problem: string]> = [
    // pagesDir and patternsDir
    ["pages = patterns",        "./src/patterns",       "./www",              same(P, "./src/patterns", T, PATTERNS)],
    ["pages inside patterns",   "./src/patterns/pages", "./www",              nested(P, "./src/patterns/pages", T, PATTERNS)],
    ["patterns inside pages",   "./src",                "./www",              nested(T, PATTERNS, P, "./src")],
    // pagesDir and outDir
    ["pages = out",             "./pages",              "./pages",            same(P, "./pages", O, "./pages")],
    ["out inside pages",        "./pages",              "./pages/out",        nested(O, "./pages/out", P, "./pages")],
    ["pages inside out",        "./www/pages",          "./www",              nested(P, "./www/pages", O, "./www")],
    // patternsDir and outDir
    ["out = patterns",          "./pages",              "./src/patterns",     same(T, PATTERNS, O, "./src/patterns")],
    ["out inside patterns",     "./pages",              "./src/patterns/www", nested(O, "./src/patterns/www", T, PATTERNS)],
    ["patterns inside out",     "./pages",              "./src",              nested(T, PATTERNS, O, "./src")],
  ];
  for (const [label, pagesDir, outDir, problem] of cases) {
    it(`rejects ${label}, with the exact problem`, () => {
      expect(siteProblems({ pagesDir, outDir })).toEqual([problem]);
    });
  }

  it("compares folders as resolved paths, however they are spelled", () => {
    for (const pagesDir of ["./src/patterns", "src/patterns", "src/patterns/", "./src/./patterns"]) {
      expect(siteProblems({ pagesDir, outDir: "./www" }), pagesDir).toEqual([same(P, pagesDir, T, PATTERNS)]);
    }
  });

  it("reports every overlapping pair", () => {
    expect(siteProblems({ pagesDir: "./src/patterns", outDir: "src/patterns/" })).toEqual([
      same(P, "./src/patterns", T, PATTERNS),
      same(P, "./src/patterns", O, "src/patterns/"),
      same(T, PATTERNS, O, "src/patterns/"),
    ]);
  });

  it("accepts disjoint folders, including siblings whose names share a start", () => {
    const ok: Array<[pagesDir: string, outDir: string]> = [
      ["./pages", "./www"], ["./src/pages", "./src/www"], ["./src/patterns-site", "./src/patterns-www"],
      ["./pages-src", "./pages-out"], ["../site/pages", "../site/www"],
    ];
    for (const [pagesDir, outDir] of ok) expect(siteProblems({ pagesDir, outDir }), `${pagesDir} | ${outDir}`).toEqual([]);
  });

  it("takes the site's values as an object, of any keys: they are checked against the layouts, not here", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    for (const ok of [{}, { title: "A" }, { title: "A", nested: { x: [1, 2] }, flag: true }]) {
      expect(siteProblems({ ...base, globals: ok }), JSON.stringify(ok)).toEqual([]);
    }
    const message = `"site.globals" must be an object of the site's values, such as { title: "My site" }`;
    for (const bad of [[], ["title"], "My site", 3, null, true]) {
      expect(siteProblems({ ...base, globals: bad }), JSON.stringify(bad)).toEqual([message]);
    }
  });

  it("takes a bare host name for the storefront host, and nothing else", () => {
    const base = { pagesDir: "./pages", outDir: "./www" };
    // localhost is the workbench's: refused below (#243).
    for (const ok of ["live.localhost", "docs.localhost", "my-site.example.com"]) {
      expect(siteProblems({ ...base, host: ok }), ok).toEqual([]);
    }
    const message = `"site.host" must be a host name with no scheme, port or path, such as "live.localhost"`;
    for (const bad of ["http://live.localhost", "live.localhost:4000", "live.localhost/x", "-live.localhost", "", "live..localhost", 7]) {
      expect(siteProblems({ ...base, host: bad }), String(bad)).toEqual([message]);
    }
  });
});

describe("sameHostWorkbenchPath — a workbench published on the storefront's own host", () => {
  const path = (workbenchUrl: string | undefined, url?: string) => {
    const config = validateConfig({ ...valid, site: { pagesDir: "./pages", outDir: "./www",
      ...(workbenchUrl !== undefined ? { workbenchUrl } : {}), ...(url !== undefined ? { url } : {}) } }, "test");
    return sameHostWorkbenchPath(config.site);
  };

  it("is the path of a root-relative workbenchUrl, normalised to one trailing slash", () => {
    expect(path("/workbench/")).toBe("/workbench/");
    expect(path("/docs/workbench")).toBe("/docs/workbench/");
    expect(path("/workbench/", "https://example.com/")).toBe("/workbench/");
  });

  it("is the path of an absolute workbenchUrl on the origin of site.url", () => {
    expect(path("https://example.com/workbench", "https://example.com")).toBe("/workbench/");
    expect(path("https://example.com/", "https://example.com/")).toBe("/");
  });

  it("is the workbench's full path on a site published under a path", () => {
    expect(path("https://example.github.io/project/styleguide/", "https://example.github.io/project/")).toBe("/project/styleguide/");
    expect(path("/project/styleguide/", "https://example.github.io/project/")).toBe("/project/styleguide/");
    // Same origin, outside the site's path: still the same host.
    expect(path("https://example.github.io/other/", "https://example.github.io/project/")).toBe("/other/");
  });

  it("is undefined for a workbench on a host of its own, or with no workbenchUrl", () => {
    expect(path("https://workbench.example.com/", "https://example.com/")).toBeUndefined();
    expect(path("https://example.com:8443/workbench/", "https://example.com/")).toBeUndefined();
    expect(path("http://example.com/workbench/", "https://example.com/")).toBeUndefined();
    expect(path("https://example.com/workbench/")).toBeUndefined();
    expect(path(undefined, "https://example.com/")).toBeUndefined();
    expect(sameHostWorkbenchPath(undefined)).toBeUndefined();
  });
});

describe("validateConfig: site.workbenchUrl is stored with exactly one trailing slash", () => {
  const load = (workbenchUrl: string) =>
    validateConfig({ ...valid, site: { pagesDir: "./pages", outDir: "./www", workbenchUrl } }, "test").site?.workbenchUrl;

  it("adds the slash to a subpath without one, and keeps the one that is there", () => {
    expect(load("https://htwoo.io/workbench")).toBe("https://htwoo.io/workbench/");
    expect(load("https://htwoo.io/workbench/")).toBe("https://htwoo.io/workbench/");
  });

  it("collapses several trailing slashes to one", () => {
    expect(load("https://htwoo.io/workbench//")).toBe("https://htwoo.io/workbench/");
    expect(load("https://htwoo.io/workbench///")).toBe("https://htwoo.io/workbench/");
  });

  it("gives an origin-only URL its root slash", () => {
    expect(load("https://workbench.example.com")).toBe("https://workbench.example.com/");
    expect(load("https://workbench.example.com/")).toBe("https://workbench.example.com/");
  });

  it("returns a copy when it normalizes, and never changes the config it was given", () => {
    const raw = { ...valid, site: { pagesDir: "./pages", outDir: "./www", workbenchUrl: "https://htwoo.io/workbench" } };
    const before = JSON.stringify(raw);
    const config = validateConfig(raw, "test");
    expect(config).not.toBe(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });

  it("leaves the rest of the config, and a storefront without workbenchUrl, as it was", () => {
    const config = validateConfig({ ...valid, site: { pagesDir: "./pages", outDir: "./www" } }, "test");
    expect(config.site).toEqual({ pagesDir: "./pages", outDir: "./www" });
    const { site: _sf, ...rest } = validateConfig(valid, "test");
    const { site: _vsf, ...validRest } = valid;
    expect(rest).toEqual(validRest);
  });
});

describe("validateConfig: site.url is stored as its origin and path with one trailing slash", () => {
  const load = (url: string) =>
    validateConfig({ ...valid, site: { pagesDir: "./pages", outDir: "./www", url } }, "test").site?.url;

  it("adds the root slash, and keeps it when it is there", () => {
    expect(load("https://example.com")).toBe("https://example.com/");
    expect(load("https://example.com/")).toBe("https://example.com/");
    expect(load("http://localhost:4300")).toBe("http://localhost:4300/");
  });

  it("keeps a path, with exactly one trailing slash", () => {
    expect(load("https://example.github.io/project")).toBe("https://example.github.io/project/");
    expect(load("https://example.github.io/project/")).toBe("https://example.github.io/project/");
    expect(load("https://example.github.io/project//")).toBe("https://example.github.io/project/");
    expect(load("https://example.com/a/b")).toBe("https://example.com/a/b/");
  });

  it("returns a copy when it normalizes, and never changes the config it was given", () => {
    const raw = { ...valid, site: { pagesDir: "./pages", outDir: "./www", url: "https://example.com" } };
    const before = JSON.stringify(raw);
    expect(validateConfig(raw, "test")).not.toBe(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });
});

describe("validateConfig", () => {
  it("throws one error listing every problem, prefixed with the file", () => {
    expect(() => validateConfig({ sourceDir: 1 }, "pattern-dump.config.json")).toThrow(
      `pattern-dump.config.json: invalid config\n` +
      `  - missing required "outDir"\n` +
      `  - "sourceDir" must be a string`);
  });

  it("returns a valid config unchanged", () => {
    expect(validateConfig(valid, "x")).toBe(valid);
  });
});

describe("storefront: the website's name before 0.8.0, a problem since 1.0", () => {
  const { site, ...rest } = valid;
  const { globals, ...keys } = site;
  const old = { ...rest, storefront: { ...keys, site: globals } };

  it("names the key, then each key under it by its new name", () => {
    expect(configProblems(old)).toEqual([
      "storefront is now site: rename the key",
      "storefront.pagesDir is now site.pagesDir", "storefront.outDir is now site.outDir", "storefront.host is now site.host",
      "storefront.workbenchUrl is now site.workbenchUrl", "storefront.images is now site.images", "storefront.site is now site.globals",
    ]);
    expect(() => validateConfig(old, "pattern-dump.config.ts")).toThrow(
      "pattern-dump.config.ts: invalid config\n  - storefront is now site: rename the key\n  - storefront.pagesDir is now site.pagesDir");
  });

  it("is a problem with site beside it, and when it is not an object", () => {
    expect(configProblems({ ...valid, storefront: {} })).toEqual(["storefront is now site: rename the key"]);
    expect(configProblems({ ...rest, storefront: true })).toEqual(["storefront is now site: rename the key"]);
  });

  it("names a key site doesn't take as one, instead of a rename that would not load", () => {
    expect(configProblems({ ...rest, storefront: { pagesDir: "./pages", title: "T", globals: {} } })).toEqual([
      "storefront is now site: rename the key", "storefront.pagesDir is now site.pagesDir",
      "storefront.title is no key of site: a value every page shares goes under site.globals",
      "storefront.globals is now site.globals",
    ]);
  });

  it("names a problem under site by its path; site.site is not a key", () => {
    expect(configProblems({ ...rest, site: { pagesDir: "./pages", outDir: 3 } })).toEqual([`"site.outDir" must be a string`]);
    expect(configProblems({ ...rest, site: { pagesDir: "./pages", outDir: "./www", site: {} } })).toEqual([`unknown key "site.site"`]);
    expect(configProblems({ ...rest, site: { pagesDir: "./pages", outDir: "./www", globals: 1 } }))
      .toEqual([`"site.globals" must be an object of the site's values, such as { title: "My site" }`]);
  });

  it("loads the website under site, with its globals, as the file writes it", () => {
    expect(validateConfig(valid, "x").site?.globals).toEqual({ title: "Docs", footer: "Made here", social: { links: ["a"] } });
  });
});

describe("storefrontBasePath — the path the site is published under", () => {
  const base = (url?: string) => storefrontBasePath(validateConfig({ ...valid, site: { pagesDir: "./pages", outDir: "./www",
    ...(url !== undefined ? { url } : {}) } }, "test").site);

  it("is the path of site.url, with one trailing slash", () => {
    expect(base("https://example.github.io/project")).toBe("/project/");
    expect(base("https://example.com/a/b/")).toBe("/a/b/");
  });

  it("is / at the root of a host, for a site with no address, and with no storefront", () => {
    expect(base("https://example.com")).toBe("/");
    expect(base()).toBe("/");
    expect(storefrontBasePath(undefined)).toBe("/");
  });
});

describe("site.socialImages", () => {
  const withSocial = (socialImages: unknown) => ({ ...valid, site: { ...valid.site, socialImages } });

  it("takes a component's id; whether it exists is checked with the site's pages", () => {
    expect(configProblems(withSocial({ component: "components/social-image" }))).toEqual([]);
    expect(configProblems(withSocial({ component: "social-image" }))).toEqual([]);
    expect(validateConfig(withSocial({ component: "components/social-image" }), "test").site?.socialImages)
      .toEqual({ component: "components/social-image" });
  });

  it("names what is wrong with it", () => {
    expect(configProblems(withSocial("components/social-image"))).toEqual([`"site.socialImages" must be an object`]);
    expect(configProblems(withSocial({}))).toEqual([`missing required "site.socialImages.component"`]);
    expect(configProblems(withSocial({ componnet: "x" }))).toEqual([
      `missing required "site.socialImages.component" (found "site.socialImages.componnet": did you mean "site.socialImages.component"?)`]);
    for (const component of [3, "", "/components/social-image", "components/social-image/", "components//x", "components/../x", "components/social-image~guide"]) {
      expect(configProblems(withSocial({ component })), String(component))
        .toEqual([`"site.socialImages.component" must be a component's id, such as "components/social-image"`]);
    }
  });
});

describe("site.organization and site.authors", () => {
  const site = (over: Record<string, unknown>) => siteProblems({ ...valid.site, ...over });

  it("takes an organisation with a name, and its address, logo and profiles", () => {
    expect(site({ organization: { name: "Sympraxis" } })).toEqual([]);
    expect(site({ organization: { name: "Sympraxis", url: "https://www.sympraxisconsulting.com/", logo: "/assets/images/logo.png",
      profiles: ["https://www.linkedin.com/company/sympraxis", "https://github.com/sympraxisconsulting"] } })).toEqual([]);
  });

  it("refuses an organisation without a name, a URL that isn't absolute http(s), a logo outside the assets, an unknown key", () => {
    expect(site({ organization: { url: "https://x.test/" } })).toEqual([`missing required "site.organization.name"`]);
    expect(site({ organization: { name: "X", url: "/about/" } })).toEqual([`"site.organization.url" must be an absolute http(s) URL, such as "https://example.com/"`]);
    expect(site({ organization: { name: "X", logo: "logo.png" } })).toEqual([`"site.organization.logo" must be a path to a file in the assets, such as "/assets/images/share.png"`]);
    expect(site({ organization: { name: "X", profiles: ["https://ok.test/", "mailto:a@b.test"] } }))
      .toEqual([`"site.organization.profiles" must be a list of absolute http(s) URLs, such as ["https://www.linkedin.com/company/example"]`]);
    expect(site({ organization: { name: "X", sameAs: [] } })).toEqual([`unknown key "site.organization.sameAs"`]);
  });

  it("takes authors by key, each with a name and an optional page", () => {
    expect(site({ authors: { julie: { name: "Julie Turner", url: "https://julieturner.net/" }, derek: { name: "Derek Cash-Peterson" } } })).toEqual([]);
  });

  it("refuses a key that isn't a URL segment, an author without a name, a URL that isn't http(s), a list", () => {
    expect(site({ authors: { Julie: { name: "Julie" } } })).toEqual([`"site.authors.Julie": an author's key is lowercase letters, digits and hyphens only`]);
    expect(site({ authors: { julie: { url: "https://x.test/" } } })).toEqual([`missing required "site.authors.julie.name"`]);
    expect(site({ authors: { julie: { name: "Julie", url: "julie" } } })).toEqual([`"site.authors.julie.url" must be an absolute http(s) URL, such as "https://example.com/"`]);
    expect(site({ authors: { julie: "Julie" } })).toEqual([`"site.authors.julie" must be an object, such as { name: "Julie Turner" }`]);
    expect(site({ authors: ["julie"] })).toEqual([`"site.authors" must be an object of authors by key, such as { julie: { name: "Julie Turner" } }`]);
  });
});
