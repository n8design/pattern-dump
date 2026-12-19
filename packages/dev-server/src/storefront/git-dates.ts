// A storefront page's dates, from git: `page.created` (and the fallback for a page's date), from its first commit.
// The last commit (`modified`) is read too, but shown nowhere a reader or a search engine sees: a typo fix moves it.
//
// One pass over the pages folder's history, whatever the number of pages:
//
//   git rev-parse --show-toplevel / --verify HEAD / --is-shallow-repository
//   git log -M --name-status -z --format=%x01%aI -- <pagesDir>     newest first
//   git status --porcelain=v1 -z --untracked-files=all -- <pagesDir>
//
// Walking the log newest to oldest, the first commit seen for a page is its last change (modified) and the
// last one seen its creation (created). A rename R old→new files the older history of `new` under `old`, so
// a renamed page keeps the date it was first added. A copy C is not followed: the copy is a page of its own,
// created at the copy. An add A ends a page's history (older commits with that name were another file).
// The date is the author date (%aI), which survives a rebase or a cherry-pick.
//
// Every value is a function of the commits, never of the clock or of file times. A page with uncommitted
// changes has its last commit's dates; a page that git does not know (untracked, ignored, outside any
// repository) has null for both. Each such case is a note.
//
// LIMITS (also in docs/guide/storefront.md):
//  - A shallow clone has only part of the history, so dates of pages last changed beyond its depth are
//    wrong, not missing: the boundary commit's. `pd build` refuses to build a page whose layout uses
//    dates from a shallow clone (in CI, check out with fetch-depth: 0); `pd dev` notes it.
//  - A page moved into the pages folder from outside it counts as created at the move: the log is limited
//    to the pages folder, so a rename whose old name is outside it reads as an add.
//
// A page from a file outside the pages folder (site.pages) has the dates of that file: its own log, in the
// repository that holds it (a submodule's, for a file in one), followed through its renames, with that
// repository's shallow check:
//
//   git rev-parse --show-toplevel / --show-prefix (in the file's folder) / --verify HEAD / --is-shallow-repository
//   git log --follow -M --name-status -z --format=%x01%aI -- <file>

import { execFile } from "node:child_process";
import { basename, dirname, relative, sep } from "@pattern-dump/contracts/path";

export interface PageDates { created: string | null; modified: string | null }

/** Runs git with `args` in `cwd`; resolves to its stdout, rejects when git fails. */
export type RunGit = (cwd: string, args: string[]) => Promise<string>;

export const runGit: RunGit = (cwd, args) => new Promise((resolve, reject) => {
  execFile("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 30 }, (error, stdout) => {
    if (error) reject(error); else resolve(stdout);
  });
});

/**
 * Dates by page path, from `git log -M --name-status -z --format=%x01<date>` output (newest first).
 * `pages` maps each page's path as git names it (repository-relative) to the page's own key.
 *
 * The output is one record per commit: \x01, the date, \0, then for each changed file its status and path(s),
 * each ended by \0 — and git puts a newline before the first status of a commit. A rename or copy has two
 * paths, old then new.
 */
export function parseLog(out: string, pages: ReadonlyMap<string, string>,
  /** Filled with each page's oldest path, as git names it: the name of its first commit, through its renames. */
  oldest?: Map<string, string>): Map<string, PageDates> {
  const dates = new Map<string, PageDates>();
  /** Path in the commit being read → the page it is, at that point of the history. */
  const alias = new Map(pages);
  const seen = (page: string, date: string, path: string): void => {
    oldest?.set(page, path); // provisional, as created
    const d = dates.get(page) ?? { created: null, modified: null };
    d.modified ??= date;
    d.created = date; // provisional: an older commit of the same page overwrites it
    dates.set(page, d);
  };
  for (const record of out.split("\x01").slice(1)) {
    const [date = "", ...rest] = record.split("\x00");
    const fields = rest.map(f => f.replace(/^\n/, "")).filter(f => f !== "");
    for (let i = 0; i < fields.length;) {
      const status = fields[i]!;
      if (status.startsWith("R") || status.startsWith("C")) {
        const from = fields[i + 1]!, to = fields[i + 2]!;
        i += 3;
        const page = alias.get(to);
        if (page === undefined) continue;
        seen(page, date, to);
        alias.delete(to);
        // A rename carries the page's history on under its old name; a copy's history starts here.
        if (status.startsWith("R")) alias.set(from, page);
      } else {
        const file = fields[i + 1]!;
        i += 2;
        const page = alias.get(file);
        if (page === undefined) continue;
        seen(page, date, file);
        if (status === "A") alias.delete(file);
      }
    }
  }
  return dates;
}

