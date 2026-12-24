// @pattern-dump/build
// SCSS compilation + the SCSS dependency tracker + script compilation — the in-tree build core the
// dev server drives. File watching lives in dev-server (watch.ts), which owns what a change means.
import * as sass from "sass";
import postcss from "postcss";
import autoprefixer from "autoprefixer";
import { build as esbuildBuild } from "esbuild";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, dirname, join, extname, relative, resolve, sep, fileURLToPath, realpathSync } from "@pattern-dump/contracts/path";
import { linkBounds, linkLeaves, refusedLinkMessage } from "@pattern-dump/contracts/links";
import type { Dirent } from "node:fs";

// ---- SCSS compilation utilities ----

const packageOptionsCache = new Map<string, Pick<sass.Options<"sync">, "loadPaths" | "importers">>();

/**
 * Sass options that resolve a package by its bare name, as Node does: `@use '@scope/pkg/path'`
 * through every `node_modules` from the entry's folder upward, and `@use 'pkg:@scope/pkg'` through
 * Sass's Node package importer. Relative loads still resolve first, so existing stylesheets are
 * unaffected. Walking up from the entry means a package's own entry (inside `node_modules`) finds
 * the project's installed packages too.
 */
export function sassPackageOptions(entryFile: string): Pick<sass.Options<"sync">, "loadPaths" | "importers"> {
  const start = dirname(resolve(entryFile));
  let options = packageOptionsCache.get(start);
  if (!options) {
    const loadPaths: string[] = [];
    for (let dir = start; ; dir = dirname(dir)) {
      const modules = join(dir, "node_modules");
      if (existsSync(modules)) loadPaths.push(modules);
      if (dirname(dir) === dir) break;
    }
    options = { loadPaths, importers: [new sass.NodePackageImporter(start)] };
    packageOptionsCache.set(start, options);
  }
  return options;
}

/** Recursively collect the non-partial stylesheets under `dir`: `.scss`, and plain `.css`, which Sass compiles too.
 *  A link that leads out of `dir` and out of `opts.projectRoot` is left out and named to `opts.refused` (links.ts). */
export async function collectScssFiles(dir: string, opts: {
  projectRoot?: string | undefined; refused?: ((message: string) => void) | undefined;
} = {}): Promise<string[]> {
  const files: string[] = [];
  const bounds = linkBounds(dir, opts.projectRoot);
  const named = opts.projectRoot ?? dir;
  async function walk(current: string) {
    let entries: Dirent[];
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch { return; }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isSymbolicLink() && isStylesheet(entry.name)) {
        const out = await linkLeaves(full, bounds);
        if (out) { opts.refused?.(refusedLinkMessage(relative(named, full).split(sep).join("/"), out, named)); continue; }
      }
      if (entry.isDirectory()) {
        await walk(full);
      } else if (isStylesheet(entry.name)) {
        files.push(full);
      }
    }
  }
  await walk(dir);
  return files;
}

/** A stylesheet collectScssFiles finds: a `.scss` or `.css` file whose name has no leading underscore. */
function isStylesheet(path: string): boolean {
  return (extname(path) === ".scss" || extname(path) === ".css") && !basename(path).startsWith("_");
}

/** Compile a single SCSS file; return CSS and the set of file-system paths it loaded. */
async function compileSassFileWithDeps(
  filePath: string
): Promise<{ css: string; deps: string[] }> {
  const result = sass.compile(filePath, sassPackageOptions(filePath));
  const processed = await postcss([autoprefixer]).process(result.css, { from: undefined });
  const deps = result.loadedUrls
    .filter((u) => u.protocol === "file:")
    .map((u) => fileURLToPath(u))
    .filter((p) => resolve(p) !== resolve(filePath));
  return { css: processed.css, deps };
}

/** Compile a single SCSS file to CSS (no dep info needed). */
export async function compileSassFile(filePath: string): Promise<string> {
  const { css } = await compileSassFileWithDeps(filePath);
  return css;
}

