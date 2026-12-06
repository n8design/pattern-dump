// A page's text for search engines: its <title> and its meta description, each from one function here, so the rule is
// written once.
//
//   seo:
//     title: Pattern Dump: a static site builder for design systems
//     description: Build a component library and its website from one folder of Handlebars.
//
// `seo:` holds overrides for search engines only, `title` and `description` and nothing else (a build key: a layout
// can't declare it, and a folder's childDefaults can't set it, since each page's are its own).
//
//   - <title>: `seo.title`, the whole title as written; else the page's `title` with the site's (`title · site`).
//   - meta description and og:description: `seo.description`, then `description`, then one generated from the page
//     (a page written as a file: its first paragraph of prose, teaser.ts, cut to 160 characters; a component page: the
//     kiosk's, kiosk/describe.ts), then `site.globals.description`. A page whose description is the site's
//     is named in a warning (pd build) or a note (pd dev), so pages sharing one description show: a page written as a
//     file that search engines see (not one with index: false, nor a generated page or a component page). With
//     site.requireDescription it stops pd build instead (page.ts).
//   - Everything else keeps `title` and `description`: og:title, JSON-LD, the social image, a listing's teaser, the
//     layout's own `description`.
//
// A description over 160 characters in a page's front matter, its own or its seo one, is a warning in pd build and a
// note in pd dev: search results cut about there. It is never cut here.

import { suggest } from "@pattern-dump/config";
import type { FrontmatterValue } from "../frontmatter.js";

/** The keys `seo:` takes. */
export const SEO_KEYS = ["title", "description"] as const;
/** About where search results cut a description. */
export const DESCRIPTION_LENGTH = 160;

export interface SeoOverrides { title?: string; description?: string }

/** `seo:` with its keys under it: each a text, never empty; an unknown key named with a suggestion. */
export function readSeo(map: Readonly<Record<string, FrontmatterValue>> | undefined):
  { value?: SeoOverrides; problems: Array<{ key: string; message: string }> } {
  if (map === undefined) {
    return { problems: [{ key: "seo", message: `seo holds title and description indented under it, such as\nseo:\n  description: What search results show` }] };
  }
  const out: SeoOverrides = {};
  const problems: Array<{ key: string; message: string }> = [];
  for (const [key, value] of Object.entries(map)) {
    if (!(SEO_KEYS as readonly string[]).includes(key)) {
      const near = suggest(key, [...SEO_KEYS]);
      problems.push({ key: `seo.${key}`, message: `seo.${key} is not an SEO override: seo takes ${SEO_KEYS.join(" and ")}${near ? `: did you mean "${near}"?` : ""}` });
      continue;
    }
    // A key with nothing after it reads as an empty list: that is an empty value too.
    const empty = Array.isArray(value) ? value.length === 0 : value.trim() === "";
    if (typeof value !== "string" || empty) {
      problems.push({ key: `seo.${key}`, message: `seo.${key} must be a text, not ${empty ? "empty" : "a list"}` });
      continue;
    }
    out[key as keyof SeoOverrides] = value;
  }
  return { ...(Object.keys(out).length ? { value: out } : {}), problems };
}

/** The page's <title>: its seo.title as written, else its title with the site's after it (once, when they differ). */
export function documentTitle(p: { seo?: SeoOverrides | undefined; title: string; siteTitle: string | undefined }): string {
  if (p.seo?.title !== undefined) return p.seo.title;
  return p.siteTitle && p.siteTitle !== p.title ? `${p.title} · ${p.siteTitle}` : p.title;
}

/** Where a page's meta description came from: its seo.description, its description, Pattern Dump's own text (from
 *  the page's body, or a component page's, kiosk/describe.ts), or the site's. */
export type DescriptionSource = "seo" | "page" | "generated" | "site";

/** The page's meta description (and og:description), and where it came from; undefined when there is none. */
export function metaDescription(p: { seo?: SeoOverrides | undefined; description: string | undefined; generated?: string | undefined; siteDescription: string | undefined }):
  { text: string; from: DescriptionSource } | undefined {
  if (p.seo?.description !== undefined) return { text: p.seo.description, from: "seo" };
  if (p.description !== undefined && p.description.trim() !== "") return { text: p.description, from: "page" };
  if (p.generated !== undefined && p.generated.trim() !== "") return { text: p.generated, from: "generated" };
  if (p.siteDescription !== undefined && p.siteDescription.trim() !== "") return { text: p.siteDescription, from: "site" };
  return undefined;
}

/** The message for an authored description longer than search results show, naming where it is written (a warning in
 *  pd build, a note in pd dev: the caller adds the prefix). */
export const longDescription = (where: string, key: string, text: string): string =>
  `${where}: ${key} is ${text.length} characters: search results show about ${DESCRIPTION_LENGTH}, so the rest may be cut there`;
