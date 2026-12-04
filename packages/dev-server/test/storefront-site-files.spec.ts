// The storefront's files for crawlers (site-files.ts): sitemap.xml and robots.txt, as text.
import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readPages } from "../src/storefront/pages.js";
import { llmsTxt, sitemapEntries, sitemapXml, storefrontRobotsTxt, workbenchRobotsTxt } from "../src/storefront/site-files.js";
import { save } from "../../../test-support/save.js";

describe("sitemapXml", () => {
  it("lists each page once, in the order given, with lastmod only where it is known", () => {
    expect(sitemapXml([
      { url: "https://example.test/", lastmod: "2026-02-10T10:00:00+01:00" },
      { url: "https://example.test/about/", lastmod: null },
    ])).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://example.test/</loc><lastmod>2026-02-10T10:00:00+01:00</lastmod></url>
<url><loc>https://example.test/about/</loc></url>
</urlset>
`);
  });

  it("escapes what XML needs escaped in a URL", () => {
    expect(sitemapXml([{ url: "https://example.test/a&b/'q'/", lastmod: null }]))
      .toContain("<loc>https://example.test/a&amp;b/&apos;q&apos;/</loc>");
  });

  it("is a valid empty sitemap for a site with no page to list", () => {
    expect(sitemapXml([])).toBe(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n`);
  });
});

describe("workbenchRobotsTxt", () => {
  it("keeps crawlers out of the previews only, under the base path", () => {
    expect(workbenchRobotsTxt("/")).toBe("User-agent: *\nDisallow: /preview/\n");
    expect(workbenchRobotsTxt("/pd/")).toBe("User-agent: *\nDisallow: /pd/preview/\n");
  });
});

describe("storefrontRobotsTxt", () => {
  it("keeps crawlers out of the previews and names the sitemap", () => {
    expect(storefrontRobotsTxt({ siteUrl: "https://example.test/", index: true }))
      .toBe("User-agent: *\nDisallow: /preview/\n\nSitemap: https://example.test/sitemap.xml\n");
  });

  it("names no sitemap without the site's address", () => {
    expect(storefrontRobotsTxt({ siteUrl: undefined, index: true })).toBe("User-agent: *\nDisallow: /preview/\n");
  });

  it("keeps a site with index: false out entirely, with no sitemap", () => {
    expect(storefrontRobotsTxt({ siteUrl: "https://example.test/", index: false })).toBe("User-agent: *\nDisallow: /\n");
  });

  it("keeps a workbench on the same host out of its previews too, before the sitemap", () => {
    expect(storefrontRobotsTxt({ siteUrl: "https://example.test/", index: true, workbenchPath: "/workbench/" }))
      .toBe("User-agent: *\nDisallow: /preview/\nDisallow: /workbench/preview/\n\nSitemap: https://example.test/sitemap.xml\n");
    expect(storefrontRobotsTxt({ siteUrl: undefined, index: true, workbenchPath: "/docs/workbench/" }))
      .toBe("User-agent: *\nDisallow: /preview/\nDisallow: /docs/workbench/preview/\n");
  });

  it("has no workbench line for a workbench on its own host, and none to add when the site is kept out", () => {
    expect(storefrontRobotsTxt({ siteUrl: undefined, index: true, workbenchPath: undefined })).toBe("User-agent: *\nDisallow: /preview/\n");
    expect(storefrontRobotsTxt({ siteUrl: undefined, index: false, workbenchPath: "/workbench/" })).toBe("User-agent: *\nDisallow: /\n");
  });
});