// ---- SCSS Dependency Tracker ----
//
// Tracks which non-partial files depend on which partials, enabling targeted
// recompilation when a partial changes — rather than rebuilding everything.
//
// Design: single source of truth for the combined CSS used by the dev-server.
//   1. On creation, compiles all non-partial files in `dirs` and records their
//      dependencies from sass.compile().loadedUrls.
//   2. On `update(changedFile)`:
//      • If changed file is a non-partial (tracked directly): recompile it.
//      • If changed file is a partial: recompile every file that @use'd it.
//      Either way, the combined CSS is updated and returned.
//
// No contract change needed — this is a build-package utility, not a pipeline API.

export interface SassDependencyTracker {
  /** The current combined CSS from all tracked files (same order as initial compilation). */
  readonly css: string;
  /** The stylesheets that failed in the start compile, passed up as `update` passes its failures, not printed: the
   *  caller says them and keeps them until each compiles (#174). */
  readonly startErrors: ReadonlyArray<{ file: string; message: string }>;
  /**
   * Recompile CSS for a changed path and return updated combined CSS + which files
   * were actually recompiled. Only files that depend on the changed partial are
   * recompiled; unrelated files are untouched. `added`: the path is new, so a stylesheet that fails on a file it
   * can't find is retried (`retried`), apart from this update's own result (#272).
   */
  update(changedFile: string, o?: { added?: boolean }): Promise<{
    css: string;
    recompiledFiles: string[];
    /** Files that FAILED to compile on this pass, with a legible message.
     *
     *  A compile failure is deliberately non-fatal here — one broken file must not stop the other
     *  files' CSS reaching the preview. But it was previously only `console.warn`ed, so the caller
     *  could not tell a failure from a no-op and the dev server had nothing to report. The result
     *  now carries them so the watcher can push them to the client. */
    errors: Array<{ file: string; message: string }>;
    /** The failing stylesheets an add retried (#272): those that compile now, and those that still fail. Not this
     *  update's errors: the save didn't touch them, and a retry that fails again is no failure of the save's. */
    retried: { fixed: string[]; failing: Array<{ file: string; message: string }> };
  }>;
  /** The tracked stylesheets no longer on disk: a folder moved away may send no unlink for each (#266). */
  gone(): string[];
}

/**
 * The files a failed compile went through (#272): the file its error is in (`span.url`) and every file of its
 * stack (`sassStack`, one a line, `<path> <line>:<column>  <what>`), as `loadedUrls` would have named them.
 */
function failureChain(e: unknown): string[] {
  const files: string[] = [];
  const err = e as { span?: { url?: URL }; sassStack?: string };
  if (err.span?.url?.protocol === "file:") files.push(fileURLToPath(err.span.url));
  for (const line of (err.sassStack ?? "").split("\n")) {
    const m = /^(.+?) \d+:\d+\s/.exec(line);
    if (m && m[1] !== "-") files.push(resolve(m[1]!));
  }
  return files;
}

