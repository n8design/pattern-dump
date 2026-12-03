// A page's old routes (redirects.ts): checked across the site (an old route that is a page, one two pages
// claim, one the server answers itself), and each answered with a page that forwards to the page at once.
import { describe, expect, it } from "vitest";
import { readFrontmatterStrict } from "../src/frontmatter.js";
import type { PageFile } from "../src/storefront/pages.js";
import { redirectProblems, redirectStub } from "../src/storefront/redirects.js";

const file = (path: string, route: string, frontmatter: string): PageFile =>
  ({ route, path, file: `/x/${path}`, frontmatter: readFrontmatterStrict(`---\n${frontmatter}---\n\nBody.\n`) });
const site = (...files: PageFile[]) => new Map(files.map(f => [f.route, f]));

describe("redirectProblems", () => {
  it("finds nothing wrong with old routes that are free", () => {
    expect(redirectProblems(site(
      file("index.md", "/", "title: Home\n"),
      file("guides/setup.md", "/guides/setup/", "title: Setup\nredirectFrom: [/setup/, /start/]\n"),
      file("about.md", "/about/", "title: About\nredirectFrom: /who/\n"),
    ))).toEqual([]);
  });

  it("refuses an old route that is a page", () => {
    expect(redirectProblems(site(
      file("index.md", "/", "title: Home\n"),
      file("about.md", "/about/", "title: About\n"),
      file("guides/setup.md", "/guides/setup/", "title: Setup\nredirectFrom: [/about/]\n"),
    ))).toEqual([`guides/setup.md:3: redirectFrom "/about/" is the page about.md: a route can't both be a page and forward to one`]);
  });

  it("refuses an old route two pages claim", () => {
    expect(redirectProblems(site(
      file("a.md", "/a/", "title: A\nredirectFrom: /old/\n"),
      file("b.md", "/b/", "title: B\nredirectFrom: [/older/, /old/]\n"),
    ))).toEqual([`b.md:3: redirectFrom "/old/" is also claimed by a.md: one old route forwards to one page`]);
  });

  it("refuses an old route the server answers itself", () => {
    for (const old of ["/preview/x/", "/_pd/x/", "/assets/x/", "/api/x/", "/source/x/"]) {
      expect(redirectProblems(site(file("a.md", "/a/", `title: A\nredirectFrom: ${old}\n`))), old)
        .toEqual([`a.md:3: redirectFrom "${old}" is under ${old.slice(0, old.indexOf("/", 1) + 1)}, which Pattern Dump serves itself`]);
    }
  });

  it("checks an old route that is a file like one that is a folder: two claims, a reserved prefix, the workbench", () => {
    expect(redirectProblems(site(
      file("a.md", "/a/", "title: A\nredirectFrom: /how-to/x.html\n"),
      file("b.md", "/b/", "title: B\nredirectFrom: [/how-to/x.html]\n"),
    ))).toEqual([`b.md:3: redirectFrom "/how-to/x.html" is also claimed by a.md: one old route forwards to one page`]);
    expect(redirectProblems(site(file("a.md", "/a/", "title: A\nredirectFrom: /preview/x.html\n"))))
      .toEqual([`a.md:3: redirectFrom "/preview/x.html" is under /preview/, which Pattern Dump serves itself`]);
    expect(redirectProblems(site(file("a.md", "/a/", "title: A\nredirectFrom: /workbench/x.html\n")), "/workbench/"))
      .toEqual([`a.md:3: redirectFrom "/workbench/x.html" is under /workbench/, where the workbench is published on this host (site.workbenchUrl), so the workbench would overwrite it there`]);
  });

  it("refuses a file that is the site's 404 page or a route's own index.html", () => {
    expect(redirectProblems(site(file("a.md", "/a/", "title: A\nredirectFrom: [/404.html, /old/index.html, /index.html]\n")))).toEqual([
      `a.md:3: redirectFrom "/404.html" is the site's 404 page, which Pattern Dump writes`,
      `a.md:3: redirectFrom "/old/index.html" is the file of the route /old/: list "/old/" instead`,
      `a.md:3: redirectFrom "/index.html" is the file of the route /: list "/" instead`,
    ]);
  });

  it("takes a file next to a page's folder: /about.html and /about/ are two files", () => {
    expect(redirectProblems(site(
      file("about.md", "/about/", "title: About\n"),
      file("a.md", "/a/", "title: A\nredirectFrom: [/about.html, /how-to/x.html]\n"),
    ))).toEqual([]);
  });

  it("takes old addresses from other generators: any case, underscores, dots, escapes", () => {
    expect(redirectProblems(site(
      file("index.md", "/", "title: Home\n"),
      file("post.md", "/post/", "title: Post\nredirectFrom: [/2019/My_Post/, /Downloads/Guide.html, /my%20notes/, /v1.2/old.html]\n"),
    ))).toEqual([]);
  });

  it("compares an old route by the file it is written to: decoded, in any case, without trailing dots", () => {
    const one = (old: string, ...more: PageFile[]) => redirectProblems(site(
      file("index.md", "/", "title: Home\n"), file("guide.md", "/guide/", "title: Guide\n"),
      file("a.md", "/a/", `title: A\nredirectFrom: "${old}"\n`), ...more));
    for (const old of ["/Guide/", "/gu%69de/", "/GUIDE/", "/guide./"]) {
      expect(one(old), old).toEqual([`a.md:3: redirectFrom "${old}" is the page guide.md: a route can't both be a page and forward to one`]);
    }
    expect(one("/%69ndex.html")).toEqual([`a.md:3: redirectFrom "/%69ndex.html" is the file of the route /: list "/" instead`]);
    expect(one("/Guide/Index.html")).toEqual([`a.md:3: redirectFrom "/Guide/Index.html" is the file of the route /Guide/: list "/Guide/" instead`]);
    for (const old of ["/40%34.html", "/%34%30%34.html"]) {
      expect(one(old), old).toEqual([`a.md:3: redirectFrom "${old}" is the site's 404 page, which Pattern Dump writes`]);
    }
    for (const [old, prefix] of [["/%5Fpd/x.html", "/_pd/"], ["/_PD/x/", "/_pd/"], ["/Assets/x/", "/assets/"], ["/_Pagefind/x.html", "/_pagefind/"]]) {
      expect(one(old!), old).toEqual([`a.md:3: redirectFrom "${old}" is under ${prefix}, which Pattern Dump serves itself`]);
    }
    expect(one("/Old/", file("b.md", "/b/", "title: B\nredirectFrom: /old/\n")))
      .toEqual([`b.md:3: redirectFrom "/old/" is also claimed by a.md (as "/Old/"): one old route forwards to one page`]);
  });

  it("takes an old route without an extension or a slash as the folder it is written to", () => {
    expect(redirectProblems(site(
      file("old-page.md", "/old-page/", "title: Old\n"),
      file("a.md", "/a/", "title: A\nredirectFrom: [/old-page, /older]\n"),
      file("b.md", "/b/", "title: B\nredirectFrom: /older/\n"),
    ))).toEqual([
      `a.md:3: redirectFrom "/old-page" is the page old-page.md: a route can't both be a page and forward to one`,
      `b.md:3: redirectFrom "/older/" is also claimed by a.md (as "/older"): one old route forwards to one page`,
    ]);
  });

  it("leaves a badly shaped old route to the page's own check, even one that would collide", () => {
    expect(redirectProblems(site(
      file("b.md", "/b/", "title: B\n"),
      file("a.md", "/a/", "title: A\nredirectFrom: [old, /_pd/x.pdf, /a/../b/, /404.HTML, //b/]\n"),
    ))).toEqual([]);
  });

  it("refuses an old route at or under the path of a workbench published on the same host", () => {
    const at = (old: string) => redirectProblems(site(file("a.md", "/a/", `title: A\nredirectFrom: ${old}\n`)), "/workbench/");
    expect(at("/workbench/")).toEqual([`a.md:3: redirectFrom "/workbench/" is at /workbench/, where the workbench is published on this host (site.workbenchUrl), so the workbench would overwrite it there`]);
    expect(at("/workbench/components/note/")).toEqual([`a.md:3: redirectFrom "/workbench/components/note/" is under /workbench/, where the workbench is published on this host (site.workbenchUrl), so the workbench would overwrite it there`]);
  });

  it("takes the workbench's path as whole segments, and checks nothing without one", () => {
    expect(redirectProblems(site(file("a.md", "/a/", "title: A\nredirectFrom: [/workbench-notes/, /work/]\n")), "/workbench/")).toEqual([]);
    expect(redirectProblems(site(file("a.md", "/a/", "title: A\nredirectFrom: /workbench/\n")))).toEqual([]);
  });
});

describe("redirectStub", () => {
  it("forwards at once, names its target as canonical, is never indexed, and links to it", () => {
    expect(redirectStub({ route: "/guides/setup/", title: "Setup", siteUrl: "https://example.test/", lang: "en" })).toBe(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Moved to Setup</title>
<link rel="canonical" href="https://example.test/guides/setup/">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=/guides/setup/">
</head>
<body>
<p>This page has moved to <a href="/guides/setup/">Setup</a>.</p>
</body>
</html>
`);
  });

  it("names no canonical without the site's address, and escapes the title", () => {
    const html = redirectStub({ route: "/a/", title: `A <b> & "c"`, siteUrl: undefined, lang: "de" });
    expect(html).not.toContain("canonical");
    expect(html).toContain(`<title>Moved to A &lt;b&gt; &amp; "c"</title>`);
    expect(html).toContain(`<html lang="de">`);
  });
});
