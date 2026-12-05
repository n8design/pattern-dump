// The meta descriptions Pattern Dump writes for component pages when nobody wrote one (FEAT-META-DESCRIPTIONS issue
// 1): the overview's, which no file can give, and a component page's whose .md has no description and no lead. One
// template each, worded from site.kiosk.product and site.kiosk.descriptionSuffix: Pattern Dump names no design
// system of its own.

import { DESCRIPTION_LENGTH } from "../seo.js";

/** A generated description, whitespace collapsed, cut at a word to at most DESCRIPTION_LENGTH characters, with an
 *  ellipsis only when cut. Only for text Pattern Dump made up: an author's text is never shortened. */
export function cutDescription(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= DESCRIPTION_LENGTH) return flat;
  const room = flat.slice(0, DESCRIPTION_LENGTH); // one character is the ellipsis's
  const space = room.lastIndexOf(" ");
  // At the last word, unless that keeps less than half (a script without spaces, a long address): then mid-word,
  // never between the two halves of a character outside the BMP.
  let end = DESCRIPTION_LENGTH - 1;
  if (/[\uD800-\uDBFF]/.test(flat.charAt(end - 1))) end--;
  const cut = (space >= DESCRIPTION_LENGTH / 2 ? room.slice(0, space) : flat.slice(0, end)).replace(/[\s,;:.!?\u2013\u2014-]+$/, "");
  return `${cut}…`;
}

/** "A", "A and B", "A, B and C". */
const listed = (items: readonly string[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** ": {suffix}" as written, or the full stop that ends the sentence without one. */
const ending = (suffix: string | undefined): string => suffix ? `: ${suffix}` : ".";

const components = (count: number, product: string | undefined): string =>
  `${count} ${product ? `${product} ` : ""}component${count === 1 ? "" : "s"}`;

/**
 * The overview's: "Browse {n} {product} components, including {the first three}: {suffix}". The first three are the
 * sections' titles, or the components' when the default group is the only one; fewer than three are all listed, and
 * none leaves the "including" out.
 */
export function overviewDescription(p: { count: number; product: string | undefined; firsts: readonly string[]; suffix: string | undefined }): string {
  const firsts = p.firsts.slice(0, 3);
  return cutDescription(`Browse ${components(p.count, p.product)}${firsts.length ? `, including ${listed(firsts)}` : ""}${ending(p.suffix)}`);
}

/** A component page's: "{title}, one of {n} {product} components in {section}: {suffix}"; no section when the
 *  default group is the only one or holds it. */
export function componentDescription(p: { title: string; count: number; product: string | undefined; section: string | undefined; suffix: string | undefined }): string {
  return cutDescription(`${p.title}, one of ${components(p.count, p.product)}${p.section ? ` in ${p.section}` : ""}${ending(p.suffix)}`);
}
