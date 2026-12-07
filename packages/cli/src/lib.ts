// The distributable's library entry — what a project's `pattern-dump.config.ts` imports:
//
//   import { defineConfig } from "pattern-dump";
//
// Only the config surface. Everything else the package contains is the `pd` binary.

export { defineConfig } from "@pattern-dump/config";
// The config's types, by name: what 1.0 promises (#231). `export type *` would also declare the config package's own
// functions and constants (validateConfig, ConfigError, …), which no project can use and which a later release
// could then not rename. pack.mjs copies this list into the published index.d.ts.
export type {
  AssetsConfig, FeedPath, ImageSettings, PackageReference, PatternDumpConfig, PatternDumpConfigInput,
  ShellBrandConfig, ShellConfig, SiteAuthor, SiteCategory, SiteChecks, SiteConfig, SiteDates, SiteFeeds, SiteKiosk,
  SiteKioskSection, SiteMount, SiteNavEntry, SiteOrganization, SitePage, SiteTag, SiteTermPages, SkippableCheck,
  StylesConfig, SwatchSlots, SymbolsConfig, ThemeSwitch, ThemesConfig
} from "@pattern-dump/config";
// The answers of the machine-readable output, by type (PUBLIC-API, decision 2): `pd graph --json`, `pd describe`,
// `pd affected`, the MCP tools `components` and `checks`, and `pd audit --format json`. pack.mjs copies this list too.
export type {
  AffectedAnswer, AuditRollup, ChecksAnswer, ComponentsAnswer, DescribeAnswer, ProjectGraphJson
} from "@pattern-dump/contracts";
