// What can be wrong with a pattern .md that no reader of it would otherwise say (#304, #286): front matter that is never
// closed (the file then has no body anywhere: the Docs tab, a component page and its description would be empty, with
// no word why), and a workbench-only part's marker without its pair. One reading for every component's .md, every
// variant's and every folder's index.md: pd build stops on any of them before it writes a file, as it does on a
// schema that isn't JSON, and pd dev shows a component's on its Diagnostics tab.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DiscoveryMap, GeneralDiagnostic } from "@pattern-dump/contracts";
import { frontmatterBody, frontmatterBodyOffset, opensFrontmatter } from "./frontmatter.js";
import type { PatternDirs } from "./pattern-dirs.js";
import { workbenchOnly } from "./workbench-only.js";

/** The same words a site page's unclosed front matter gets (frontmatter.ts, the strict reading). */
export const UNCLOSED_FRONTMATTER = "the frontmatter block opened here is never closed: end it with a line holding only ---";

/** One problem of a .md: its kind, its line in the file and what to do. */
export interface MdProblem { kind: "FRONTMATTER_INVALID" | "WORKBENCH_MARKER"; line: number; message: string }

/** The problems of one .md, `text` the whole file. Unclosed front matter leaves no body to read, so it is the only one
 *  then. */
export function mdProblems(text: string): MdProblem[] {
  const offset = frontmatterBodyOffset(text);
  // A block that opens and never closes: the main reading gives it no body (offset 0 with a block).
  if (opensFrontmatter(text) && offset === 0) return [{ kind: "FRONTMATTER_INVALID", line: 1, message: UNCLOSED_FRONTMATTER }];
  return workbenchOnly(frontmatterBody(text), "workbench", offset).problems.map(p => ({ kind: "WORKBENCH_MARKER" as const, ...p }));
}

/** A .md's problems as workbench diagnostics (pd dev): an error each, at its file (as shown) and line. */
export function mdDiagnostics(text: string, file: string): GeneralDiagnostic[] {
  return mdProblems(text).map(p => ({ kind: p.kind, severity: "error", source: "render", message: p.message, location: { file, line: p.line } }));
}

/** Every folder's index.md under the pattern folders, by path. */
async function folderIndexes(dirs: PatternDirs): Promise<string[]> {
  const out: string[] = [];
  for (const dir of typeof dirs === "string" ? [dirs] : dirs) {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.isFile() && e.name === "index.md" && !e.parentPath.split(/[\\/]/).includes("node_modules")) out.push(join(e.parentPath, e.name));
    }
  }
  return out;
}

/** Every pattern .md's problems, each as `<file as shown>:<line>: <message>`, files in path order: pd build's list. */
export async function patternMdProblems(discoveryMap: DiscoveryMap, dirs: PatternDirs, shown: (path: string) => string): Promise<string[]> {
  const files = new Set<string>();
  for (const entry of discoveryMap.values()) if (entry.mdPath) files.add(entry.mdPath);
  for (const f of await folderIndexes(dirs)) files.add(f);
  const out: string[] = [];
  for (const file of [...files].sort()) {
    const text = await readFile(file, "utf8").catch(() => null);
    if (text === null) continue;
    out.push(...mdProblems(text).map(p => `${shown(file)}:${p.line}: ${p.message}`));
  }
  return out;
}
