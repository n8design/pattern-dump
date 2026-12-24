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
//     With site.titleTemplate (such as "{title} | {site}"), the template, whose {title} is `seo.title` or `title`:
//     the site's name on every page, including those with a `seo.title`. A page whose title is the site's (the home
//     page) has it once, and `seo.titleTemplate: false` keeps one page's <title> out of the template.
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
export const SEO_KEYS = ["title", "description", "titleTemplate"] as const;
/** About where search results cut a description. */
export const DESCRIPTION_LENGTH = 160;

export interface SeoOverrides {
  title?: string;
  description?: string;
  /** `false`: the page's <title> is its seo.title or title alone, whatever site.titleTemplate says. */
  titleTemplate?: false;
}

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
      problems.push({ key: `seo.${key}`, message: `seo.${key} is not an SEO override: seo takes ${SEO_KEYS.slice(0, -1).join(", ")} and ${SEO_KEYS.at(-1)}${near ? `: did you mean "${near}"?` : ""}` });
      continue;
    }
    if (key === "titleTemplate") {
      if (value === "false") out.titleTemplate = false;
      else problems.push({ key: "seo.titleTemplate", message: "seo.titleTemplate takes false only: it keeps this page's <title> out of site.titleTemplate" });
      continue;
    }
    // A key with nothing after it reads as an empty list: that is an empty value too.
    const empty = Array.isArray(value) ? value.length === 0 : value.trim() === "";
    if (typeof value !== "string" || empty) {
      problems.push({ key: `seo.${key}`, message: `seo.${key} must be a text, not ${empty ? "empty" : "a list"}` });
      continue;
    }
    out[key as "title" | "description"] = value;
  }
  return { ...(Object.keys(out).length ? { value: out } : {}), problems };
}

/** The page's <title>. Without a template: its seo.title as written, else its title with the site's after it (once,
 *  when they differ). With site.titleTemplate: the template, its {title} the seo.title or title, its {site} the site's
 *  title; the title alone for a page whose title is the site's, a site without a title, or seo.titleTemplate: false. */
export function documentTitle(p: { seo?: SeoOverrides | undefined; title: string; siteTitle: string | undefined; template?: string | undefined }): string {
  if (p.template !== undefined) {
    const own = p.seo?.title ?? p.title;
    if (p.seo?.titleTemplate === false || !p.siteTitle || own === p.siteTitle) return own;
    return fillTitleTemplate(p.template, own, p.siteTitle);
  }
  if (p.seo?.title !== undefined) return p.seo.title;
  return p.siteTitle && p.siteTitle !== p.title ? `${p.title} · ${p.siteTitle}` : p.title;
}

/** site.titleTemplate with its placeholders filled, in one pass: a title that holds "{site}" stays as written. */
export function fillTitleTemplate(template: string, title: string, site: string): string {
  return template.replace(/\{(title|site)\}/g, (_, name: string) => name === "title" ? title : site);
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
