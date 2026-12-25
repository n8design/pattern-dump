// What can be wrong with a pattern .md that no reader of it would otherwise say (#304, #286): front matter that is never
// closed (the file then has no body anywhere: the Docs tab, a component page and its description would be empty, with
// no word why), and a workbench-only part's marker without its pair. One reading for every component's .md, every
// variant's and every folder's index.md the user can edit: pd build stops on any of them before it writes a file, as it does on a
// schema that isn't JSON, and pd dev shows a component's on its Diagnostics tab.
// A component's or variant's `status:` that is none of the four (#312) is read as draft by the workbench and as none by a
// site (component-meta.ts): a warning, the same way, which never stops a build.

import { readFile } from "node:fs/promises";
import { dirname, join } from "@pattern-dump/contracts/path";
import { COMPONENT_STATUSES, type AuditUnreadKey, type DiscoveryMap, type GeneralDiagnostic } from "@pattern-dump/contracts";
import { suggest } from "@pattern-dump/config";
import { frontmatterBody, frontmatterBodyOffset, frontmatterString, opensFrontmatter, readFrontmatterStrict } from "./frontmatter.js";
import { workbenchOnly } from "./workbench-only.js";

/** The same words a site page's unclosed front matter gets (frontmatter.ts, the strict reading). */
export const UNCLOSED_FRONTMATTER = "the frontmatter block opened here is never closed: end it with a line holding only ---";

/** One problem of a .md: its kind, whether it stops pd build, its line in the file and what to do. A note (info) is
 *  never a problem of the build: pd dev shows it on the Diagnostics tab, and pd audit lists it outside the defects. */
export interface MdProblem {
  kind: "FRONTMATTER_INVALID" | "WORKBENCH_MARKER" | "STATUS_UNKNOWN" | "FRONTMATTER_UNREAD";
  severity: "error" | "warning" | "info";
  line: number;
  message: string;
  /** FRONTMATTER_UNREAD: the key. */
  key?: string;
}

/** The keys Pattern Dump reads from a component's or a variant's .md (the authoring guide's table), and Pattern Lab's
 *  two it reads into them: `state:` as a status, `hidden: true` as private. */
export const COMPONENT_MD_KEYS = [
  "title", "description", "status", "deprecated-use", "visibility", "order", "kiosk", "kiosk-section", "slug", "index",
  "preview", "requireScript", "requireAssets", "seo", "xray",
] as const;
const PATTERN_LAB_READ = ["state", "hidden"];
/** Pattern Lab's own keys with no Pattern Dump key, and where their information goes in Pattern Dump. */
const PATTERN_LAB_ELSEWHERE: Readonly<Record<string, string>> = {
  modifiers: "a modifier is a variant of its own in Pattern Dump (<name>~<variant>.hbs), with its own .md",
  links: "Pattern Dump links components in the .md's text: [Button](pattern:atoms/button)",
};

/** A component's .md front-matter keys Pattern Dump doesn't read (#359), each a note at its line: the likely key for a
 *  near miss (`stauts`), where Pattern Lab's information goes for one of its keys, else the keys it does read. A note,
 *  not a warning: a project may keep keys for its own tools. */
function unreadKeys(fm: ReturnType<typeof readFrontmatterStrict>): MdProblem[] {
  const known: readonly string[] = [...COMPONENT_MD_KEYS, ...PATTERN_LAB_READ];
  const out: MdProblem[] = [];
  for (const key of [...Object.keys(fm.values), ...Object.keys(fm.maps)]) {
    if (known.includes(key)) continue;
    const elsewhere = PATTERN_LAB_ELSEWHERE[key];
    const near = elsewhere ? undefined : suggest(key, [...COMPONENT_MD_KEYS]);
    const message = elsewhere ? `"${key}" is Pattern Lab's, and Pattern Dump reads no such key: ${elsewhere}`
      : near ? `"${key}" is not a key Pattern Dump reads: did you mean "${near}"?`
      : `"${key}" is not a key Pattern Dump reads, so nothing shows it (it reads ${COMPONENT_MD_KEYS.join(", ")})`;
    out.push({ kind: "FRONTMATTER_UNREAD", severity: "info", line: fm.lines[key] ?? 1, message, key });
  }
  return out.sort((a, b) => a.line - b.line);
}

/** The problems of one .md, `text` the whole file; `component`: a component's or a variant's, whose `status:` is read
 *  (a folder's index.md has none). Unclosed front matter leaves no body to read, so it is the only one then. */