/** The paths `git status --porcelain=v1 -z` reports, by kind. A rename's old path (its second field) is
 *  skipped: the page is at the new one. */
export function parseStatus(out: string): { untracked: string[]; changed: string[] } {
  const untracked: string[] = [], changed: string[] = [];
  const entries = out.split("\x00");
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    if (e.length < 4) continue;
    const code = e.slice(0, 2), file = e.slice(3);
    if (code === "??") untracked.push(file);
    else if (code !== "!!") changed.push(file);
    if (code[0] === "R" || code[0] === "C") i++;
  }
  return { untracked, changed };
}

/** What the history says about the pages folder, once per process. */
export interface GitHistory {
  /** Why no page has dates, when none has: no repository, or one without commits. */
  none?: string;
  shallow: boolean;
  /** By page path relative to the pages folder ("guides/setup.md"). */
  dates: Map<string, PageDates>;
  /** Each page's oldest path, relative to the pages folder: where its first commit had it. */
  oldest: Map<string, string>;
  /** Repository-relative path of a page path. */
  repoPath(path: string): string;
  /** The top level, where `status` runs. */
  top: string;
  /** The pages folder, repository-relative ("." at the top); for one file's history, that file. */
  scope: string;
  /** The history of one page's own file (site.pages), not of the pages folder: `none` is then that page's alone. */
  single?: true;
}

/** The one log pass over `pagesDir`, for the pages at `paths` (relative to it, with forward slashes). */
export async function readHistory(pagesDir: string, paths: string[], git: RunGit = runGit): Promise<GitHistory> {
  const empty = (none: string): GitHistory => ({ none, shallow: false, dates: new Map(), oldest: new Map(), repoPath: p => p, top: pagesDir, scope: "." });
  let top: string;
  try { top = (await git(pagesDir, ["rev-parse", "--show-toplevel"])).trim(); } catch { return empty("the pages folder is not in a git repository"); }
  try { await git(top, ["rev-parse", "--verify", "-q", "HEAD"]); } catch { return empty("the repository has no commits"); }
  const shallow = (await git(top, ["rev-parse", "--is-shallow-repository"])).trim() === "true";
  const prefix = relative(top, pagesDir).split(sep).join("/");
  const repoPath = (p: string): string => prefix ? `${prefix}/${p}` : p;
  const scope = prefix || ".";
  const log = await git(top, ["log", "-M", "--name-status", "-z", "--format=%x01%aI", "--", scope]);
  const oldest = new Map<string, string>();
  const dates = parseLog(log, new Map(paths.map(p => [repoPath(p), p])), oldest);
  // Repository-relative, as the log names them; the pages folder's own form, as every other path here.
  for (const [page, path] of oldest) oldest.set(page, prefix && path.startsWith(`${prefix}/`) ? path.slice(prefix.length + 1) : path);
  return { shallow, dates, oldest, repoPath, top, scope };
}

/** The history of the file of one page from outside the pages folder (site.pages), in the repository that holds
 *  the file, its dates under `page` (the page's path, as createGitDates is asked for it). */
export async function readFileHistory(file: string, page: string, git: RunGit = runGit): Promise<GitHistory> {
  const dir = dirname(file);
  const empty = (none: string): GitHistory => ({ none, shallow: false, dates: new Map(), oldest: new Map(), repoPath: p => p, top: dir, scope: ".", single: true });
  let top: string, prefix: string;
  try {
    top = (await git(dir, ["rev-parse", "--show-toplevel"])).trim();
    prefix = (await git(dir, ["rev-parse", "--show-prefix"])).trim();
  } catch { return empty(`${page}: its file ${file} is not in a git repository`); }
  try { await git(top, ["rev-parse", "--verify", "-q", "HEAD"]); } catch { return empty(`${page}: the repository of its file ${file} has no commits`); }
  const shallow = (await git(top, ["rev-parse", "--is-shallow-repository"])).trim() === "true";
  const repoFile = `${prefix}${basename(file)}`;
  const log = await git(top, ["log", "--follow", "-M", "--name-status", "-z", "--format=%x01%aI", "--", repoFile]);
  const dates = parseLog(log, new Map([[repoFile, page]]));
  return { shallow, dates, oldest: new Map(), repoPath: () => repoFile, top, scope: repoFile, single: true };
}

/**
 * The `git status` that reads the working tree for page dates, and only reads it (#249): `--no-optional-locks`, so
 * it never refreshes and writes `.git/index` (nor meets the user's own git on the index lock), and
 * `core.fsmonitor=false`, so no program the repository's config names runs for it.
 */
