// `node:path` for Pattern Dump's own code: the same functions, and every path they return uses `/`, on every
// platform (paths.ts says why). Import from here, never from `node:path`, so no `\` is made inside PD.
//
// On Linux and macOS these are `node:path`'s own functions. On Windows, `join`, `dirname`, `basename`, `extname`
// and `sep` are `path.posix`'s; `resolve`, `relative`, `isAbsolute` and `normalize` need to know the drive
// (`path.posix.resolve("C:/a")` treats it as relative), so they do the platform's work and give the result back in
// POSIX form.
//
// The other places a path comes from the platform are here too, converted the same way: a file URL
// (`fileURLToPath`), the working folder (`cwd`), and a link's target (`realpath`, `realpathSync`). Sass's reports
// and the file watcher's events are converted where they arrive.
//
// Node only: a separate entry (`@pattern-dump/contracts/path`), so the browser bundles never import `node:path`.

import { realpathSync as nodeRealpathSync } from "node:fs";
import { realpath as nodeRealpath } from "node:fs/promises";
import nodePath from "node:path";
import { fileURLToPath as nodeFileURLToPath } from "node:url";
import { toPosix as slashes } from "./paths.js";

/** A path from the platform in POSIX form: on Windows its `\` become `/`; elsewhere it is one already, and a `\` is
 *  part of a file's name, so it stays. */
export const toPosix: (path: string) => string = process.platform === "win32" ? slashes : p => p;

/** An absolute path as a message for people names it: in the platform's own form, so `C:\a\b` on Windows. Only for text
 *  someone reads in a terminal or an error; ids, URLs, JSON and everything PD compares or stores keep `/`. */
export const nativePath: (path: string) => string = process.platform === "win32" ? path => path.replace(/\//g, "\\") : path => path;

const native = nodePath;
const p = nodePath.posix;

// What these are given is converted too, on Windows: a path that came past an entry point in the platform's form
// (`C:\a\b.hbs`) would otherwise be one name to `path.posix`, whose `dirname` is then `.`.
const win = process.platform === "win32";
export const sep = "/";
export const delimiter = native.delimiter;
export const join: (...paths: string[]) => string = win ? (...paths) => p.join(...paths.map(toPosix)) : p.join;
export const dirname: (path: string) => string = win ? path => p.dirname(toPosix(path)) : p.dirname;
export const basename: (path: string, suffix?: string) => string = win ? (path, suffix) => p.basename(toPosix(path), suffix) : p.basename;
export const extname: (path: string) => string = win ? path => p.extname(toPosix(path)) : p.extname;
export const format = p.format;
export const parse = (path: string): nodePath.ParsedPath => p.parse(toPosix(path));
export const isAbsolute = (path: string): boolean => native.isAbsolute(path);
export const resolve = (...paths: string[]): string => toPosix(native.resolve(...paths));
export const relative = (from: string, to: string): string => toPosix(native.relative(from, to));
export const normalize = (path: string): string => toPosix(native.normalize(path));
export { posix, win32 } from "node:path";

/** `url.fileURLToPath`, in POSIX form. */
export const fileURLToPath = (url: string | URL): string => toPosix(nodeFileURLToPath(url));
/** `process.cwd()`, in POSIX form. */
export const cwd = (): string => toPosix(process.cwd());
/** `fs.promises.realpath`, in POSIX form. */
export const realpath = async (path: string): Promise<string> => toPosix(await nodeRealpath(path));
/** `fs.realpathSync`, and its `.native`, in POSIX form. */
export const realpathSync = Object.assign(
  (path: string): string => toPosix(nodeRealpathSync(path)),
  { native: (path: string): string => toPosix(nodeRealpathSync.native(path)) },
);