export function mdProblems(text: string, component: boolean): MdProblem[] {
  const offset = frontmatterBodyOffset(text);
  // A block that opens and never closes: the main reading gives it no body (offset 0 with a block).
  if (opensFrontmatter(text) && offset === 0) return [{ kind: "FRONTMATTER_INVALID", severity: "error", line: 1, message: UNCLOSED_FRONTMATTER }];
  const out: MdProblem[] = [];
  if (component) {
    // As component-meta.ts reads it: an empty value or a list is no status, and Pattern Lab's state: is read instead.
    const fm = readFrontmatterStrict(text);
    out.push(...unreadKeys(fm));
    const status = frontmatterString(fm.values, "status");
    if (status !== undefined && !(COMPONENT_STATUSES as readonly string[]).includes(status)) {
      out.push({ kind: "STATUS_UNKNOWN", severity: "warning", line: fm.lines["status"] ?? 1,
        message: `status: "${status}" is not a status Pattern Dump knows: use ${COMPONENT_STATUSES.slice(0, -1).join(", ")} or ${COMPONENT_STATUSES.at(-1)}` });
    }
  }
  out.push(...workbenchOnly(frontmatterBody(text), "workbench", offset).problems.map(p => ({ kind: "WORKBENCH_MARKER" as const, severity: "error" as const, ...p })));
  return out;
}

/** One .md's problems of one severity as pd build words them: `<file as shown>:<line>: <message>`. */
export const mdProblemLines = (text: string, file: string, component: boolean, severity: MdProblem["severity"] = "error"): string[] =>
  mdProblems(text, component).filter(p => p.severity === severity).map(p => `${file}:${p.line}: ${p.message}`);

/** A component's or variant's .md's problems as workbench diagnostics (pd dev), at its file (as shown) and line.
 *  `editable`: the project's own or a linked package's file; an installed package's gets no warning, as in pd build. */
export function mdDiagnostics(text: string, file: string, editable: boolean): GeneralDiagnostic[] {
  return mdProblems(text, true).filter(p => editable || p.severity === "error").map(p => ({ kind: p.kind, severity: p.severity, source: "render", message: p.message, location: { file, line: p.line } }));
}

/** A folder's index.md's problems as workbench diagnostics (pd dev, the folder's overview), at its file (as shown). */
export function folderMdDiagnostics(text: string, file: string): GeneralDiagnostic[] {
  return mdProblems(text, false).map(p => ({ kind: p.kind, severity: p.severity, source: "render", message: p.message, location: { file, line: p.line } }));
}

/**
 * The .md files the user can fix, as discovery found them: each component's and variant's, and each folder's index.md
 * above them (the folders the tree shows: discovery's exclude globs and dot folders hold none). Only the project's own
 * and a linked package's: an installed package's files are its author's (packages.ts, `linked`).
 */
function ownMdFiles(discoveryMap: DiscoveryMap, editable: (source: string | undefined) => boolean, folders = false): string[] {
  const files = new Set<string>();
  for (const [id, entry] of discoveryMap) {
    if (!editable(entry.source)) continue;
    if (entry.mdPath && !folders) files.add(entry.mdPath);
    // The component's own folder is the last segment of its id; each folder above it, up to the pattern root, may
    // have an index.md.
    const own = entry.hbsPath || entry.mdPath;
    if (!own) continue;
    let dir = dirname(own);
    for (let up = id.split("~")[0]!.split("/").length - 1; up > 0; up--) {
      dir = dirname(dir);
      files.add(join(dir, "index.md"));
    }
  }
  return [...files].sort();
}

/** The folders' index.md files pd build checks (and pd dev says in the terminal), by path. */
export const folderMdFiles = (discoveryMap: DiscoveryMap, editable: (source: string | undefined) => boolean): string[] =>
  ownMdFiles(discoveryMap, editable, true);

/** Every editable pattern .md's problems of one severity (errors unless said), each as `<file as shown>:<line>: <message>`,
 *  files in path order: pd build's lists (errors stop it, warnings it reports). A folder without an index.md has nothing
 *  to say. `folders`: the folders' index.md only, which pd dev prints in the terminal, since a folder's overview has no
 *  Diagnostics tab (#305). */
export async function patternMdProblems(discoveryMap: DiscoveryMap, editable: (source: string | undefined) => boolean,
  shown: (path: string) => string, opts: { folders?: boolean; severity?: MdProblem["severity"] } = {}): Promise<string[]> {
  const folders = new Set(folderMdFiles(discoveryMap, editable));
  const out: string[] = [];
  for (const file of ownMdFiles(discoveryMap, editable, opts.folders)) {
    const text = await readFile(file, "utf8").catch(() => null);
    if (text === null) continue;
    out.push(...mdProblemLines(text, shown(file), !folders.has(file), opts.severity));
  }
  return out;
}

/** The keys Pattern Dump doesn't read in the editable component and variant .md files (#359), as pd audit lists them:
 *  files in path order, each file's keys by line. */
export async function unreadKeyNotes(discoveryMap: DiscoveryMap, editable: (source: string | undefined) => boolean,
  shown: (path: string) => string): Promise<AuditUnreadKey[]> {
  const out: AuditUnreadKey[] = [];
  for (const file of ownMdFiles(discoveryMap, editable)) {
    if (folderMdFiles(discoveryMap, editable).includes(file)) continue;
    const text = await readFile(file, "utf8").catch(() => null);
    if (text === null) continue;
    for (const p of mdProblems(text, true)) {
      if (p.kind === "FRONTMATTER_UNREAD") out.push({ file: shown(file), line: p.line, key: p.key!, message: p.message });
    }
  }
  return out;
}