export const STATUS_ARGS = (scope: string): string[] =>
  ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--untracked-files=all", "--", scope];

/** Which pages git does not track, and which have changes not yet committed: the working tree now. */
export async function readStatus(history: GitHistory, git: RunGit = runGit): Promise<{ untracked: Set<string>; changed: Set<string> }> {
  if (history.none) return { untracked: new Set(), changed: new Set() };
  const s = parseStatus(await git(history.top, STATUS_ARGS(history.scope)));
  return { untracked: new Set(s.untracked), changed: new Set(s.changed) };
}

export type DatesMode = "dev" | "build";

export interface DatedPage {
  dates: PageDates;
  /** Notes about this page's dates: why they are missing, or only approximate. */
  notes: string[];
  /** A problem that stops the page (pd build from a shallow clone). */
  problems: string[];
  /** The history is a shallow clone's: a date may be the clone's boundary, not the page's own. */
  shallow: boolean;
}

/** The dates of the page at `path`, and what to say about them. */
export function datesOf(path: string, history: GitHistory, status: { untracked: Set<string>; changed: Set<string> }, mode: DatesMode): DatedPage {
  if (history.none) {
    return { dates: { created: null, modified: null }, notes: [history.single ? `${history.none}, so it has no dates` : `${history.none}: no page has dates`],
      problems: [], shallow: false };
  }
  const dates = history.dates.get(path) ?? { created: null, modified: null };
  const notes: string[] = [], problems: string[] = [];
  const repo = history.repoPath(path);
  if (history.shallow) {
    const why = "the repository is a shallow clone, so page.created would be wrong (the history stops at the clone's depth)";
    if (mode === "build") problems.push(`${path}: ${why}; build from the full history (in CI, check out with fetch-depth: 0)`);
    else notes.push(`${path}: ${why}`);
  }
  if (status.untracked.has(repo)) notes.push(`${path}: not committed yet, so it has no dates`);
  else if (dates.modified === null) notes.push(`${path}: no git history (ignored, or outside the repository), so it has no dates`);
  else if (mode === "build" && status.changed.has(repo)) notes.push(`${path}: has uncommitted changes; its dates are its last commit's`);
  return { dates, notes, problems, shallow: history.shallow };
}

/**
 * The dates of a running server's storefront. The history is read once, the first time a page asks for
 * dates (a site whose layouts use none pays nothing); the working tree's status is read again after a
 * page changes (statusChanged, from the watcher). New commits are seen on restart.
 */
export interface GitDates {
  of(path: string, mode: DatesMode): Promise<DatedPage>;
  statusChanged(): void;
  /** Where the page at `path` was first committed (a path in the pages folder), through its renames; null when the
   *  history can't say: a shallow clone, no repository, a page not committed. */
  oldestOf?(path: string): Promise<string | null>;
}

/** A page createGitDates is told of: its path in the pages folder, or, for a page from site.pages, that path and the
 *  file it is read from. */
export type ListedPage = string | { path: string; file: string };

export function createGitDates(pagesDir: string, listPages: () => Promise<ListedPage[]>, git: RunGit = runGit): GitDates {
  type Status = { untracked: Set<string>; changed: Set<string> };
  let read: Promise<{ folder: GitHistory; files: Map<string, string> }> | null = null;
  /** The history of each site.pages file, by page path, read the first time that page asks. */
  const fileHistories = new Map<string, Promise<GitHistory>>();
  const statuses = new Map<GitHistory, Promise<Status>>();
  const pages = () => read ??= listPages().then(async listed => {
    const files = new Map(listed.flatMap(p => typeof p === "string" ? [] : [[p.path, p.file] as const]));
    const paths = listed.flatMap(p => typeof p === "string" ? [p] : []);
    return { folder: await readHistory(pagesDir, paths, git), files };
  });
  const historyOf = async (path: string): Promise<GitHistory> => {
    const { folder, files } = await pages();
    const file = files.get(path);
    if (file === undefined) return folder;
    let h = fileHistories.get(path);
    if (!h) { h = readFileHistory(file, path, git); fileHistories.set(path, h); }
    return h;
  };
  return {
    async of(path: string, mode: DatesMode): Promise<DatedPage> {
      const h = await historyOf(path);
      let status = statuses.get(h);
      if (!status) { status = readStatus(h, git); statuses.set(h, status); }
      return datesOf(path, h, await status, mode);
    },
    statusChanged(): void { statuses.clear(); },
    async oldestOf(path: string): Promise<string | null> {
      const h = await historyOf(path);
      // A page from site.pages has no first place in the pages folder.
      return h.none || h.shallow || h.single ? null : h.oldest.get(path) ?? null;
    },
  };
}
