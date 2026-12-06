// A page's own words, taken from its markdown body: the first paragraph with any text that is prose, as plain text.
// One extractor for every reader (FEAT-META-DESCRIPTIONS issue 2): a listing's teaser, a content page's generated meta
// description (cut to 160 characters, page.ts), and a component's description in the kiosk (its first sentence,
// kiosk/content.ts).
//
// Links keep their text, emphasis and code lose their markup, an image's alt text and everything inside a `pd-` tag
// are left out (a paragraph that is only an image or a placed component is skipped), source paths go (a package path
// or a style file's: a reader's text never shows one), whitespace collapses to single spaces, and the result is
// trimmed. It is never shortened here: a skin limits a teaser in CSS (line-clamp), and page.ts cuts a description.
//
// What is never taken, however much text it has, is listed once, in STRUCTURAL below.
//
// Every page without a description is read on every request for the page list, so the result is cached by a hash
// of the body's text: an edit is a new key, so a changed first paragraph is never answered from the cache.

import { createHash } from "node:crypto";
import type MarkdownIt from "markdown-it";
import { createMarkdown } from "../code-blocks.js";

// html on, so a pd- tag and a <!-- pd:workbench --> marker are html tokens to read, not text.
const md = createMarkdown({ html: true, linkify: false });

type Token = ReturnType<MarkdownIt["parse"]>[number];

/** The markers around what only the workbench shows (#286), each on a line of its own: a block of HTML, never one
 *  inside a paragraph, and never one inside a code fence (that is the fence's text). */
export const WORKBENCH_OPEN = /^<!--\s*pd:workbench\s*-->$/;
export const WORKBENCH_CLOSE = /^<!--\s*\/pd:workbench\s*-->$/;

/** A source path: a package path (`@n8d/htwoo-core/components/base`), a relative one (`./x.scss`), or a path to a
 *  style, template or data file (`atoms/button.scss`). Prose with slashes ("small/medium/large", "React/Vue.js", a web
 *  address) is no source path (#175 review finding 1). */
const SOURCE_PATH = /^(?:@[\w.-]+\/\S+|\.{1,2}\/\S*|[\w.-]+(?:\/[\w.-]+)+\.(?:s?css|sass|less|hbs|json|md))$/;

/** The words of a notice: a GitHub alert (`[!NOTE]`), a container fence (`::: warning`), or a label such as "Note:",
 *  "Status: beta" or "Under construction" at the start. "Note that…" is prose: a label needs its colon (or "!", or a
 *  dash) unless it is one of the phrases that say the page isn't ready. */
const NOTICE = new RegExp(
  "^(?:\\[!\\w+\\]|:::"
  + "|(?:note|tip|info|hint|important|warning|caution|danger|attention|status|deprecated|draft|todo|wip)\\s*[:!\\u2013\\u2014-]"
  + "|(?:under construction|work in progress|coming soon)\\b)",
  "i",
);
const NOTICE_LABEL = /^(?:note|tip|info|hint|important|warning|caution|danger|attention|status|deprecated|draft|todo|wip|under construction|work in progress|coming soon):?$/i;

/** A paragraph as the rules below see it. */
interface Candidate {
  /** Its plain text, source paths still in. */
  text: string;
  /** Its lines (at each line break, soft or hard), as plain text. */
  lines: string[];
  /** The strong emphasis it starts with, when that stands as a label (leadingLabel). */
  leadingLabel: string | null;
  inDefinitionList: boolean;
  inWorkbenchOnly: boolean;
}

/**
 * What is never a page's description or teaser, whatever text it has: the one list (FEAT-META-DESCRIPTIONS issue 2).
 * Headings, code (fenced or indented, so a pattern fence too), tables, thematic breaks and HTML blocks give markdown-it
 * no paragraph, so they are never read in the first place; a paragraph left with no text (only an image, a placed
 * component, a source path) is skipped too.
 */
export const STRUCTURAL: ReadonlyArray<{ name: string; is: (c: Candidate) => boolean }> = [
  // A definition without its term describes nothing: nothing inside a definition list counts, tight or loose.
  { name: "a definition list", is: c => c.inDefinitionList },
  { name: "what only the workbench shows (<!-- pd:workbench -->)", is: c => c.inWorkbenchOnly },
  // hTWOo's `**Main Component**\` over `@n8d/htwoo-core/components/base`: a label and the path to import.
  { name: "an import note (a line that is only a source path)", is: c => c.lines.some(l => SOURCE_PATH.test(l)) },
  // A status or "under construction" notice, an admonition: in a quote or not.
  { name: "a notice or an admonition", is: c => NOTICE.test(c.text) || (c.leadingLabel !== null && NOTICE_LABEL.test(c.leadingLabel)) },
];

