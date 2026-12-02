// Authors: the people a page names with `author: <key>`, declared in site.authors as categories are, so a typo fails
// the page. A page's author is a Person in its article's JSON-LD (json-ld.ts) and `page.author` for its layout
// (derived.ts): `{ key, name, url }`, url null when the config gives none.

import { suggest, type SiteAuthor } from "@pattern-dump/config";
import type { FrontmatterValue } from "../frontmatter.js";
import type { Read } from "./listing-keys.js";

/** A page's author, as its layout and its JSON-LD get it. */
export interface PageAuthor { key: string; name: string; url: string | null }

/** `author: <key>`: one key, declared in site.authors. */
export function readAuthor(v: FrontmatterValue, authors: Readonly<Record<string, SiteAuthor>>): Read<string> {
  if (Array.isArray(v)) return { ok: false, message: `author names one author, by their key in site.authors, not a list` };
  if (Object.hasOwn(authors, v)) return { ok: true, value: v };
  const known = Object.keys(authors).sort();
  const near = suggest(v, known);
  return { ok: false, message: `author "${v}" is not an author: ` + (near ? `did you mean "${near}"?`
    : known.length ? `the authors are ${known.map(k => `"${k}"`).join(", ")} (site.authors)`
      : `the site declares none (site.authors in the config, such as { ${/^[a-z0-9-]+$/.test(v) ? v : "julie"}: { name: "Julie Turner" } })`) };
}

/** The author `key` names, as a page shows it. */
export function authorOf(key: string, authors: Readonly<Record<string, SiteAuthor>>): PageAuthor | null {
  const a = Object.hasOwn(authors, key) ? authors[key] : undefined;
  return a ? { key, name: a.name, url: a.url ?? null } : null;
}
