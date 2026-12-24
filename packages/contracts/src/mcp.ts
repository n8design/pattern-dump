// The MCP server's contract: the protocol version it speaks, its tools by name, and the answers of the two tools that
// have no command-line twin elsewhere (components, checks). The other tools' answers are graph.ts's.

import type { ComponentRole, GraphOrigin, GRAPH_VERSION } from "./graph";
import type { ThemeScheme } from "./index";
import type { AuditRollup, DiagnosticOccurrence, RenderOutcome } from "./dev-protocol";

/**
 * The one MCP protocol revision the server speaks, pinned: it answers `initialize` with it whatever a client asks
 * for, and a request whose `MCP-Protocol-Version` header names another is refused. Named in the docs; changed only
 * with a release note.
 */
export const MCP_PROTOCOL_VERSION = "2025-11-25";

/** The server's name in `initialize`, as a client shows it. */
export const MCP_SERVER_NAME = "pattern-dump";

/** The tools, by name: words from the docs (contract, usage, ownership, blast radius), and affected. Part of 1.0's
 *  stable surface. */
export const MCP_TOOL_NAMES = ["components", "contract", "usage", "blast_radius", "ownership", "affected", "checks", "tokens"] as const;
export type McpToolName = typeof MCP_TOOL_NAMES[number];

/** `components`: every component, with what it is, where it comes from, its variants, and whether the workbench hides
 *  it (private). */
export interface ComponentsAnswer {
  version: typeof GRAPH_VERSION;
  components: Array<{ id: string; role: ComponentRole; origin: GraphOrigin; variants: string[]; private: boolean }>;
}

/**
 * `checks`: the latest results of the corpus audit, never a new audit run by the tool. `from`: "workbench" when the
 * running pd dev has audited (its Audit tab, or /api/audit), "last-audit" for the results a pd audit or an earlier
 * pd dev saved, null when there are none (then `note` says how to get them). For one component, its findings; for the
 * project, the audit's summary and its rules.
 */
export interface ChecksAnswer {
  version: typeof GRAPH_VERSION;
  from: "workbench" | "last-audit" | null;
  note?: string;
  id?: string;
  render?: RenderOutcome;
  findings?: Array<Pick<DiagnosticOccurrence, "engine" | "ruleId" | "severity" | "message">>;
  summary?: Pick<AuditRollup, "headline" | "totals" | "rulesByBlast">;
  /** The built-in helpers the project's helper modules replace, as pd dev has them loaded now (not from the audit):
   *  the helper, the module that replaces it, and the name that still calls Pattern Dump's (`pd-getId`). Left out
   *  when there are none (#415). */
  replacedHelpers?: Array<{ name: string; file: string; builtIn: string }>;
}

/**
 * `tokens` (and GET /api/tokens): the design tokens, the custom properties the document base layer and the themes
 * declare on `:root` / `html` (a theme on its own `[data-theme=name]` too), each with what the project's DTCG file
 * (`design.tokens.json`) says of it and its value in each theme. CSS is the source of the values; the file adds the
 * description, the type and deprecation. Sorted by name.
 */
export interface TokensAnswer {
  version: typeof GRAPH_VERSION;
  /** The themes, in the picker's order; `scheme` as the theme declares it, null for a brand theme; `title` its name
   *  for people (themes.titles), when one is set. Empty without themes. */
  themes: Array<{ name: string; scheme: ThemeScheme | null; title?: string }>;
  tokens: TokenEntry[];
}

export interface TokenEntry {
  /** The custom property, `--color-border`. */
  name: string;
  /** Its path in the DTCG file (`color.border`), or null when the file doesn't describe it. */
  path: string | null;
  /** Where it comes from: the project, or the pattern package whose base layer or theme declares it. */
  origin: GraphOrigin;
  /** The DTCG `$type`, its group's when it has none of its own; null without one. */
  type: string | null;
  /** The DTCG `$description`: when to use it. Null: undescribed (TOKEN_UNDESCRIBED). */
  description: string | null;
  /** The DTCG `$deprecated`: true, or the reason as a string; false when not deprecated. */
  deprecated: boolean | string;
  /** Its value per theme and scheme, as a current browser resolves it, `var()` followed: a System theme has a light
   *  and a dark row, a Light, Dark or brand theme one; without themes, `theme` is null and there is a row per scheme.
   *  A value that can't be resolved is null, with `problem` saying why: reported, not guessed. */
  values: Array<{ theme: string | null; scheme: "light" | "dark"; value: string | null; problem?: string }>;
  /** Every declaration of it, base layer and themes: the file and line it was written at, relative to the project's
   *  root (a package's under node_modules), its rule's selector, and the value as compiled. */
  declared: Array<{ file: string; line: number; selector: string; value: string }>;
  /** The components whose stylesheets read it, through the classes their templates write, sorted. */
  usedBy: string[];
  /** The base styles that read it in a rule of no class (`body`, `a`, `h1`, `:root`): each stylesheet that belongs
   *  to no component, with the rule's selector, sorted by file, then selector. Themes are not listed. */
  usedByBase: Array<{ file: string; selector: string }>;
}
