// What only the workbench shows (#286): a part of a .md between `<!-- pd:workbench -->` and `<!-- /pd:workbench -->`,
// each marker on a line of its own. The workbench shows the part, without the markers; the site (its pages, the
// component pages, search, llms.txt, every description) never does.
//
// One pass over the Markdown, before it is rendered or read: a marker is a line that is the marker and nothing else,
// indented by three spaces at most, and never one inside a code fence (there it is the fence's text). Every line the
// pass takes out becomes an empty line, so a line keeps its number and a problem found later still points into the
// file. A marker without its pair, or one inside another part, is a problem with its line: pd build stops on it, and
// pd dev shows it (the page's problems on the site, a diagnostic in the workbench).

import type { GeneralDiagnostic } from "@pattern-dump/contracts";
import { frontmatterBody, frontmatterBodyOffset } from "./frontmatter.js";

/** The opening marker, as a line: three spaces before it at most, any space inside the comment. */
const OPEN = /^ {0,3}<!--\s*pd:workbench\s*-->\s*$/;
const CLOSE = /^ {0,3}<!--\s*\/pd:workbench\s*-->\s*$/;
/** A code fence's opening line: three or more backticks or tildes, after any indent and any list markers (a fence can
 *  open on its list item's line, `- ```sh`, and close indented, under the item's text). Read wide on purpose: a fence
 *  missed would turn its closing line into an opening one, and a part after it would reach the site. */
const FENCE = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)*(`{3,}|~{3,})(.*)$/;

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
  let fence: { char: string; length: number } | null = null;
  let openedAt: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.replace(/\r$/, "");
    if (fence) {
      // A fence closes with at least as many of its character, and nothing after them.
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1]![0] === fence.char && close[1]!.length >= fence.length) fence = null;
      if (openedAt !== null && reader === "site") lines[i] = "";
      continue;
    }
    const f = FENCE.exec(line);
    // A backtick fence's info string has no backtick (CommonMark): "```a```" is code inline, no fence.
    if (f && !(f[1]![0] === "`" && f[2]!.includes("`"))) {
      fence = { char: f[1]![0]!, length: f[1]!.length };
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
    if (openedAt !== null && reader === "site") lines[i] = "";
  }
  if (openedAt !== null) {
    problems.push({ line: at(openedAt), message: `${WORKBENCH_OPEN_MARKER} opens a workbench-only part that is never closed: `
      + `add ${WORKBENCH_CLOSE_MARKER} where it ends` });
  }
  return { text: lines.join("\n"), problems };
}

/** The site's text, problems aside: for readers that report nothing themselves (a teaser, a description). */
export const siteText = (text: string): string => workbenchOnly(text, "site").text;

/** A .md's marker problems as workbench diagnostics (pd dev): an error each, at its file (as shown) and line. `text` is
 *  the whole file, frontmatter and all. */
export function workbenchMarkerDiagnostics(text: string, file: string): GeneralDiagnostic[] {
  return workbenchOnly(frontmatterBody(text), "workbench", frontmatterBodyOffset(text)).problems.map(p => ({
    kind: "WORKBENCH_MARKER", severity: "error", source: "render", message: p.message, location: { file, line: p.line },
  }));
}
