// How Pattern Dump names itself in what it writes (the config's `generator`): `<meta name="generator">` on the site's
// pages and the workbench, and the feeds' `<generator>`. "version" names it with its version, "name" without, false
// not at all.
import type { GeneratorSetting } from "@pattern-dump/config";
import { escapeAttr } from "./http-utils.js";

/** Pattern Dump's website: the feeds' generator `uri`, and where the workbench's credit links to. */
export const PD_HOME = "https://pattern-dump.design/";
export const PD_NAME = "Pattern Dump";

/** Pattern Dump, with its version unless the setting is "name"; null for false. */
export interface Generator { name: string; version?: string }

export function generatorOf(setting: GeneratorSetting | undefined, version: string): Generator | null {
  if (setting === false) return null;
  return setting === "name" ? { name: PD_NAME } : { name: PD_NAME, version };
}

/** "Pattern Dump 1.2.0", or "Pattern Dump" without a version. */
export function generatorText(g: Generator): string {
  return g.version ? `${g.name} ${g.version}` : g.name;
}

/** The `<meta name="generator">` tag, or "" for none. */
export function generatorMeta(g: Generator | null): string {
  return g ? `<meta name="generator" content="${escapeAttr(generatorText(g))}">` : "";
}

/** Whether head markup has a generator tag of its own: the site's then stays the only one. */
export function hasGeneratorMeta(html: string): boolean {
  return /<meta\b[^>]*\bname\s*=\s*["']?generator["'\s/>]/i.test(html);
}
