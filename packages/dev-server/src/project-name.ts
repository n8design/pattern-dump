// The name the workbench keeps its browser settings under (ShellRuntime.project): the project's package.json name,
// else its folder's name. The same in pd dev and in pd build, and on every machine, so a deployed build keeps the
// settings its visitors made; two projects served from one address (pd dev on one port, in turn) keep their own.
import { readFileSync } from "node:fs";
import { basename, join, resolve } from "@pattern-dump/contracts/path";

export function projectName(root: string): string {
  try {
    const name = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { name?: unknown }).name;
    if (typeof name === "string" && name.trim() !== "") return name.trim();
  } catch { /* no package.json, or not JSON: the folder's name */ }
  return basename(resolve(root));
}
