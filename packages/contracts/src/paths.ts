// Paths inside Pattern Dump are POSIX: forward slashes on every platform. A path from the platform (a folder
// listing, a file watcher, a compiler's report) is converted with `toPosix` where it enters, once; from there
// on, code joins and splits it with `node:path`'s `posix` functions only. Ids, addresses, cache keys and
// output paths are built from these paths, so none of them can carry a `\`.
//
// An absolute Windows path keeps its drive: `C:\proj\a.hbs` becomes `C:/proj/a.hbs`, which Node's file
// functions accept as it is. `path.posix.isAbsolute` doesn't know a drive letter, so ask `isAbsolutePath`.
//
// No Node import: the browser bundles import the contracts too.

/** `p` with every `\` turned into `/`. A path that has none comes back unchanged. */
export function toPosix(p: string): string {
  return p.includes("\\") ? p.replaceAll("\\", "/") : p;
}

/** Whether `p` is absolute: `/…`, or a Windows drive (`C:/…`) or share (`//server/…`) in POSIX form. */
export function isAbsolutePath(p: string): boolean {
  return p.startsWith("/") || /^[A-Za-z]:\//.test(p);
}