/** The inline tokens' text: text and code, line breaks as "\n"; images and what a pd- tag holds left out. */
function inlineText(children: Token[]): string {
  let depth = 0;
  let out = "";
  for (const t of children) {
    if (t.type === "html_inline") {
      if (/^<pd-[a-z0-9-]+(?:\s[^>]*)?(?<!\/)>$/i.test(t.content.trim())) depth++;
      else if (/^<\/pd-/i.test(t.content.trim()) && depth > 0) depth--;
      continue;
    }
    if (depth > 0) continue;
    if (t.type === "text" || t.type === "code_inline") out += t.content;
    else if (t.type === "softbreak" || t.type === "hardbreak") out += "\n";
  }
  return out;
}

const collapse = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The text of the strong emphasis a paragraph starts with (blank text before it aside), when it stands as a label:
 *  it ends in a colon, or a colon or a line break comes after it (`**Note**` over its text, `**Status**: beta`), so
 *  "**Status** bars show progress" is prose. Else null. */
function leadingLabel(children: Token[]): string | null {
  let i = 0;
  while (i < children.length && children[i]!.type === "text" && children[i]!.content.trim() === "") i++;
  if (children[i]?.type !== "strong_open") return null;
  const close = children.findIndex((t, j) => j > i && t.type === "strong_close");
  if (close < 0) return null;
  const text = collapse(inlineText(children.slice(i + 1, close)));
  // markdown-it leaves an empty text token after the emphasis.
  const next = children.slice(close + 1).find(t => !(t.type === "text" && t.content === ""));
  const stands = text.endsWith(":") || next === undefined || next.type === "softbreak" || next.type === "hardbreak"
    || (next.type === "text" && /^\s*:/.test(next.content));
  return stands ? text : null;
}

/** Source paths taken off a text, with what wraps them on their word: `(./x.scss)`, `"@scope/pkg/x"` (#177). A closer
 *  whose opener is on a word before stays, as does a sentence's end, on the word before: "(from ./x.scss)." is
 *  "(from).". */
function withoutSourcePaths(text: string): string {
  const words: string[] = [];
  for (const word of text.split(" ")) {
    const [, open, bare, end] = /^([(["'“‘]*)(.*?)([)\]"'”’.,;:!?]*)$/.exec(word)!;
    if (bare!.includes("://") || !SOURCE_PATH.test(bare!)) words.push(word);
    else {
      let wraps = open!.length;
      let rest = "";
      for (const c of end!) {
        if (wraps > 0 && /[)\]"'”’]/.test(c)) wraps--;
        else rest += c;
      }
      if (rest && words.length) words[words.length - 1] += rest;
    }
  }
  return words.join(" ");
}

/** The first paragraph of `body` (markdown, without its frontmatter) that has text and is prose, as plain text; null
 *  when there is none. */
export function firstParagraph(body: string): string | null {
  const tokens = md.parse(body, {});
  let inList = 0;
  let inWorkbench = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type === "dl_open") inList++;
    else if (t.type === "dl_close") inList--;
    else if (t.type === "html_block") {
      const html = t.content.trim();
      if (WORKBENCH_OPEN.test(html)) inWorkbench = true;
      else if (WORKBENCH_CLOSE.test(html)) inWorkbench = false;
    }
    if (t.type !== "paragraph_open") continue;
    const children = tokens[i + 1]?.children ?? [];
    const raw = inlineText(children);
    const candidate: Candidate = {
      text: collapse(raw),
      lines: raw.split("\n").map(collapse).filter(l => l !== ""),
      leadingLabel: leadingLabel(children),
      inDefinitionList: inList > 0,
      inWorkbenchOnly: inWorkbench,
    };
    if (candidate.text === "" || STRUCTURAL.some(rule => rule.is(candidate))) continue;
    const text = collapse(withoutSourcePaths(candidate.text));
    if (text !== "") return text;
  }
  return null;
}

const cache = new Map<string, string | null>();
const LIMIT = 10_000;
/** Parses run, for tests: a cached body adds none. */
export const teaserStats = { parses: 0 };

/** firstParagraph, cached by a hash of `body`. */
export function teaserOf(body: string): string | null {
  const key = createHash("sha256").update(body).digest("hex");
  if (cache.has(key)) return cache.get(key)!;
  teaserStats.parses++;
  const value = firstParagraph(body);
  if (cache.size >= LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
  return value;
}