export async function createSassDependencyTracker(
  dirs: string[],
  /** Further source files to track, listed rather than found: a style root that compiles only
   *  declared entries contributes those, not every non-partial file under it. */
  files: string[] = [],
  /** collectScssFiles's options for every dir. */
  walk: Parameters<typeof collectScssFiles>[1] = {},
): Promise<SassDependencyTracker> {
  // The ordered list of non-partial SCSS source files (order preserved for deterministic CSS output).
  const sourceFiles: string[] = [];
  for (const dir of dirs) {
    sourceFiles.push(...(await collectScssFiles(dir, walk)));
  }
  sourceFiles.push(...files.map(f => resolve(f)));

  // Per-file compiled CSS.
  const perFileCss = new Map<string, string>();

  // Reverse dep map: real path of a dep/partial → Set of non-partial source files that load it. Real,
  // because Sass names a partial by the path it reached it through: through a package's link in
  // node_modules for a `@use` into another package, while the watcher reports the real file.
  const reverseDeps = new Map<string, Set<string>>();
  // A removed file has no real path of its own: its folder's, then its name.
  const real = (p: string): string => {
    try { return realpathSync(p); } catch { /* removed */ }
    try { return join(realpathSync(dirname(p)), basename(p)); } catch { return resolve(p); }
  };

  function addDeps(sourceFile: string, deps: string[]) {
    for (const dep of deps) {
      const abs = real(dep);
      if (!reverseDeps.has(abs)) reverseDeps.set(abs, new Set());
      reverseDeps.get(abs)!.add(sourceFile);
    }
  }

  function removeDeps(sourceFile: string) {
    for (const dependents of reverseDeps.values()) {
      dependents.delete(sourceFile);
    }
  }

  // The stylesheets whose last compile failed, with the message: the start's and every update's.
  const failing = new Map<string, string>();
  // Each stylesheet's files as its last good compile loaded them: a failure's edges are these and its own chain, so
  // a later failure replaces an earlier one's chain instead of piling edges up.
  const goodDeps = new Map<string, string[]>();
  /** Compile `file`: its CSS and edges on success; on a failure, the edges of its last good compile and of this
   *  failure's chain (#272), so fixing a file in that chain recompiles it. */
  async function compile(file: string): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      const { css, deps } = await compileSassFileWithDeps(file);
      perFileCss.set(file, css);
      removeDeps(file);
      addDeps(file, deps);
      goodDeps.set(file, deps);
      failing.delete(file);
      return { ok: true };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      removeDeps(file);
      addDeps(file, [...goodDeps.get(file) ?? [], ...failureChain(e).filter(f => resolve(f) !== resolve(file))]);
      failing.set(file, message);
      return { ok: false, message };
    }
  }

  // Initial compilation.
  const startErrors: Array<{ file: string; message: string }> = [];
  for (const file of sourceFiles) {
    const result = await compile(file);
    if (!result.ok) {
      startErrors.push({ file, message: result.message });
      perFileCss.set(file, "");
    }
  }

  // The folders searched at the start, by real path: a watcher may report a file through a link the folder
  // was not given through (/var and /private/var on macOS), or the other way round.
  const trackedDirs = dirs.map(d => real(d));
  const inTrackedDir = (p: string): boolean => {
    const file = real(p);
    return trackedDirs.some(d => file.startsWith(d.endsWith(sep) ? d : d + sep));
  };

  const combineCss = () =>
    sourceFiles.map((f) => perFileCss.get(f) ?? "").join("\n");

  return {
    get css() {
      return combineCss();
    },
    startErrors,

    gone() {
      // The stylesheets, and the partials under a tracked folder that one loads: removing a partial recompiles those.
      const partials = [...reverseDeps].filter(([p, by]) => by.size > 0 && !existsSync(p) && inTrackedDir(p)).map(([p]) => p);
      return [...sourceFiles.filter(f => !existsSync(f)), ...partials];
    },

    async update(changedFile: string, o: { added?: boolean } = {}) {
      const abs = resolve(changedFile);
      const filesToRecompile = new Set<string>();

      // A removed file: a tracked non-partial leaves the sources, with its CSS and the edges it had. Those
      // that loaded it still recompile below, and fail with their own error.
      if (!existsSync(abs) && perFileCss.has(abs)) {
        perFileCss.delete(abs);
        sourceFiles.splice(sourceFiles.indexOf(abs), 1);
        removeDeps(abs);
        goodDeps.delete(abs);
        failing.delete(abs);
      }

      // A stylesheet created after the start, under a tracked folder: tracked from its first save, as the start
      // would have found it, so its error and its CSS come back like any other's. Kept last in the order.
      if (!perFileCss.has(abs) && existsSync(abs) && isStylesheet(abs) && inTrackedDir(abs)) {
        sourceFiles.push(abs);
        perFileCss.set(abs, "");
      }

      // If the changed file is a tracked non-partial, recompile it directly.
      if (perFileCss.has(abs)) filesToRecompile.add(abs);

      // Collect all non-partial files that depend on the changed file (handles partials).
      const dependents = reverseDeps.get(real(abs));
      if (dependents) {
        for (const dep of dependents) filesToRecompile.add(dep);
      }

      const recompiledFiles: string[] = [];
      const errors: Array<{ file: string; message: string }> = [];
      for (const file of filesToRecompile) {
        const result = await compile(file);
        // A failure is passed up, not printed: the caller says it, in the terminal and on the Console. Logging alone
        // meant the caller saw a successful update with one file quietly missing.
        if (result.ok) recompiledFiles.push(file);
        else errors.push({ file, message: result.message });
      }

      // A new file may be the one a failing stylesheet couldn't find: its error doesn't name it, so no edge leads
      // here. Each failing stylesheet the save didn't recompile is tried again, kept apart from the save's result.
      const retried: { fixed: string[]; failing: Array<{ file: string; message: string }> } = { fixed: [], failing: [] };
      if (o.added && existsSync(abs)) {
        for (const file of [...failing.keys()].filter(f => !filesToRecompile.has(f) && existsSync(f))) {
          const result = await compile(file);
          if (result.ok) retried.fixed.push(file);
          else retried.failing.push({ file, message: result.message });
        }
      }

      return { css: combineCss(), recompiledFiles, errors, retried };
    },
  };
}

