// What only the workbench shows (#286): a part of a .md between `<!-- pd:workbench -->` and `<!-- /pd:workbench -->`,
// each marker on a line of its own. The workbench shows the part, without the markers; the site (its pages, the
// component pages, search, llms.txt, every description) never does.
//
// One pass over the Markdown, before it is rendered or read: a marker is a line that is the marker and nothing else,
// indented by three spaces at most, and never one inside a code fence (there it is the fence's text). Every line the
// pass takes out becomes an empty line, so a line keeps its number and a problem found later still points into the
// file. A marker without its pair, or one inside another part, is a problem with its line: pd build stops on it, and
// pd dev shows it (the page's problems on the site, a diagnostic in the workbench: md-problems.ts).

/** The opening marker, as a line: three spaces before it at most, any space inside the comment. */
const OPEN = /^ {0,3}<!--\s*pd:workbench\s*-->\s*$/;
const CLOSE = /^ {0,3}<!--\s*\/pd:workbench\s*-->\s*$/;
/** A code fence's opening line: three or more backticks or tildes, after any indent and any list markers (a fence can
 *  open on its list item's line, `- ```sh`, and close indented, under the item's text). Read wide on purpose: a fence
 *  missed would turn its closing line into an opening one, and a part after it would reach the site. */
const FENCE = /^([\s>]*(?:(?:[-*+]|\d{1,9}[.)])\s+)*)(`{3,}|~{3,})(.*)$/;

/** A line that holds a marker and nothing else, but behind more indent, or a list or quote marker: it looks like a
 *  marker and is text (#301). The marker, as written, is its first group. */
const LOOKS_LIKE = /^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])\s+)*[\s>]*(<!--\s*\/?pd:workbench\s*-->)\s*$/;

export const WORKBENCH_OPEN_MARKER = "<!-- pd:workbench -->";
export const WORKBENCH_CLOSE_MARKER = "<!-- /pd:workbench -->";

/** A marker without its pair, or inside another part: its line in the file and what to do. */
export interface MarkerProblem { line: number; message: string }

/**
 * The text as `reader` gets it: "site" without the workbench-only parts, "workbench" with them, the markers taken out
 * in both. Each line taken out is left empty, so line numbers hold. An unclosed part is left out of the site to the
 * end of the text (never shown by mistake), and is a problem either way.
 */
export function workbenchOnly(text: string, reader: "site" | "workbench", lineOffset = 0): { text: string; problems: MarkerProblem[] } {
  // Every line a problem names, its own and one in its message, counts from the top of the file: `lineOffset` is the
  // number of lines before `text` there (its front matter).
  const at = (index: number): number => index + 1 + lineOffset;
  const lines = text.split("\n");
  const problems: MarkerProblem[] = [];
  // An open fence: its character, its length, the line it opened on, the first marker-like line inside it, and where it
  // sits: in a quote, or how far in its fence characters start (a list item's fence ends with the item).
  let fence: { char: string; length: number; at: number; marker: { index: number; text: string } | null; quote: boolean; indent: number } | null = null;
  let openedAt: number | null = null;
  // Indented code (four spaces in, after a blank line, outside a list): its lines are code, a marker in it too. A list
  // runs from an item to a paragraph that starts at the margin after a blank line.
  let inList = false, inIndentedCode = false, prevBlank = true;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.replace(/\r$/, "");
    const blank = line.trim() === "";
    if (!blank && !fence) {
      const indent = /^ */.exec(line)![0].length;
      // A list item, or a definition (markdown-it-deflist: `: ` or `~ `), whose indented lines continue it as text.
      if (/^ {0,3}(?:[-*+]|\d{1,9}[.)]|[:~])(?:\s|$)/.test(line)) inList = true;
      else if (indent === 0 && prevBlank) inList = false;
      inIndentedCode = indent >= 4 && !inList && (prevBlank || inIndentedCode);
    }
    prevBlank = blank;
    // A fence in a list item or a quote ends where Markdown ends its container, closed or not: at a line, not blank,
    // indented less than the fence, or outside the quote. That line is read again, outside the fence. (A fence indented
    // at the top level, with code indented less than it, ends early here too: then a marker after it is said, never
    // missed.)
    if (fence && line.trim() !== "" && (fence.quote ? !/^\s*>/.test(line) : /^\s*/.exec(line)![0].length < fence.indent)) fence = null;
    if (fence) {
      // A fence closes with at least as many of its character, and nothing after them.
      const close = /^[\s>]*(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1]![0] === fence.char && close[1]!.length >= fence.length) fence = null;
      else if (!fence.marker) {
        const m = LOOKS_LIKE.exec(line);
        if (m) fence.marker = { index: i, text: m[1]! };
      }
      if (openedAt !== null && reader === "site") lines[i] = "";
      continue;
    }
    const f = FENCE.exec(line);
    // A backtick fence's info string has no backtick (CommonMark): "```a```" is code inline, no fence.
    if (f && !(f[2]![0] === "`" && f[3]!.includes("`"))) {
      fence = { char: f[2]![0]!, length: f[2]!.length, at: i, marker: null, quote: f[1]!.includes(">"), indent: f[1]!.length };
      if (openedAt !== null && reader === "site") lines[i] = "";
      continue;
    }
    if (OPEN.test(line)) {
      if (openedAt !== null) {
        problems.push({ line: at(i), message: `${WORKBENCH_OPEN_MARKER} opens a workbench-only part inside the one opened at line `
          + `${at(openedAt)}: close that one with ${WORKBENCH_CLOSE_MARKER} first` });
      } else openedAt = i;
      lines[i] = "";
      continue;
    }
    if (CLOSE.test(line)) {
      if (openedAt === null) {
        problems.push({ line: at(i), message: `${WORKBENCH_CLOSE_MARKER} closes a workbench-only part, but none is open: `
          + `add ${WORKBENCH_OPEN_MARKER} where the part starts, or remove this line` });
      }
      openedAt = null;
      lines[i] = "";
      continue;
    }
    // A marker it doesn't read as one (indented, or in a list item or a quote): the site would show it as text.
    const looks = inIndentedCode ? null : LOOKS_LIKE.exec(line);
    if (looks) {
      problems.push({ line: at(i), message: `${looks[1]} here is indented or inside a list or quote, so it is text the site shows, `
        + `not a marker: start it at the beginning of a line of its own, three spaces in at most` });
    }
    if (openedAt !== null && reader === "site") lines[i] = "";
  }
  // A fence that never closes runs to the end here, but a list or quote around it ends it in Markdown: a marker after it
  // would be read as code here and shown as text on the site.
  if (fence?.marker) {
    const ch = fence.char.repeat(fence.length);
    problems.push({ line: at(fence.marker.index), message: `${fence.marker.text} is inside the code fence opened at line `
      + `${at(fence.at)}, which is never closed, so it is read as code, not as a marker: close the fence with a line of ${ch}` });
  }
  if (openedAt !== null) {
    problems.push({ line: at(openedAt), message: `${WORKBENCH_OPEN_MARKER} opens a workbench-only part that is never closed: `
      + `add ${WORKBENCH_CLOSE_MARKER} where it ends` });
  }
  return { text: lines.join("\n"), problems };
}

/** The site's text, problems aside: for readers that report nothing themselves (a teaser, a description). */
export const siteText = (text: string): string => workbenchOnly(text, "site").text;
