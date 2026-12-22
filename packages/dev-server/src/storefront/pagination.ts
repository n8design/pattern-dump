// Pagination: a folder's listing split into pages (`perPage: 20` on its index.md). Page 1 is the folder's own page;
// every later page is its own page of the site, at `<folder>page/<n>/`, with its own canonical URL and its own place in
// the sitemap. /<folder>page/1/ forwards to the folder.
//
//   /articles/           page 1: the newest 20 (as the folder sorts them)
//   /articles/page/2/    the next 20
//   /articles/page/8/    the last ones
//
// A tag or category page's own listing is paged the same way, with site.tagPages.perPage (site.categoryPages.perPage):
// /tags/css/page/2/. Its layout's queries are never paged.
//
// A later page is the folder's index.md again (or the term page), through its layout: the same title and body, the listing's next pages
// (page.children, page.listing), and page.pagination to link them. It is in no nav, listing, feed, search index or
// llms.txt; its <title> names its number, so no two pages share one.

import type { StorefrontPage } from "@pattern-dump/contracts";
import { fileOfRoute, outputKey } from "./redirects.js";

/** The segment before a page's number: /articles/page/2/. */
export const PAGE_SEGMENT = "page";

/** A later page of a paged listing: its folder, its number and the listing's size. */
export interface PagedRoute {
  /** The folder's route, whose index.md the page is; or a tag or category page's route (terms.ts). */
  folder: string;
  /** Its number: 2 or more. */
  page: number;
  pages: number;
  perPage: number;
  /** The pages the whole listing has. */
  total: number;
}

/** One link of page.pagination's list. */
export interface PaginationLink { number: number; route: string; current: boolean }

/** What a layout gets as page.pagination on a paged listing (null on any other page). */
export interface Pagination {
  /** This page's number, from 1. */
  page: number;
  /** How many pages the listing has. */
  pages: number;
  perPage: number;
  /** How many pages the listing lists in all. */
  total: number;
  /** The first and last page's routes: the folder's own, and the last page's. */
  first: string;
  last: string;
  /** The page before and after this one; null at either end. */
  prev: string | null;
  next: string | null;
  /** Every page, in order. */
  links: PaginationLink[];
}

/** The route of page `n` of the listing at `folder`: the folder's own for page 1. */
export const pageRoute = (folder: string, n: number): string => n === 1 ? folder : `${folder}${PAGE_SEGMENT}/${n}/`;

/** How many pages `total` entries take at `perPage` each: at least one. */
export const pageCount = (total: number, perPage: number): number => Math.max(1, Math.ceil(total / perPage));

/** page.pagination for page `n` of the listing at `folder`. */
export function paginationOf(folder: string, n: number, total: number, perPage: number): Pagination {
  const pages = pageCount(total, perPage);
  const links = Array.from({ length: pages }, (_, i) => ({ number: i + 1, route: pageRoute(folder, i + 1), current: i + 1 === n }));
  return {
    page: n, pages, perPage, total, first: folder, last: pageRoute(folder, pages),
    prev: n > 1 ? pageRoute(folder, n - 1) : null, next: n < pages ? pageRoute(folder, n + 1) : null, links,
  };
}

/** The entries of page `n`: `perPage` of them, after the earlier pages'. */
export const entriesOfPage = <T>(entries: readonly T[], n: number, perPage: number): T[] => entries.slice((n - 1) * perPage, n * perPage);

/** A later page's title, for <title> and wherever a page is named by it: the folder's, and its number of the whole. */
export const pageTitle = (title: string, n: number, pages: number): string => `${title} (${n}/${pages})`;

/**
 * The later pages of each paged listing, as pages of the site, and every problem with them: a page of the pages
 * folder at one of their routes, or a page's redirectFrom that claims one (or the /page/1/ that forwards to the folder).
 */
export function pagedPages(input: {
  /** Each paged listing: its page (the index.md's summary, or a term page's), what sets its perPage (the index.md's
   *  path, or site.tagPages), its perPage and how many pages it lists. */
  listings: ReadonlyArray<{ page: StorefrontPage; path: string; perPage: number; total: number }>;
  /** Every page of the pages folder, by route, with its path. */
  files: ReadonlyMap<string, { path: string }>;
  /** Every old route a page claims (redirectFrom), with the page's path, by the file it is written to (outputKey). */
  claimed: ReadonlyMap<string, string>;
}): { routes: Map<string, PagedRoute>; pages: StorefrontPage[]; forwards: Map<string, string>; problems: string[] } {
  const routes = new Map<string, PagedRoute>();
  const pages: StorefrontPage[] = [];
  const forwards = new Map<string, string>();
  const problems: string[] = [];
  for (const l of input.listings) {
    const folder = l.page.route;
    const count = pageCount(l.total, l.perPage);
    const first = `${folder}${PAGE_SEGMENT}/1/`;
    const own = [first, ...Array.from({ length: count - 1 }, (_, i) => pageRoute(folder, i + 2))];
    let clash = false;
    for (const route of own) {
      const what = route === first ? `the address that forwards to page 1 of its listing` : `page ${route.split("/").at(-2)} of its listing`;
      const file = input.files.get(route);
      if (file) { problems.push(`${file.path} is the page at ${route}, which is ${what} (perPage on ${l.path}): rename it, or move it out of ${folder}${PAGE_SEGMENT}/`); clash = true; }
      const by = input.claimed.get(outputKey(fileOfRoute(route)));
      if (by) { problems.push(`${by}: redirectFrom "${route}" is ${what} (perPage on ${l.path}): a route can't both be a page and forward to one`); clash = true; }
    }
    if (clash) continue;
    forwards.set(first, folder);
    for (let n = 2; n <= count; n++) {
      const route = pageRoute(folder, n);
      routes.set(route, { folder, page: n, pages: count, perPage: l.perPage, total: l.total });
      pages.push({ route, title: pageTitle(l.page.title, n, count), layout: l.page.layout, ...(l.page.layoutFrom !== undefined ? { layoutFrom: l.page.layoutFrom } : {}) });
    }
  }
  return { routes, pages, forwards, problems };
}