// ---- Script compilation (for requireScript in dev-server) ----

/**
 * Compile a TypeScript/JavaScript entry point to an ESM browser bundle. esbuild heads each module's code
 * with a comment naming its file, relative to the working directory: from the entry's own folder, so the
 * output reads `// toggle.ts` from any checkout or working directory and names no folder of the machine.
 */
export async function compileScriptFile(entryPoint: string, kind: "module" | "classic" = "module"): Promise<string> {
  const result = await esbuildBuild({
    absWorkingDir: dirname(resolve(entryPoint)),
    entryPoints: [entryPoint],
    // A classic script (#358) is the file's own code, transpiled and nothing else: no bundle and no wrapper, so its
    // top-level names stay on window, as on a classic page. Never strict: the project's tsconfig (strict,
    // alwaysStrict) is for its modules, and "use strict" would break the very scripts this is for.
    ...(kind === "classic"
      ? { bundle: false, tsconfigRaw: { compilerOptions: { strict: false, alwaysStrict: false } } }
      : { bundle: true, format: "esm" as const }),
    platform: "browser",
    write: false,
    sourcemap: false,
  });
  if (kind === "classic") {
    // A classic <script> can't hold an import or an export statement: said with the file, not as a SyntaxError in the
    // browser. esbuild keeps each as written, at the start of a line (a dynamic import() is allowed and isn't one).
    const text = result.outputFiles[0].text;
    const imports = [...text.matchAll(/^import\s(?:[^;]*?\sfrom\s)?["']([^"']+)["']/gm)].map(m => m[1]!);
    const exports = /^export\s/m.test(text);
    if (imports.length || exports) {
      const what = imports.length ? `imports ${imports.map(p => `"${p}"`).join(", ")}` : "exports";
      throw new Error(`${basename(entryPoint)} is loaded as a classic script, which can't import or export, and it ${what}: `
        + `load it as a module, or keep it to the script's own code`);
    }
  }
  return result.outputFiles[0].text;
}

export {
  SHARP_VERSION, SharpUnavailableError, loadSharp, imageVariantKey, imageVariantKeyFromSourceHash, imageSourceHash,
  imageSize, encodeWebp, createImageCache,
  type SharpModule, type ImageEncoding, type ImageCache,
} from "./images.js";
export { imageInfo, svgSize, type ImageInfo, type RasterFormat } from "./image-info.js";
export { createImageIndexer, type ImageIndex, type ImageIndexEntry, type ImageIndexFile, type ImageIndexer } from "./image-index.js";
