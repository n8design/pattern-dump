// What changed between the config the server runs with and the config file as it is now. Only
// `site.globals` can be taken live (the values every page shares); any other difference needs a restart,
// since folders, packages, ports and the rest are read once at start.

import type { PatternDumpConfig } from "@pattern-dump/config";

export type ConfigChange =
  /** Nothing the server reads differs (a comment, whitespace, key order). */
  | "none"
  /** Only site.globals differs. */
  | "site"
  /** Something else differs, whether or not site.globals does too. */
  | "other";

/** A value as text with object keys sorted, so key order is not a difference. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v === null || typeof v !== "object" || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  }) ?? "undefined";
}

/** The config without site.globals. */
function withoutGlobals(config: PatternDumpConfig): unknown {
  if (!config.site) return config;
  const { globals: _globals, ...site } = config.site;
  return { ...config, site };
}

export function classifyConfigChange(running: PatternDumpConfig, next: PatternDumpConfig): ConfigChange {
  if (canonical(withoutGlobals(running)) !== canonical(withoutGlobals(next))) return "other";
  return canonical(running.site?.globals) === canonical(next.site?.globals) ? "none" : "site";
}
