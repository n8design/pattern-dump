// What the storefront crawler collects from a page (crawl.ts): every file it references, srcset candidates included.
import { describe, expect, it } from "vitest";
import { PD_ROUTES } from "@pattern-dump/contracts";
import { crawlStorefront } from "../src/storefront/crawl.js";

const page = `<!DOCTYPE html><html><head><link rel="stylesheet" href="/_pd/base.css?v=0123456789"></head><body>
<img src="/_pd/images/images/harbour.0123456789.960.webp"
     srcset="/_pd/images/images/harbour.abcdefabcd.480.webp 480w, /_pd/images/images/harbour.0123456789.960.webp 960w"
     sizes="100vw" alt="">
<img srcset="https://cdn.example/x.webp 1x, /assets/images/logo@2x.png 2x" src="/assets/images/logo.png" alt="">
</body></html>`;

describe("the storefront crawler", () => {
  it("follows each srcset candidate to a file the site serves, besides href and src", async () => {
    const get = async (url: string): Promise<Response> => {
      if (url === PD_ROUTES.pages) return Response.json({ pages: [{ route: "/", title: "Home" }], nav: [] });
      if (url === "/") return new Response(page, { headers: { "content-type": "text/html" } });
      return new Response("x", { headers: { "content-type": "application/octet-stream" } });
    };
    const { urls, problems } = await crawlStorefront(get);
    expect(problems).toEqual([]);
    expect(urls.slice().sort()).toEqual([
      "/", "/_pd/base.css?v=0123456789",
      "/_pd/images/images/harbour.0123456789.960.webp", "/_pd/images/images/harbour.abcdefabcd.480.webp",
      "/assets/images/logo.png", "/assets/images/logo@2x.png",
    ]);
  });
});

// A template that doesn't compile is the same error on every page that renders it (renderProblem, #327): listed once,
// at the template, with the page, or the pages counted.
describe("the storefront crawler, a template's error on several pages", () => {
  const failing = (items: string[]): Response =>
    new Response(`<ul>${items.map(i => `<li>${i}</li>`).join("")}</ul>`, { status: 500, headers: { "content-type": "text/html" } });
  /** A site whose pages each answer with their problems. */
  const site = (pages: Record<string, string[]>) => async (url: string): Promise<Response> => {
    if (url === PD_ROUTES.pages) return Response.json({ pages: Object.keys(pages).map(route => ({ route, title: route })), nav: [] });
    if (url === PD_ROUTES.notFound) return new Response("", { status: 404, headers: { "content-type": "text/html" } });
    return pages[url] ? failing(pages[url]!) : new Response("x");
  };
  const ERROR = "layouts/page/page.hbs:1:6: partials-document doesn't match partials-base";

  it("one page: the error once, the page named", async () => {
    const { problems } = await crawlStorefront(site({ "/": [`${ERROR} (rendering index.md)`] }));
    expect(problems).toEqual([`${ERROR} (rendering index.md)`]);
  });

  it("several pages: the error once, the pages counted, the first three named; a name with its own parentheses kept", async () => {
    const pages: Record<string, string[]> = { "/": [`${ERROR} (rendering 404.md (built in))`] };
    for (const n of ["a", "b", "c", "d", "e"]) pages[`/${n}/`] = [`${ERROR} (rendering ${n}.md)`];
    const { problems } = await crawlStorefront(site(pages));
    expect(problems).toEqual([`${ERROR} (rendering 6 pages: 404.md (built in), a.md, b.md and 3 more)`]);
  });

  it("the same page named twice (a view rendered more than once) is counted once", async () => {
    const view = "views/cards/cards.hbs:2:3: each doesn't match if";
    const { problems } = await crawlStorefront(site({
      "/": [`${view} (rendering index.md)`], "/tags/": [`${view} (rendering index.md)`], "/x/": [`${view} (rendering x.md)`],
    }));
    expect(problems).toEqual([`${view} (rendering 2 pages: index.md, x.md)`]);
  });

  it("leaves every other problem with its page's address", async () => {
    const { problems } = await crawlStorefront(site({ "/x/": ["x.md: something else"] }));
    expect(problems).toEqual(["/x/: x.md: something else"]);
  });
});