describe("llmsTxt: the feeds", () => {
  const FEEDS = [
    { address: "/articles/feed.xml", title: "Articles", format: "atom" as const, collection: "/articles/" },
    { address: "/articles/rss.xml", title: "Articles", format: "rss" as const, collection: "/articles/" },
    { address: "/feed.xml", title: "Bench [site]", format: "atom" as const, collection: null },
  ];
  async function model() {
    const root = await mkdtemp(join(tmpdir(), "pd-llms-feeds-"));
    try {
      for (const [rel, text] of Object.entries({
        "index.md": "---\ntitle: Home\n---\n\nThe home.\n",
        "articles/index.md": "---\ntitle: Articles\nsort: date\n---\n\nAll of them.\n",
        "articles/one.md": "---\ntitle: One\ndate: 2026-11-01\n---\n\nThe first.\n",
      })) { await mkdir(dirname(join(root, rel)), { recursive: true }); await save(join(root, rel), text); }
      return await readPages(root, { drafts: "leave-out", scheduled: "leave-out", today: "2026-11-25" });
    } finally { await rm(root, { recursive: true, force: true }); }
  }

  it("lists them after the collections, the site's first, each by its title and format", async () => {
    const { text } = llmsTxt(await model(), { title: "Bench", siteUrl: "https://example.test/", feeds: FEEDS });
    expect(text.slice(text.indexOf("## Articles"))).toBe([
      "## Articles", "", "- [Articles](https://example.test/articles/): All of them.", "- [One](https://example.test/articles/one/): The first.", "",
      "## Feeds", "",
      "- [Bench \\[site\\]](https://example.test/feed.xml): Atom",
      "- [Articles](https://example.test/articles/feed.xml): Atom",
      "- [Articles](https://example.test/articles/rss.xml): RSS",
      "",
    ].join("\n"));
  });

  it("has no Feeds section without feeds", async () => {
    expect(llmsTxt(await model(), { title: "Bench", siteUrl: "https://example.test/" }).text).not.toContain("## Feeds");
    expect(llmsTxt(await model(), { title: "Bench", siteUrl: "https://example.test/", feeds: [] }).text).not.toContain("## Feeds");
  });
});

describe("sitemap: false: out of the sitemap and llms.txt", () => {
  async function model() {
    const root = await mkdtemp(join(tmpdir(), "pd-sitemap-false-"));
    try {
      for (const [rel, text] of Object.entries({
        "index.md": "---\ntitle: Home\n---\n\nThe home.\n",
        "search.md": "---\ntitle: Search\nsitemap: false\n---\n\nFind.\n",
        "hidden.md": "---\ntitle: Hidden\nindex: false\n---\n\nKept out.\n",
        "about.md": "---\ntitle: About\n---\n\nUs.\n",
        "legal/index.md": "---\ntitle: Legal\nchildDefaults:\n  sitemap: false\n---\n\nThe fine print.\n",
        "legal/terms.md": "---\ntitle: Terms\n---\n\nTerms.\n",
        "thanks/index.md": "---\ntitle: Thanks\nsitemap: false\n---\n\nReceived.\n",
        "thanks/more.md": "---\ntitle: More\n---\n\nMore.\n",
      })) { await mkdir(dirname(join(root, rel)), { recursive: true }); await save(join(root, rel), text); }
      return await readPages(root, { drafts: "leave-out", scheduled: "leave-out", today: "2026-11-25" });
    } finally { await rm(root, { recursive: true, force: true }); }
  }

  it("leaves the page, and a folder's pages by childDefaults, out of the sitemap", async () => {
    const urls = sitemapEntries(await model(), "https://example.test/").map(e => e.url);
    // The folder's own index.md with sitemap: false is out; its pages, without it, are in.
    expect(urls).toEqual(["https://example.test/", "https://example.test/about/", "https://example.test/legal/", "https://example.test/thanks/more/"]);
  });

  it("leaves them out of llms.txt too", async () => {
    const { text } = llmsTxt(await model(), { title: "Site", siteUrl: "https://example.test/" });
    expect(text).toContain("[About](https://example.test/about/)");
    // The folder stays, its index.md listed; only its page with sitemap: false (by childDefaults) is gone.
    expect(text).toContain("[Legal](https://example.test/legal/)");
    expect(text).not.toMatch(/\/search\/|\/hidden\/|\/legal\/terms\//);
  });

  it("keeps the section of a folder whose index.md is left out: its title as plain text, its other pages (#217)", async () => {
    const { text } = llmsTxt(await model(), { title: "Site", siteUrl: "https://example.test/" });
    expect(text).toContain("## Thanks\n\n- [More](https://example.test/thanks/more/)");
    expect(text).not.toContain("(https://example.test/thanks/)");
  });
});
