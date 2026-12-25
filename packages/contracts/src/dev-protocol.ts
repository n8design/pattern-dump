// @pattern-dump/contracts — dev-server ↔ dev-ui protocol
//
// M4 task 0. The single seam between the `dev-server` package (serves) and the
// `apps/dev-ui` app (consumes). dev-ui depends on NOTHING at build time; its only
// contact with the rest of the system is the types below, over HTTP (data API) and
// a socket (HMR). Neither side imports the other's internals.
//
// KISS: this is the alpha surface. It carries what the M4 shell needs and no more.
// Live controls (schema-driven) and the real component graph are later milestones —
// the placeholders below are deliberately thin.

// ─────────────────────────────────────────────────────────────────────────────
// Shared vocabulary
// ─────────────────────────────────────────────────────────────────────────────

/** A component's canonical identity: its path relative to `patterns/`. e.g. "atoms/button". */
export type ComponentId = string;

/** Top-level atomic category — the first path segment. */
export type Category = string; // "atoms" | "molecules" | … — derived, not enumerated here

/**
 * A component's lifecycle, from `status:` in its `.md` (`draft` when absent or not one of these):
 *  - "draft":      being worked on (the default)
 *  - "stable":     ready to use
 *  - "deprecated": still shipped and rendered, with a replacement (`deprecated-use`)
 *  - "removed":    no longer shipped, still documented until someone deletes it; names its replacement the same way
 * Pattern Lab's `state:` is read into it when `status:` is absent: `inprogress` and `inreview` are "draft",
 * `complete` is "stable".
 */
export type ComponentStatus = "draft" | "stable" | "deprecated" | "removed";

/** Every status, in lifecycle order. */
export const COMPONENT_STATUSES: readonly ComponentStatus[] = ["draft", "stable", "deprecated", "removed"];

/**
 * Preview layout mode (M4.2). How the component sits in the stage. The preview document is the same
 * in both — the markup directly in <body>, no wrapper — only the frame around it differs:
 *  - "centered": the frame is sized to what the content needs (pd-width, measured at the full width
 *                available) and to its height (pd-height), and the stage centres it (atoms/molecules/organisms)
 *  - "full":     the frame fills the stage width AND height, top-aligned (pages, templates and layouts,
 *                with or without an ordering prefix: `05-pages` counts)
 * This is the RESOLVED mode, most specific wins: category default, category index.md `preview:`, the
 * schema's `x-pd-preview`, the component's own .md `preview:`. The shell renders it directly without
 * re-deriving precedence; its toolbar can flip it for the current view (`?layout=`), which stores nothing.
 */
export type LayoutMode = "centered" | "full";

/** A named data set applied over defaults — a state or a documentation example. */
export interface VariantRef {
  /** The `~variant` token, e.g. "secondary", "disabled". Absent = component defaults. */
  name: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Data API  (dev-server → dev-ui, request/response over HTTP)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/tree   (M4.3 — recursive)
 * The sidebar navigation tree: a recursive hierarchy reflecting REAL folder depth
 * (category → intermediate group folders → components), e.g. atoms/input/text-input.
 *
 * Sibling order, at every level including the roots — alphabetical unless the docs override it:
 *  1. the parent folder's `index.md` `order:` LIST of child names (`patterns/index.md` for roots)
 *     puts the listed children first, in list order; unknown names are ignored;
 *  2. otherwise a child's own numeric `order:` WEIGHT (a component's `.md`, a group's `index.md`)
 *     sorts ascending, weighted before unweighted;
 *  3. then alphabetical by path segment, numeric-aware (`item2` before `item10`).
 * Only the leading `---` frontmatter block is read. The client renders this order as served.
 */
export interface ComponentTree {
  /** Top-level nodes (atoms, molecules, …), in the sibling order above. */
  roots: TreeNode[];
}

/**
 * One uniform node for every position in the tree. Three real cases fall out of one shape:
 *  - group folder            — kind "group", has children, no component of its own (e.g. "atoms/input")
 *  - leaf component          — kind "component", no children (e.g. "atoms/button")
 *  - component with children — kind "component" + children (e.g. "molecules/field" owning "field/input")
 * Depth is unrestricted; nesting is informational lineage, not an addressing boundary.
 */
export interface TreeNode {
  /** Full path under patterns/ — folder or component:
   *  "atoms" | "atoms/input" | "atoms/input/text-input". */
  path: string;
  /** Display title from frontmatter. Without one, a component falls back to its last path segment
   *  as-is; a group folder to that segment made readable ("quick-links" → "Quick links"). */
  title: string;
  /** "group" = folder with no component of its own; "component" = renderable (may also have children). */
  kind: "group" | "component";
  /** Present when kind === "component". "draft" also when the .md sets none: `statusSet` tells the two apart. */
  status?: ComponentStatus;
  /** Present when kind === "component": whether its .md sets a status (`status:`, or Pattern Lab's `state:`). Without
   *  one, `status` reads "draft" and the component has no status (#360). Reading `status` as null then is a 2.0
   *  candidate. */
  statusSet?: boolean;
  /** Resolved layout mode; present when kind === "component". */
  layout?: LayoutMode;
  /** As marked in the node's own `.md` or `index.md` (Pattern Lab's `hidden: true` reads as "private"). Whether
   *  the node counts as private, with what is above it, is isPrivateNode's answer. */
  visibility?: "public" | "private";
  /** The pattern package (npm name) this component comes from; absent for the project's own. Present
   *  only on component nodes — a group's source follows from its components. */
  source?: string;
  /** Has an overview page? TRUE for a group/category folder with ≥1 public component anywhere
   *  beneath it — `index.md` is optional. Suppressed by `overviews: false` in config (all folders)
   *  or `overview: false` in the folder's `index.md` (that folder). FALSE for component nodes
   *  (M4.3) — a component's "all variants" gallery is M4.4, a separate concept. */
  hasOverview: boolean;
  /** Sub-folders / sub-components; absent or empty for a leaf. */
  children?: TreeNode[];
}

/**
 * "Is this private?", the one answer for the tree, the folder galleries, the workbench, the MCP and the site.
 *  - A node marked `visibility: private` (a folder's `index.md`, a component's `.md`) is private, and so is
 *    everything beneath it: the contents of a private folder and the sub-components of a private component.
 *  - A group whose every descendant is private counts as private (an empty parent is hidden with its contents).
 *  - A public component with private sub-components stays public.
 * `inPrivate` says the node sits beneath a private node; privateComponentIds works that out over a whole tree.
 */
export function isPrivateNode(node: TreeNode, inPrivate = false): boolean {
  if (inPrivate || node.visibility === "private") return true;
  if (node.kind === "component") return false;
  const children = node.children ?? [];
  return children.length > 0 && children.every(c => isPrivateNode(c));
}

/** The ids of every private component in `nodes` and beneath them (isPrivateNode). `inPrivate`: the nodes sit
 *  beneath a private node. */
export function privateComponentIds(nodes: readonly TreeNode[], inPrivate = false): Set<ComponentId> {
  const out = new Set<ComponentId>();
  const walk = (list: readonly TreeNode[], inside: boolean): void => {
    for (const n of list) {
      const hidden = inside || n.visibility === "private";
      if (n.kind === "component" && hidden) out.add(n.path);
      walk(n.children ?? [], hidden);
    }
  };
  walk(nodes, inPrivate);
  return out;
}

// ---- Diagnostics (M4.9) ----

export type DiagnosticSeverity = "error" | "warning" | "info";

// Every kind here has a producer (diagnostic-kinds.spec.ts): a kind nothing produces would freeze a name with no
// meaning. Adding one later is additive (#247).
export type DiagnosticKind =
  | "RENDER_ERROR"       // template compile / render failure
  | "UNFILLED_REQUIRED"  // M2 schema guard — required key absent in merged data
  | "SHAPE_MISMATCH"     // M2 schema guard — merged data fails the schema shape
  | "HTML_INVALID"       // fragment-scoped HTML content-model violation (M4.9 finalise)
  | "A11Y"               // an axe-core finding in the rendered preview (@pattern-dump/a11y)
  | "HANDLE_COLLISION"   // M6: component quarantined — handle held by incumbent; rename to resolve
  | "DATA_INVALID"       // a component or variant .json that does not parse; its data was not used
  | "SCHEMA_INVALID"     // a schema misuses a schema extension (x-pd-card, x-pd-component, x-pd-content, contentMediaType),
                         // names an unknown x-pd- key, or its template outputs a non-markdown value unescaped;
                         // or a property, at any depth, is named like a registered helper
  | "HELPER_SHADOW"      // a warning: the template's bare {{name}} calls a registered helper, so the data field of that
                         // name (at any depth) is never read there
  | "BARE_ID"            // a warning: a bare {{id}} whose context has no `id` field, so it gives "…-object-object"
                         // (a bare {{id}} reads that field when there is one)
  | "STYLE_BORROWED"     // info: the template uses a class another component owns, without including that component,
                         // so that component's stylesheet is linked too (one per borrowed owner)
  | "PROPERTY_UNDECLARED" // a warning: a rule for a class the template writes reads a custom property without a
                         // fallback that no stylesheet or theme PD reads declares, and styles.allowProperties doesn't
                         // list (one per property)
  | "INLINE_STYLE"       // a warning: a style attribute in the template sets something other than custom properties
                         // (one per attribute, naming its declarations); custom properties alone are the component's API
  | "CLOSED_DIALOG"      // info: the render is closed <dialog>s only, so its preview shows nothing; the data can open it
  | "WORKBENCH_MARKER"   // an error: in the .md, a <!-- pd:workbench --> or <!-- /pd:workbench --> line without its pair,
                         // or one part opened inside another (#286); pd build stops on it, with its file and line
  | "FRONTMATTER_INVALID" // an error: the .md's front matter is never closed, so it has no body to show (#304); pd build
                         // stops on it, with its file and line
  | "STATUS_UNKNOWN"     // a warning: the .md's status: is none of draft, stable, deprecated and removed, so the workbench
                         // reads it as draft and a site shows none (#312); pd build says it, with its file and line
  | "LINK_UNRESOLVED"    // a warning: with compat, a Pattern Lab `link.<handle>` path (in the template or the data) names
                         // no pattern, so it gives nothing (#357)
  | "FRONTMATTER_UNREAD"; // info: a key in the .md's front matter that Pattern Dump doesn't read (#359), at its line: the
                         // likely key for a near miss, where Pattern Lab's information goes for one of its keys; pd audit
                         // lists it outside the defect count

/** Fields every diagnostic carries, whichever engine produced it. */
interface DiagnosticBase {
  severity: DiagnosticSeverity;
  message: string;
  /** Rule id within the engine (e.g. html-validate "element-permitted-content"). A11yDiagnostic
   *  sets this to the axe rule id; html-validate sets it to the failing rule; absent for kinds that
   *  have no finer rule than their `kind` (RENDER_ERROR, HANDLE_COLLISION, schema kinds). */
  ruleId?: string;
  /** JSON Schema / data pointer, e.g. "#/properties/label" — schema kinds only. */
  path?: string;
  /** Source-file position — RENDER_ERROR and DATA_INVALID, best-effort. `file` is never an absolute
   *  path: relative to the project root for the project's own files (`src/patterns/atoms/x/x.json`),
   *  `<package name>/<path in the package>` for a pattern package's (`@acme/ds/patterns/atoms/x/x.json`).
   *  Output built anywhere names a file the same way, and names no folder of the machine it ran on. */
  location?: { file?: string; line?: number; column?: number };
}

/** A finding from any engine other than axe. */
export interface GeneralDiagnostic extends DiagnosticBase {
  kind: Exclude<DiagnosticKind, "A11Y">;
  source: "render" | "schema" | "html" | "cascade" | "highlight" | "discovery";
}

/** Per-node axe-core finding. One diagnostic per failing DOM node. */
export interface A11yDiagnostic extends DiagnosticBase {
  kind: "A11Y";
  source: "axe";
  // severity mapped from axe impact, message = failureSummary
  ruleId: string;     // axe violation id, e.g. "color-contrast"
  target: string;     // CSS selector of the failing node (node.target.join(" > "))
  nodeHtml: string;   // the failing HTML snippet (node.html)
  help: string;       // short fix label (violation.help)
  helpUrl: string;    // Deque rule docs (violation.helpUrl)
  /** Populated only when ruleId === "color-contrast". Source: nodes[n].any[0].data. */
  contrast?: { fg: string; bg: string; ratio: number; expected: number };
  /** True when sourced from axe's `incomplete` array — axe could not confirm pass/fail.
   *  Absent/false = confirmed violation. Confirmed and needs-review are distinct certainty levels. */
  needsReview?: boolean;
}

/**
 * Any diagnostic — a union discriminated on `kind` (and equivalently `source`): checking
 * `d.kind === "A11Y"` narrows to A11yDiagnostic, so consumers never cast to reach axe fields.
 */
export type Diagnostic = GeneralDiagnostic | A11yDiagnostic;

// ---- Diagnostics graph ----
// A project-wide, always-derived artifact of every static, machine-detectable defect in a design
// system under PD — the inverse of the per-component `ComponentDetail.diagnostics` panel. It is a
// bipartite graph (rule nodes ↔ component nodes, edges = occurrences). The flat list, rule×count,
// per-component and per-engine tables are all VIEWS over `occurrences` — storage is the graph, never
// a flat list reconstructed into one. Component nodes key on the discovery id — the SAME id
// composition (`uses`) and style (`styleUses`/`styleModules`) use — so the three graphs converge
// later by merge, not a rewrite.

/** The detection engine that produced a finding — a DISTINCT dimension from the rule id. Roll-up by
 *  engine ("all axe", "all html-validation") is a field filter on this, never a string-prefix match. */
export type DiagnosticEngine = "axe" | "html-validate" | "schema" | "render" | "discovery";

/** Provenance tag. `SUBJECT-DEBT` = a real defect in the system under test (the common case; the
 *  subject owns its templates). `PD-GAP` = PD's own detector/pipeline is at fault, not the subject.
 *  Default is always SUBJECT-DEBT; PD-GAP is applied only via an explicit allowlist, never inferred
 *  from a diagnostic kind (a RENDER_ERROR is the subject's template debt by default). */
export type DiagnosticTag = "SUBJECT-DEBT" | "PD-GAP";

/** A component's render outcome — metadata on the node, NEVER itself a defect occurrence. A component
 *  that renders empty for want of project data (data-masked) or a base synthesized from variants is
 *  legitimately `blank`; blank annotates findings (populated rules aren't over-claimed on empty
 *  output) but is not counted as a defect. `error` = the template threw (a real defect, also emitted
 *  as a RENDER_ERROR occurrence). */
export type RenderOutcome = "ok" | "blank" | "error";

/** A rule node. `engine` and `ruleId` are two DISTINCT dimensions, never concatenated into one id. */
export interface RuleNode {
  engine: DiagnosticEngine;
  ruleId: string;
  /** Optional composed label for display only (e.g. "axe:color-contrast"). Not an identity. */
  displayKey?: string;
}

/** A component node — keyed on the discovery id (`collapseComponentId` form). */
export interface DiagnosticComponentNode {
  id: ComponentId;
  render: RenderOutcome;
}

/** An occurrence edge: this rule fired on this component. References the rule by the (engine, ruleId)
 *  pair — the same two distinct dimensions, not a concatenated node id. */
export interface DiagnosticOccurrence {
  engine: DiagnosticEngine;
  ruleId: string;
  component: ComponentId;
  severity: DiagnosticSeverity;
  message: string;
  /** DOM path of the failing node, when the engine provides one (axe target / html-validate selector). */
  domPath?: string;
  tag: DiagnosticTag;
}

/** The project-wide diagnostics graph. Storage IS the graph; all tables are views over `occurrences`. */
export interface DiagnosticsGraph {
  rules: RuleNode[];
  components: DiagnosticComponentNode[];
  occurrences: DiagnosticOccurrence[];
  /** ISO timestamp stamped by the caller after the pure build returns (build has no clock access). */
  generatedAt?: string;
  /** The subject's commit SHA when it has one (pinned in the report). */
  subjectSha?: string;
}

// ---- Audit rollup (the `pd audit` view model — shared by the CLI report renderers AND the
//      Phase-2 workbench audit facet). Lives here, not in dev-server, so both sides of the
//      browser/server seam render from ONE builder (`buildAuditRollup`) — a tool whose thesis is
//      "derived views can't go stale" cannot have two implementations of its own rollup. ----

/** One line of the audit scope: a named area and what it means. */
export interface AuditScopeItem {
  name: string;
  detail: string;
}

/** What the corpus audit checks and what it deliberately leaves out. Carried with every audit result
 *  (every `pd audit` format and the workbench's Audit tab), because a defect count is only meaningful
 *  next to its limits. Data, not formatted text: each renderer (Markdown, plain text, JSON, the
 *  workbench's DOM) formats it for its own medium. */
export interface AuditScope {
  covered: AuditScopeItem[];
  notCovered: AuditScopeItem[];
  /** The closing statement on what zero findings means. */
  note: string;
}

export const AUDIT_SCOPE: AuditScope = {
  covered: [
    { name: "HTML content model", detail: "invalid nesting and content that isn't permitted where it appears (html-validate)." },
    { name: "Structural accessibility", detail: "labels, accessible names, ARIA attributes, roles and image alternatives (the axe-core rules that don't need layout)." },
    { name: "Inline styles", detail: "a `style` attribute in a template that sets anything other than custom properties (INLINE_STYLE). Setting custom properties inline is the component's API and fine." },
    { name: "Schema", detail: "missing required fields and values of the wrong type, checked against each component's `<name>.schema.json`." },
    { name: "Discovery", detail: "a component left out of the tree by a handle collision, reported as a HANDLE_COLLISION defect naming the handle and the component that keeps it." },
    { name: "Render outcome", detail: "whether each component rendered, rendered empty or failed. It is reported with the component, not counted as a defect." },
  ],
  notCovered: [
    { name: "Checks that need a rendered page", detail: "colour contrast, focusable content hidden with aria-hidden, and duplicate ids referenced by ARIA. They need real browser layout; the Console's Diagnostics tab runs them for the component on screen." },
    { name: "Interaction", detail: "focus traps, keyboard flow and Escape handling. The audit looks at a single static render." },
    { name: "Structure", detail: "unused components, shared bases and near-duplicate copies. The Relationships tab and `pd export` cover those." },
    { name: "Components that need data", detail: "a component that renders empty without data can't show the problems it would have with data. Its findings carry the render outcome." },
  ],
  note: "No findings means no static, machine-detectable defects, not that a component is fully accessible or correct.",
};

/** Per-rule roll-up: blast radius (distinct components) primary, occurrences secondary. */
export interface AuditRuleRollup {
  engine: string; ruleId: string; components: number; occurrences: number; tags: string[];
}
export interface AuditComponentRollup {
  id: string; render: RenderOutcome;
  occurrences: Array<{ engine: string; ruleId: string; tag: DiagnosticTag; message: string; domPath?: string }>;
}
/** The `pd audit` report as structured data — the single rollup every output format serializes.
 *  All roll-ups (headline numbers, rule blast-radius table, per-component list) are computed ONCE in
 *  `buildAuditRollup`; `md`/`text`/`json` (and the workbench facet) are renderers over this object,
 *  never independent string builders. A CI consumer reading the `json` gets `scope` (what the audit covers)
 *  and `headline` alongside the count, never a bare number. */
/** The style couplings of the audited components, from the project graph: beside the findings, never a defect, never
 *  in the defect count. `borrowed`: a template writes a class another component's stylesheet owns, without
 *  including that component (so its stylesheet is linked too: STYLE_BORROWED). `couplings`: a component's stylesheet
 *  styles another component's class in context (a rename of that class breaks it). `undeclared`: a custom property a
 *  component reads without a fallback that no stylesheet or theme declares and styles.allowProperties doesn't list
 *  (PROPERTY_UNDECLARED), with the rules that read it so; a warning, with its own total in the report, never in the
 *  defect count (the audit's findings are CSS-invariant, and this is CSS). Sorted by component. */
export interface AuditStyle {
  borrowed: Array<{ component: ComponentId; owner: ComponentId; classes: string[] }>;
  couplings: Array<{ from: ComponentId } & StyleCoupling>;
  undeclared: Array<{ component: ComponentId; property: string; selectors: string[] }>;
}

/** The token codes (TokensAnswer in mcp.ts): a token the DTCG file doesn't describe, a `$value` that differs from the
 *  CSS value in the default theme (CSS wins), and a DTCG entry no custom property matches. */
export const TOKEN_FINDING_CODES = ["TOKEN_UNDESCRIBED", "TOKEN_VALUE_MISMATCH", "TOKEN_UNDECLARED"] as const;
export type TokenFindingCode = typeof TOKEN_FINDING_CODES[number];

/** The project's design tokens beside the findings: warnings, never a defect, never in the defect count. The project's
 *  own tokens only: a pattern package's are its own audit's. `file`: the project's DTCG file, relative to the
 *  project's root, or null when there is none. Without one, the undescribed tokens are one note, not a finding each;
 *  `notes` also says when the file can't be read. Findings sorted by code, then token. */
export interface AuditTokens {
  tokens: number;
  file: string | null;
  findings: Array<{ code: TokenFindingCode; token: string; path?: string; message: string }>;
  notes: string[];
}

/**
 * The version of `pd audit --format json`. Raised for a change a reader must know about (a field removed or renamed,
 * or its meaning changed); an added field leaves it, and readers ignore what they don't know. GRAPH_VERSION's rule.
 */
export const AUDIT_JSON_VERSION = 1;

/** `pd audit --format json`: the rollup, with its version first. */
export type AuditJson = { version: typeof AUDIT_JSON_VERSION } & AuditRollup;

export interface AuditRollup {
  subjectSha?: string;
  /** The headline sentence, plain (no markdown emphasis); renderers wrap/position it. */
  headline: string;
  /** `components`: everything checked, variants included (its meaning since version 1); `variants`: how many of them
   *  are variants (`<component>~<variant>`), so the components alone are `components - variants`. */
  totals: { components: number; variants: number; affected: number; cleanPct: number; defects: number };
  renderOutcomes: { ok: number; blank: number; error: number };
  rulesByBlast: AuditRuleRollup[];
  perComponent: AuditComponentRollup[];
  /** What the audit covers and leaves out (AUDIT_SCOPE). Carried in every format. */
  scope: AuditScope;
  /** The style couplings, when the caller had the project graph (pd audit, the workbench's /api/audit). */
  style?: AuditStyle;
  /** The total of `style.undeclared`, with it: the properties declared nowhere and the components that read them.
   *  Its own number, never part of `totals`. */
  undeclaredTotals?: { properties: number; components: number };
  /** The project's design tokens and their findings, when the caller read them (pd audit, the workbench's /api/audit).
   *  Their count is their own, never part of `totals`. */
  tokens?: AuditTokens;
  /** With `compat` (a Pattern Lab engine): what relies on it (#417), the list to work through before switching it off. Left
   *  out without the setting. Never part of `totals`. */
  patternLab?: PatternLabAudit;
  /** Keys in the project's component and variant .md files that Pattern Dump doesn't read (#359), each at its file and
   *  line: notes, never part of `totals`. Left out when there are none. */
  unreadKeys?: AuditUnreadKey[];
  /** With site.xray: the components X-ray can't mark, as their root isn't one element (storefront/xray.ts). Left out
   *  when there are none, or without the setting. */
  xraySkipped?: AuditXraySkip[];
}

/** A component X-ray skips: its HTML has several root elements, or only text. */
export interface AuditXraySkip {
  component: string;
  /** Its template, as shown. */
  file: string;
  problem: "several-roots" | "text-only";
}

/** A front-matter key Pattern Dump doesn't read (FRONTMATTER_UNREAD), as pd audit lists it. */
export interface AuditUnreadKey {
  /** The file as shown (relative to the project, or `<package>/<path>` for a linked package's). */
  file: string;
  line: number;
  key: string;
  message: string;
}

/** What relies on Pattern Lab compatibility (#417). */
export interface PatternLabAudit {
  /** The config's `compat` value. */
  compat: "pattern-lab-handlebars" | "pattern-lab-mustache";
  /** Each place that relies on it; empty when nothing does. */
  places: PatternLabReliance[];
  /** Components and variants whose markup differs from one render to the next with the same data (a helper that
   *  makes a random id), so whether they rely on it couldn't be told. */
  unchecked: string[];
  /** How many components and variants were compared, `unchecked` among them (#423): what the count of places is out of. */
  previews: number;
}

/** One place that relies on Pattern Lab compatibility (#417): a component or variant whose render changes with one of
 *  the behaviours off. */
export interface PatternLabReliance {
  component: string;
  /** Which behaviour makes the difference: Mustache's name lookup, an include's data, the preview's body class,
   *  `link.` paths, the list merge. */
  behaviour: "lookup" | "includeData" | "bodyClass" | "links" | "mergeLists";
  /** The file to change, as diagnostics name files: the template for `lookup` and `includeData`, the data file that
   *  sets `bodyClass`, the component's (or variant's) data file for `mergeLists`. */
  file: string;
}


/** A variant's id is its component's id, `~` and the variant's name. */
export const isVariantId = (id: string): boolean => id.includes("~");

/** "86 components and 53 variants", or "51 components" when there are no variants. */
export function componentsAndVariants(components: number, variants: number): string {
  const c = `${components} ${components === 1 ? "component" : "components"}`;
  return variants === 0 ? c : `${c} and ${variants} ${variants === 1 ? "variant" : "variants"}`;
}

/** The audit's headline: what was checked first, then what the static checks found, so a zero never
 *  reads as if nothing was checked. "51 components checked: no static defects found." / "74 components checked: 20
 *  static defects in 18 of them." Variants are counted apart: "86 components and 53 variants checked: …". Never a
 *  bare "clean": the defects are named static. */
function auditHeadline(total: number, variants: number, defects: number, affected: number): string {
  const checked = `${componentsAndVariants(total - variants, variants)} checked`;
  return defects === 0
    ? `${checked}: no static defects found.`
    : total === 1
      ? `${checked}: ${defects} static ${defects === 1 ? "defect" : "defects"}.`
      : `${checked}: ${defects} static ${defects === 1 ? "defect" : "defects"} in ${affected} of them.`;
}

/** Build the structured rollup from the graph — the numbers exist as data here, not only as strings.
 *  PURE: same graph → same rollup, no I/O or clock. The one builder both the CLI report renderers and
 *  the workbench audit facet call. */
export function buildAuditRollup(graph: DiagnosticsGraph, opts: { subjectSha?: string; style?: AuditStyle; tokens?: AuditTokens; patternLab?: PatternLabAudit; unreadKeys?: AuditUnreadKey[]; xraySkipped?: AuditXraySkip[] } = {}): AuditRollup {
  const total = graph.components.length;
  const variants = graph.components.filter(c => isVariantId(c.id)).length;
  const affected = new Set(graph.occurrences.map(o => o.component));
  const cleanPct = total > 0 ? Math.round((100 * (total - affected.size)) / total) : 100;
  const outcomes = graph.components.reduce<Record<string, number>>((a, c) => { a[c.render] = (a[c.render] ?? 0) + 1; return a; }, {});

  // Per-rule roll-up: blast radius (distinct components) primary, occurrences secondary.
  const perRule = new Map<string, { engine: string; ruleId: string; occ: number; comps: Set<string>; tags: Set<string> }>();
  for (const o of graph.occurrences) {
    const k = `${o.engine} ${o.ruleId}`;
    const r = perRule.get(k) ?? { engine: o.engine, ruleId: o.ruleId, occ: 0, comps: new Set(), tags: new Set() };
    r.occ += 1; r.comps.add(o.component); r.tags.add(o.tag); perRule.set(k, r);
  }
  const rulesByBlast: AuditRuleRollup[] = [...perRule.values()]
    .sort((a, b) => b.comps.size - a.comps.size || b.occ - a.occ || `${a.engine}:${a.ruleId}`.localeCompare(`${b.engine}:${b.ruleId}`))
    .map(r => ({ engine: r.engine, ruleId: r.ruleId, components: r.comps.size, occurrences: r.occ, tags: [...r.tags].sort() }));

  const occByComp = new Map<string, DiagnosticOccurrence[]>();
  for (const o of graph.occurrences) { const a = occByComp.get(o.component) ?? []; a.push(o); occByComp.set(o.component, a); }
  const perComponent: AuditComponentRollup[] = [];
  for (const c of graph.components) {
    const occ = occByComp.get(c.id) ?? [];
    if (occ.length === 0 && c.render === "ok") continue; // list only components with findings or a non-ok render
    perComponent.push({
      id: c.id,
      render: c.render,
      occurrences: [...occ]
        .sort((a, b) => `${a.engine}:${a.ruleId}`.localeCompare(`${b.engine}:${b.ruleId}`))
        .map(o => ({ engine: o.engine, ruleId: o.ruleId, tag: o.tag, message: o.message, ...(o.domPath ? { domPath: o.domPath } : {}) })),
    });
  }

  return {
    ...(opts.subjectSha ? { subjectSha: opts.subjectSha } : {}),
    headline: auditHeadline(total, variants, graph.occurrences.length, affected.size),
    totals: { components: total, variants, affected: affected.size, cleanPct, defects: graph.occurrences.length },
    renderOutcomes: { ok: outcomes["ok"] ?? 0, blank: outcomes["blank"] ?? 0, error: outcomes["error"] ?? 0 },
    rulesByBlast,
    perComponent,
    scope: AUDIT_SCOPE,
    ...(opts.style ? {
      style: opts.style,
      undeclaredTotals: { properties: opts.style.undeclared.length, components: new Set(opts.style.undeclared.map(u => u.component)).size },
    } : {}),
    ...(opts.tokens ? { tokens: opts.tokens } : {}),
    ...(opts.patternLab ? { patternLab: opts.patternLab } : {}),
    ...(opts.unreadKeys?.length ? { unreadKeys: opts.unreadKeys } : {}),
    ...(opts.xraySkipped?.length ? { xraySkipped: opts.xraySkipped } : {}),
  };
}

/**
 * GET /api/version
 * Build identity of the running dev server, so a human or script (scripts/check-server-fresh.mjs)
 * can tell whether the process answering is behind the artifacts on disk. Frozen at boot.
 */
export interface VersionInfo {
  /** Wall-clock start, ISO-8601. */
  startedAt: string;
  /** mtime (ms) of the dev-server bundle this process actually loaded, read at startup. */
  serverBundleMtime: number | null;
  /** PD_PROTOCOL_VERSION the server was built with. */
  protocol: number;
}

/**
 * GET /api/component/:id
 * Everything the panel + preview need for one component. The shell never reads the
 * filesystem — this is the whole picture.
 */
export interface ComponentDetail {
  id: ComponentId;
  title: string;
  description: string;
  category: Category;
  /** "draft" also when the .md sets none: `statusSet` tells the two apart. */
  status: ComponentStatus;
  /** Whether the .md sets a status (`status:`, or Pattern Lab's `state:`); false: the component has no status, and
   *  `status` reads "draft" (#360). */
  statusSet: boolean;
  /** If status === "deprecated". */
  deprecatedUse?: string;

  /** Resolved preview layout mode (M4.2) — see LayoutMode. Always present (a default always applies). */
  layout: LayoutMode;

  /**
   * Full preview HTML document for the default variant, ready to assign directly to
   * `iframe.srcdoc`. Non-default variants are fetched on demand via `previewUrl()`.
   * Root-relative asset links (`/_pd/*.css`, `/assets/...`) resolve because an unsandboxed
   * srcdoc iframe inherits the parent origin; the static build will supply a `<base href>`
   * via `buildPreviewDocument`'s `baseHref` parameter instead.
   *
   * Always present in live dev-server responses. Optional in the type because
   * `buildComponentDetail` returns the rest of the detail without it — the HTTP handler
   * computes and appends it before sending the JSON payload.
   */
  document?: string;

  /** Switchable variants for the toolbar. The default (no variant) is always available implicitly. */
  variants: VariantRef[];

  /** Source files, for the source tab's HBS/HTML toggle and any future viewers. */
  source: ComponentSource;

  /** Rendered markdown documentation for the docs tab. Absent if no `.md`.
   *  M4.1: fenced code blocks inside are Shiki-highlighted at render time (class-based HTML);
   *  `pattern` embed blocks are NOT highlighted — they render the real component via render(). */
  doc?: string;

  /**
   * Composition-aggregated behaviour script ids and CDN URLs from `requireScript` frontmatter.
   * Bare ids are served at /_pd/scripts/<id>.js (ESbuild-compiled from scriptsDir).
   * Absolute URLs (contain `://`) are CDN refs injected as-is.
   * Deduped, preserving declaration order. Absent when none declared in the component tree.
   */
  requireScripts?: string[];

  /**
   * Composition-aggregated SVG symbol set ids from `requireAssets` frontmatter.
   * Each id resolves to a symbol set SVG in the project assets dir, inlined hidden at the top
   * of the preview body to enable same-document `<use href="#id">` with currentColor inheritance.
   * Deduped. Absent when none declared.
   */
  requireAssets?: string[];

  /** Composition + style relationships for this component (M5). Discriminated on `available`. */
  relationships: Relationships;

  /** Per-render diagnostics for the selected component + variant (M4.9). Empty = clean render. */
  diagnostics: Diagnostic[];
}

export interface ComponentSource {
  /** Raw Handlebars template text. Always present (`.hbs` is the only required file).
   *  Raw is the copy source of truth — the copy button copies this, never the highlighted markup. */
  hbs: string;
  /** Render-time Shiki-highlighted HBS as class-based HTML (M4.1). For display in the source tab. */
  hbsHighlighted: string;
  /** Raw default-variant data, if a `component.json` exists (optional per M2).
   *  Per-variant data comes via `dataSourceUrl` (not carried in the payload). */
  json?: string;
  /** Highlighted JSON, present whenever `json` is. */
  jsonHighlighted?: string;
  /** Raw `component.schema.json`, if the file exists. Component-level; does not vary with variant. */
  schema?: string;
  /** Shiki-highlighted schema JSON. Present whenever `schema` is. */
  schemaHighlighted?: string;
  /** Raw markdown source, if present. (Highlighted fenced blocks live in the RENDERED doc — the
   *  `doc` field on ComponentDetail — not here; this is the raw `.md` for reference/copy.) */
  md?: string;
}

/**
 * The relationships facet payload (M5) — two layers of edges:
 *   - composition (template): uses / usedBy — from the flat-partial registry.
 * Three DISTINCT style relationships — kept separable in the graph, do not conflate:
 *   - style (component class-borrowing): styleUses — components whose CSS classes appear in this
 *       component's own markup (.hbs), attributed via a class→owner index built from compiled
 *       CSS source maps. styleUsedBy is intentionally omitted (it's the transpose of every
 *       component's styleUses; recompute on demand for impact analysis).
 *   - style (@use dependency): styleUsesModules — shared base/token/mixin modules this component's
 *       SCSS @use/@forward-imports. This is a SCSS dependency, not a worn class. Convention:
 *       components must not @use another component's SCSS; if violated the target degrades to a
 *       plain module path here (non-navigable).
 *   - style (module class-borrowing): styleModules — shared/family modules that AUTHOR a class worn
 *       by this component's markup but belong to no component (the module-level analog of styleUses).
 *       These are the classes that would otherwise vanish into the base layer unattributed.
 *   - style (leftovers): inlineStyles, utilityClasses, unattributedClasses — honest accounting
 *       for classes that don't map to a known component or module.
 *
 * Determinism: arrays are sorted and deduplicated — byte-identical for an unchanged tree.
 */
/** A shared SCSS module that belongs to no component (e.g. "00-base/tokens"). Non-navigable. */
export type StyleModuleId = string;

export interface RelationshipsAvailable {
  /** Always true. The "not yet computed" placeholder arm this once discriminated was never produced
   *  and has been removed; the flag stays so existing payload readers keep working. */
  available: true;
  /** Components this one includes via template partials (composition). */
  uses: ComponentId[];
  /** Components that include this one (inverse composition). */
  usedBy: ComponentId[];
  /** Components whose CSS classes appear in this component's own markup (class-borrowing). */
  styleUses: ComponentId[];
  // styleUsedBy intentionally omitted — transpose of every component's styleUses.
  /** Shared SCSS modules this component's SCSS @use/@forward-imports — a dependency, not a worn
   *  class (non-navigable). */
  styleUsesModules: StyleModuleId[];
  /** Shared/family modules that authored a class worn by this component's markup but belong to no
   *  component — the module-level analog of styleUses (non-navigable). */
  styleModules: StyleModuleId[];
  /** True if markup contains style="" attributes or inline <style> blocks. */
  inlineStyles: boolean;
  /** True if any used class is owned by a registered utility source (e.g. Tailwind). */
  utilityClasses: boolean;
  /** CSS classes used in markup that no stylesheet defines (typos, dead, unregistered): not a compiled stylesheet,
   *  an assets.css file nor a template's <style>. */
  unattributedClasses: string[];
  /** Its own stylesheets: the one named after it, its template's `<style>`, and a sheet its template links (never
   *  read). Empty when it has none. From the project graph. */
  stylesheets: Array<{ file: string; source: import("./graph").StylesheetSource }>;
  /** Other components whose classes its stylesheets style in context (`.card-body > .button`): renaming one of
   *  those classes breaks a rule of its own. By component, each with the classes and the first selector. */
  stylesClassesOf: StyleCoupling[];
  /** The reverse: other components' stylesheets that style its classes in context. */
  classesStyledBy: StyleCoupling[];
  /** A layout of a project with a website: every page that renders with it, by path, and how each got it.
   *  Absent for any other component, and in a project without a website. */
  pages?: LayoutPageUse[];
}

/** One component's stylesheet styling another's classes in context: the other component, the stylesheet that does it
 *  (root-relative, a package's as `<name>/<path>`), and each class with the first selector that names it. */
export interface StyleCoupling {
  component: ComponentId;
  stylesheet: string;
  classes: Array<{ name: string; selector: string }>;
}

/** A storefront page that renders with a layout, and where its layout came from: a page file, or a page Pattern Dump
 *  generated. */
export type LayoutPageUse = LayoutFilePageUse | LayoutGeneratedPageUse;

/** A page of the pages folder that renders with a layout. */
export interface LayoutFilePageUse {
  route: string;
  /** The page file, relative to the project's root as the graph names it ("pages/articles/one.md"; a page of
   *  site.pages, the file it is read from). */
  path: string;
  /** "own": its `layout:`; "folder": the `childLayout` of the index.md in `from`; "default": it names none, and no
   *  folder above it sets one. */
  source: "own" | "folder" | "default";
  /** With source "folder": the index.md whose childLayout the page took, root-relative ("pages/articles/index.md"). */
  from?: string;
}

/** A page Pattern Dump generated (a tag's or category's page, or the index of them: storefront.tagPages,
 *  storefront.categoryPages), which has no file. Its layout is the one of its kind (layouts/tag, tags, category,
 *  categories). */
export interface LayoutGeneratedPageUse {
  route: string;
  source: "generated";
  /** What generated it: the tag or category whose page it is (`term`, its key), or without `term` the index of
   *  that kind. */
  generated: { kind: "tag" | "category"; term?: string };
}

export type Relationships = RelationshipsAvailable;

/**
 * GET /api/overview/:path   (M4.3 — was /api/category/:cat in M4.2)
 * The overview page for a FOLDER — a top-level category ("atoms") or an intermediate group
 * ("atoms/input"). The `index.md` (if any) plus the ordered list of the PUBLIC components in that
 * folder's subtree, for the "show me all of these" gallery. Each item renders as its real component
 * in its own isolated preview (via previewUrl), so the gallery is a list of <figure> illustrations.
 *
 * `index.md` is optional: with none, `doc` is absent and the gallery is auto-generated from
 * `components` using the folder's default layout. Component nodes do NOT get a folder overview
 * (their "all variants" gallery is M4.4); overviews belong to group/category folders.
 *
 * GET /api/overview/ (the empty path) is the whole style guide's overview, which the workbench root shows when no
 * shell.start is set: `doc` is `patterns/index.md`'s body, `components` is empty and `folders` lists the top folders.
 */
export interface FolderOverview {
  /** Folder path — "atoms" or "atoms/input"; "" for the style guide's overview. */
  path: string;
  /** Rendered `index.md` body, if the folder has one (M4.1 highlighting applies to its fences). */
  doc?: string;
  /** Resolved layout mode for this folder's previews (component overrides still win per item). */
  layout: LayoutMode;
  /** The public components in this folder's subtree, in tree order (pre-order, siblings as in
   *  ComponentTree) — the same order the Nav Rail shows. Each rendered live. */
  components: FolderOverviewItem[];
  /** The style guide's overview only (path ""): the top folders with a public component, in tree order. */
  folders?: FolderOverviewFolder[];
  /** pd dev: the problems of the folder's index.md that stop pd build (front matter never closed, a workbench-only
   *  marker without its pair), at its file and line. Absent when there are none, and always in a static build, which
   *  stops on them. Only a file the project can edit: its own, or a linked package's. */
  diagnostics?: GeneralDiagnostic[];
}

/** A top folder in the style guide's overview. */
export interface FolderOverviewFolder {
  path: string;
  title: string;
  /** Rendered `index.md` body, if the folder has one. */
  doc?: string;
  /** Whether the folder has an overview page to link to (TreeNode.hasOverview). */
  hasOverview: boolean;
}

export interface FolderOverviewItem {
  id: ComponentId;
  /** The pattern package this component comes from; absent for the project's own. */
  source?: string;
  title: string;
  status: ComponentStatus;
  /** Whether the component's .md sets a status (ComponentDetail.statusSet). */
  statusSet: boolean;
  /** Per-item resolved layout (usually the folder default; a component may override). */
  layout: LayoutMode;
}

/**
 * The URL of a component's or variant's standalone preview document: one path for `pd dev` and `pd build`,
 * promised by the public API.
 *
 *   /preview/<id>/             a component
 *   /preview/<id>~<variant>/   a variant: its own id, as the graph names it
 *
 * A build writes each as that folder's index.html, so any static host serves it without a rewrite rule. The id stays
 * raw: the server reads the path with no decode, so "/" and "~" must arrive as they are. A variant's name is encoded
 * (a space, `#`, `?`), and the server and staticPathFor decode the part after the `~`.
 *
 * Parameters (the contract; a later one adds without breaking):
 *   theme=<name>       pd dev bakes that theme's `data-theme` into <body> pre-paint; an unknown name gives the
 *                      config default. A built file shows the default theme and ignores it (until 1.0.x).
 *   scheme=light|dark  reserved: the name and its values, no behaviour yet.
 *   anything else      ignored, in pd dev and on a built file; never an error.
 *
 * `pd dev` also answers without the trailing slash, and `?variant=<name>` as an alias of the variant's path; neither
 * is promised. Used for the on-demand fetch of variant documents, the HMR re-fetch and the overview gallery's frames.
 */
export function previewUrl(id: ComponentId, variant?: string, theme?: string): string {
  const q = theme ? `?${new URLSearchParams({ theme }).toString()}` : "";
  return `${PD_ROUTE_PREFIX.preview}${variant ? `${id}~${encodeURIComponent(variant)}` : id}/${q}`;
}

/**
 * The source tab's "rendered HTML" view (M4.1 — DECIDED).
 *
 * The rendered HTML is per-variant and HMR-volatile (it changes on every `content-swap`),
 * so — unlike the static `.hbs`/`.json` source, which rides in ComponentSource — it is NOT
 * carried in the once-fetched ComponentDetail. The shell fetches the Shiki-highlighted
 * rendered fragment by URL, lazily, only when this view is selected, and re-fetches on a
 * `content-swap` for the current variant. This mirrors the per-variant `previewUrl` model.
 *
 * GET /source/:id/rendered            → highlighted rendered HTML for default data
 * GET /source/:id/rendered?variant=x  → highlighted rendered HTML for a variant
 *
 * Returns class-based highlighted HTML (same Shiki stylesheet as ComponentSource.*Highlighted).
 * There is deliberately no `htmlHighlighted` field on ComponentSource.
 */
export function renderedSourceUrl(id: ComponentId, variant?: string): string {
  const q = variant ? `?variant=${encodeURIComponent(variant)}` : "";
  return `${PD_ROUTE_PREFIX.source}${id}/rendered${q}`;
}

/**
 * The data file for a component selection (JSON tab, M4.6).
 *
 * Per-variant data is HMR-volatile (it changes when the variant file changes), so it is NOT
 * carried in the once-fetched ComponentDetail. The shell fetches the Shiki-highlighted data
 * fragment lazily (only when the JSON tab is selected) and re-fetches on a `content-swap`.
 * The default-variant data is also available via this route for consistency.
 *
 * GET /source/:id/data            → highlighted default data (component.json)
 * GET /source/:id/data?variant=x  → highlighted variant data (component~x.json)
 *
 * Returns class-based highlighted HTML (same Shiki stylesheet as ComponentSource.*Highlighted).
 */
export function dataSourceUrl(id: ComponentId, variant?: string): string {
  const q = variant ? `?variant=${encodeURIComponent(variant)}` : "";
  return `${PD_ROUTE_PREFIX.source}${id}/data${q}`;
}

/**
 * Folder overview route (M4.3). Addressed by folder path, any depth.
 * GET /api/overview/atoms          → top-level category overview
 * GET /api/overview/atoms/input    → intermediate group overview
 */
export function overviewUrl(path: string): string {
  return `${PD_ROUTE_PREFIX.overview}${path}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Route table — every dev-server route, and the remaining response shapes
// ─────────────────────────────────────────────────────────────────────────────
//
// The builders above and below are the ONLY way either side spells a URL: dev-ui fetches with them,
// the server emits links with them, and routes.ts matches incoming paths against the same constants.
//
// Component ids are carried RAW in every id route — never encodeURIComponent'd, which would turn the
// "/" separators into %2F — and the server does not decode them. Theme names and script ids are
// single segments, so those two are encoded by the builder and decoded by the server.

/**
 * Pattern Lab's `?p=<name>` names of the project's patterns and folders (`build.patternLabAddresses`), each with the
 * workbench route it forwards to: `atoms-buttons-button` and `atoms-button` → `/atoms/buttons/button`, a variant's
 * → `/<id>#<variant>`, `viewall-atoms` → `/atoms`, `all` → `/`.
 */
export interface PatternLabAddresses {
  names: Record<string, string>;
}

/** Fixed-path routes. */
export const PD_ROUTES = {
  /** GET → ComponentTree */
  tree: "/api/tree",
  /** GET → AuditResponse (500 → ApiError) */
  audit: "/api/audit",
  /** GET → ProjectGraphJson: the project graph (graph.ts). */
  graph: "/api/graph",
  /** GET → PatternLabAddresses, with `build.patternLabAddresses` (404 without): what `?p=` names forward to. */
  patternLab: "/api/pattern-lab",
  /** GET → ThemeSummary[] */
  themes: "/api/themes",
  /** GET → TokensAnswer (mcp.ts): the design tokens, as the MCP tool `tokens` answers without filters. */
  tokens: "/api/tokens",
  /** GET → VersionInfo */
  version: "/api/version",
  /** GET → ShellClientConfig */
  config: "/api/config",
  /** GET → StorefrontPagesResponse, on the storefront host. What `pd build` crawls for storefront pages. */
  pages: "/api/pages",
  /** GET → the storefront's sitemap (XML), on the storefront host; only when `storefront.url` is set. */
  sitemap: "/sitemap.xml",
  /** GET → robots.txt (text): the storefront's on the storefront host, the workbench's on every other host. */
  robots: "/robots.txt",
  /** GET → the storefront's 404 page (HTML, status 404), on the storefront host. `pd build` writes it as is. */
  notFound: "/404.html",
  /** The shell bundle, stylesheet and vendored assets. */
  mainJs: "/_pd/main.js",
  mainCss: "/_pd/main.css",
  axeCore: "/_pd/axe-core.js",
  /** GET → RuleTiers */
  ruleTiers: "/_pd/rule-tiers.json",
  /** The workbench's code-block frame: background, padding, font, and the OS's light or dark for its code. */
  shikiCss: "/_pd/shiki.css",
  /** Code token colours (`--pd-code-<kind>`, PD's defaults in `@layer pd-code`): linked by the workbench and by
   *  every site page that shows code; `pd build` writes it into the site's own `_pd/`. */
  codeCss: "/_pd/code.css",
  /** The project's document-base layer (reset + font-face); a pattern package's is at baseCssUrl(name). */
  baseCss: "/_pd/base.css",
} as const;

/** The workbench's own views beside the component routes: under `_`, which no pattern folder is named with. The
 *  static build writes the shell at each. */
export const WORKBENCH_ROUTES = {
  /** The design tokens (TokensAnswer), as a full view in the Stage. */
  tokens: "/_tokens",
} as const;

/**
 * The two front ends of one `pd dev` process, told apart by the request's Host header. Both serve
 * from `/`. Plain `localhost` and `127.0.0.1` also get the workbench. `storefront.host` in the config
 * replaces the storefront default, which is a host of pd dev's only when there is a storefront. A request
 * for any other host is refused (403).
 */
export const PD_HOSTS = {
  storefront: "live.localhost",
  workbench: "pd.localhost",
  /** The MCP server's default host (config `mcp.host`). */
  mcp: "mcp.localhost",
} as const;

/** Prefixes of the parameterised routes. routes.ts matches with these; the builders emit them. */
export const PD_ROUTE_PREFIX = {
  component: "/api/component/",
  overview: "/api/overview/",
  preview: "/preview/",
  source: "/source/",
  componentCss: "/_pd/components/",
  themeCss: "/_pd/themes/",
  /** A pattern package's document-base layer: GET /_pd/base/<package name>.css (baseCssUrl). */
  base: "/_pd/base/",
  script: "/_pd/scripts/",
  assets: "/assets/",
  images: "/_pd/images/",
  /** A symbol image's standalone file: GET /_pd/symbols/<stem>.svg → image/svg+xml, the symbol with the base layer's
   *  token values written in (light, then dark by prefers-color-scheme), for an <img> outside the site, such as a
   *  README. pd build writes it at the same path in each output. */
  symbols: "/_pd/symbols/",
  /** A page's social image: GET /_pd/social/<route>/card.<hash>.png → image/png, 1200 x 630, immutable (socialImageUrl). */
  social: "/_pd/social/",
} as const;

/**
 * GET /api/component/:id[?variant=x] → ComponentDetailResponse (404 → ApiError).
 * A quarantined or failing component is still 200, carrying its diagnostic.
 */
export function componentUrl(id: ComponentId, variant?: string): string {
  const q = variant ? `?variant=${encodeURIComponent(variant)}` : "";
  return `${PD_ROUTE_PREFIX.component}${id}${q}`;
}

/** Per-component own-origin CSS. `version` is a cache-buster (`?v=`), ignored by the server. */
export function componentCssUrl(id: ComponentId, version?: number | string): string {
  const q = version !== undefined ? `?v=${version}` : "";
  return `${PD_ROUTE_PREFIX.componentCss}${id}.css${q}`;
}

/**
 * A style root's document-base layer: the project's (`source` absent) at PD_ROUTES.baseCss, a pattern package's at
 * /_pd/base/<its npm name>.css. A document links the base layer of each root its CSS comes from, so a design system's
 * base never reaches a page that shows none of its components, and a site skin's never reaches an example. Npm names
 * are URL-safe, a scope's `/` included, so the name is the path as it is.
 */
export function baseCssUrl(source?: string): string {
  return source === undefined ? PD_ROUTES.baseCss : `${PD_ROUTE_PREFIX.base}${source}.css`;
}

/** Per-theme CSS. 404 when the theme is unknown or no themes dir is configured. */
export function themeCssUrl(name: string): string {
  return `${PD_ROUTE_PREFIX.themeCss}${encodeURIComponent(name)}.css`;
}

/** A compiled behaviour script (esbuild, from scriptsDir). `version` is a cache-buster. */
export function scriptUrl(id: string, version?: number | string): string {
  const q = version !== undefined ? `?v=${version}` : "";
  return `${PD_ROUTE_PREFIX.script}${encodeURIComponent(id)}.js${q}`;
}

/** A classic (non-module) script in a list of scripts (#358): its id or URL after this prefix. Every other entry is a
 *  module. */
export const CLASSIC_SCRIPT = "classic:";

/** A classic script's URL: its TypeScript transpiled, not bundled, so it runs as a plain `<script>` (not strict mode,
 *  its top-level names on `window`). Bare ids only; a full URL is used as written. */
export function classicScriptUrl(id: string, version?: number | string): string {
  const q = version !== undefined ? `?v=${version}` : "";
  return `${PD_ROUTE_PREFIX.script}classic/${encodeURIComponent(id)}.js${q}`;
}

/**
 * A responsive image variant, served immutable: WebP, `width` pixels wide, of the asset `name` (its path under the
 * assets folder without its extension, e.g. "images/harbour"). `hash` is the variant's key, the first 10 hex
 * digits of a SHA-256 over the source's bytes and what the variant is encoded with, so the URL changes whenever
 * its bytes would. Each segment of `name` is encoded.
 */
export function imageUrl(name: string, hash: string, width: number): string {
  return `${PD_ROUTE_PREFIX.images}${name.split("/").map(encodeURIComponent).join("/")}.${hash}.${width}.webp`;
}

/** An image variant URL's parts (`name` decoded), or null when the path is not one: an empty, "." or ".."
 *  segment, a segment that doesn't decode, a hash that isn't 10 hex digits, a width that isn't a whole number
 *  from 1, written without leading zeros. */
export function parseImageUrl(pathname: string): { name: string; hash: string; width: number } | null {
  if (!pathname.startsWith(PD_ROUTE_PREFIX.images)) return null;
  const m = /^(.+)\.([0-9a-f]{10})\.([1-9][0-9]{0,4})\.webp$/.exec(pathname.slice(PD_ROUTE_PREFIX.images.length));
  if (!m) return null;
  const segments: string[] = [];
  for (const raw of m[1]!.split("/")) {
    let seg: string;
    try { seg = decodeURIComponent(raw); } catch { return null; }
    if (seg === "" || seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\")) return null;
    segments.push(seg);
  }
  return { name: segments.join("/"), hash: m[2]!, width: Number(m[3]) };
}

/**
 * A site page's social image, served immutable: a PNG rendered from the site's social image component. Each route
 * is a folder with a file of a fixed name, so no two routes share one: `/guide/install/` gives
 * `/_pd/social/guide/install/card.<hash>.png`, the home page `/_pd/social/card.<hash>.png`. `hash` is the first 10 hex
 * digits of a SHA-256 over what decides the picture. Each segment of the route is encoded.
 */
export function socialImageUrl(route: string, hash: string): string {
  const folders = route.split("/").filter(Boolean).map(s => `${encodeURIComponent(s)}/`).join("");
  return `${PD_ROUTE_PREFIX.social}${folders}card.${hash}.png`;
}

/** A social image URL's route (slash-wrapped, segments decoded) and hash, or null when the path is not one: an empty,
 *  "." or ".." segment, a segment that doesn't decode, a hash that isn't 10 hex digits. */
export function parseSocialImageUrl(pathname: string): { route: string; hash: string } | null {
  if (!pathname.startsWith(PD_ROUTE_PREFIX.social)) return null;
  const m = /^((?:[^/]+\/)*)card\.([0-9a-f]{10})\.png$/.exec(pathname.slice(PD_ROUTE_PREFIX.social.length));
  if (!m) return null;
  const segments: string[] = [];
  for (const raw of m[1]!.split("/").filter(Boolean)) {
    let seg: string;
    try { seg = decodeURIComponent(raw); } catch { return null; }
    if (seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\")) return null;
    segments.push(seg);
  }
  return { route: segments.length ? `/${segments.join("/")}/` : "/", hash: m[2]! };
}

/** How the shell switches component themes in the preview: toggle `data-theme` on one set of
 *  linked theme stylesheets, or swap a single theme stylesheet (for bare-`:root` theme sets). */
export type ThemeSwitch = "attribute" | "stylesheet";

/** GET /api/config — the server-declared settings the shell reads once at startup. */
export interface ShellClientConfig {
  /** The project's `shell` config block, or null when it has none. */
  shell: { brand?: import("./index").ShellBrandConfig; start?: string; inset?: number; credit?: boolean } | null;
  themeSwitch: ThemeSwitch;
  /** The configured default theme — what an un-themed preview actually shows. "" when none. */
  defaultTheme: string;
  /** Whether the project has a site (a `site` block). The Nav Rail groups the site's folders under "Site" either way. */
  site: boolean;
  /** The workbench's credit at the foot of the Nav Rail: "Pattern Dump 1.2.0", linking to Pattern Dump's website.
   *  null when `shell.credit` is false. */
  credit: { text: string; href: string } | null;
}

/** One site page: a markdown file in `site.pagesDir`, at the route its path defines, or a file of `site.pages`, at its
 *  route. */
export interface StorefrontPage {
  /** Root-relative and slash-wrapped: "/" for pages/index.md, "/guides/setup/" for pages/guides/setup.md. */
  route: string;
  /** The page's `title`, or a label from its route when it has none ("quick-links" is "Quick links", "/" is "Home"). */
  title: string;
  /** The layout it renders with: the component `layouts/<layout>`. */
  layout: string;
  /** Where the layout came from when the page names none: the folder's index.md whose `childLayout` (or
   *  `childDefaults.layout`) it took ("articles/index.md", relative to the pages folder). Absent for the page's own
   *  `layout:` and for the default. */
  layoutFrom?: string;
  /** The frontmatter it took from folders above it (`childDefaults` on their index.md), by key, each with the
   *  index.md it came from: `{ "tags": "services/index.md", "related.limit": "services/europe/index.md" }`. A
   *  query's options are named one by one. Absent when it took none (its layout is in `layoutFrom`). */
  defaultsFrom?: Record<string, string>;
  /** Old routes that forward to this page (frontmatter `redirectFrom`), each root-relative, as written: a folder
   *  (`/old/`, or `/old-page` without an extension), or a file ending in `.html` or `.htm` (`/old.html`). `pd build`
   *  writes a forwarding page at each, in the folder's index.html or at the file's own path. Absent when the page has
   *  none. */
  redirectFrom?: string[];
}

/** A nav entry. Top-level pages and folders; a folder's pages are its children (one level only). */
export interface StorefrontNavItem {
  route: string;
  title: string;
  /** The page's `description` from its frontmatter; absent when it has none. */
  description?: string;
  children?: StorefrontNavItem[];
}

/** GET /api/pages — every storefront page and the nav, in nav order. */
export interface StorefrontPagesResponse {
  pages: StorefrontPage[];
  nav: StorefrontNavItem[];
  /** The site's feeds, when it has any: what pd build crawls for them, and what llms.txt lists. Absent without
   *  site.feeds, site.url, or with index: false. */
  feeds?: StorefrontFeed[];
}

/** A feed of the site's: its address (a site path: /feed.xml, /articles/feed.xml), its title, its format, and the
 *  route of the collection it is the feed of (null for the site's feed). */
export interface StorefrontFeed { address: string; title: string; format: "atom" | "rss"; collection: string | null }

/** The body of every JSON error response. */
export interface ApiError {
  error: string;
}

/** GET /api/audit — the diagnostics graph, stamped at response time. */
export interface AuditResponse extends DiagnosticsGraph {
  generatedAt: string;
  /** Surgical HMR re-audits since startup — a debug instrument (rises by exactly 1 per .hbs edit,
   *  0 per .scss edit). Not part of the graph; the leading underscore marks it as diagnostic. */
  _liveReaudits: number;
  /** The style couplings of the audited components (AuditStyle), from the project graph as it is now. */
  style?: AuditStyle;
  /** The project's design tokens and their findings (AuditTokens), from the CSS as it is now. */
  tokens?: AuditTokens;
}

/** GET /_pd/rule-tiers.json — the generated axe rule classification (packages/a11y classifier). */
export interface RuleTiers {
  /** Rules the static (jsdom) sweep runs. */
  alwaysOn: string[];
  /** Rules whose verdict needs real browser layout — run only in the live iframe. */
  needsRendering: string[];
  /** Rules not yet classified. */
  investigate: string[];
  /** Provenance written by the classifier. */
  _note?: string;
  generatedAt?: string;
  axeVersion?: string;
}

/** GET /api/component/:id — the live server always includes the preview document. */
export type ComponentDetailResponse = ComponentDetail & { document: string };

// ─────────────────────────────────────────────────────────────────────────────
// Static build — the snapshot `pd build` writes, and how the shell reads it
// ─────────────────────────────────────────────────────────────────────────────
//
// `pd build` crawls the live routes above and writes each response to a file; the shell, loaded from
// those files, maps every URL it would have fetched to the same file. `staticPathFor` is that ONE
// mapping, shared by the writer and the reader so they cannot disagree. Query strings do not exist on
// a static host, so everything a query carried moves into the path:
//
//   /api/tree                                  → api/tree.json            (also themes, config, version, audit)
//   /api/component/atoms/button                → api/component/atoms/button/index.json
//   /api/component/atoms/button?variant=ghost  → api/component/atoms/button/~ghost.json
//   /api/overview/atoms/input                  → api/overview/atoms/input/index.json
//   /api/overview/  (the style guide's)        → api/overview/index.json
//   /preview/atoms/button~ghost/?theme=x       → preview/atoms/button~ghost/index.html   (theme: see below)
//   /source/atoms/button/rendered?variant=ghost → source/atoms/button/rendered~ghost.html (also data)
//   /_pd/components/atoms/button.css?v=123     → _pd/components/atoms/button.css      (cache-busters dropped)
//   /assets/images/logo.svg                    → assets/images/logo.svg
//   /atoms/button   (a shell route)            → atoms/button/index.html
//
// Previews are built with the project's default theme baked in; `theme` is dropped from the path and
// the shell applies any other theme after load, exactly as it does live.

/** How the shell document was served, inlined as `window.__pd` by whichever side produced it. `project` names the
 *  project, the same in `pd dev` and its build (its package.json name, else its folder's): the shell keeps its
 *  settings in the browser under it, so two projects served from one address keep their own. */
export type ShellRuntime =
  | { mode: "live"; wsPort: number; project?: string }
  | {
      mode: "static";
      project?: string;
      /** Where the snapshot is hosted: "/" at a domain root, or "/sub/path/" (always slash-wrapped). */
      basePath: string;
      /** ISO timestamp of the build. */
      builtAt: string;
      /** The pattern-dump version that built it. */
      pdVersion: string;
      /** false when built without the corpus audit (`pd build --no-audit`): no api/audit.json exists
       *  and the shell offers no Audit tab. Absent means included. */
      audit?: boolean;
    };

/** A feed's file name unless the config or its folder's index.md names another: the site's at the root, a
 *  collection's in its folder (`/articles/feed.xml`). A feed in both formats has the RSS one at `rss.xml`. */
export const FEED_FILES = { atom: "feed.xml", rss: "rss.xml" } as const;

/** "/pd", "pd/", "pd" → "/pd/"; "" and "/" → "/". */
export function normalizeBasePath(basePath: string | undefined): string {
  const trimmed = (basePath ?? "").trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : "/";
}

/** The snapshot file (relative, no leading slash) that holds the response for a live URL.
 *  The result is a URL PATH, still percent-encoded where the live URL was (`brand%20blue.css`): the
 *  shell requests it as-is, a static host decodes it, so the build writes the DECODED name to disk. */
export function staticPathFor(liveUrl: string): string {
  const url = new URL(liveUrl, "http://pd.invalid");
  const path = url.pathname;
  const variant = url.searchParams.get("variant") || undefined;
  const suffix = (ext: string): string => (variant ? `~${variant}${ext}` : `index${ext}`);
  const under = (prefix: string): string => path.slice(prefix.length);

  if (path.startsWith(PD_ROUTE_PREFIX.component)) return `api/component/${under(PD_ROUTE_PREFIX.component)}/${suffix(".json")}`;
  // The style guide's overview (/api/overview/, the empty folder path) at api/overview/index.json.
  if (path.startsWith(PD_ROUTE_PREFIX.overview)) {
    const folder = under(PD_ROUTE_PREFIX.overview).replace(/\/+$/, "");
    return folder ? `api/overview/${folder}/index.json` : "api/overview/index.json";
  }
  if (path.startsWith("/api/")) return `${path.slice(1)}.json`;
  // A preview is its path's folder (previewUrl): /preview/<id>/ and /preview/<id>~<variant>/, with or without the slash;
  // pd dev's ?variant= alias is the variant's folder too.
  if (path.startsWith(PD_ROUTE_PREFIX.preview)) {
    // The variant's name decoded (previewUrl encodes it): the folder a static host decodes the address to.
    const path = under(PD_ROUTE_PREFIX.preview).replace(/\/+$/, "");
    const tilde = path.indexOf("~");
    const id = tilde > 0 ? `${path.slice(0, tilde)}~${decodeURIComponent(path.slice(tilde + 1))}` : path;
    return `preview/${id}${variant && tilde < 0 ? `~${variant}` : ""}/index.html`;
  }
  if (path.startsWith(PD_ROUTE_PREFIX.source)) {
    const rest = under(PD_ROUTE_PREFIX.source);
    const facet = rest.endsWith("/rendered") ? "rendered" : rest.endsWith("/data") ? "data" : null;
    if (facet) {
      const id = rest.slice(0, -(facet.length + 1));
      return `source/${id}/${facet}${variant ? `~${variant}` : ""}.html`;
    }
  }
  if (path.startsWith("/_pd/") || path.startsWith(PD_ROUTE_PREFIX.assets)) return path.slice(1);
  // An image beside a site's pages (/guide/shot.png): a file, under its own name. A route never ends in one.
  if (/\/[^/]+\.(?:png|jpe?g|gif|webp|svg)$/.test(path)) return path.slice(1);
  // The root files a static host reads by name, written under that name, never as a folder.
  if (path === PD_ROUTES.sitemap || path === PD_ROUTES.robots || path === PD_ROUTES.notFound) return path.slice(1);
  // A feed (/feed.xml, /articles/feed.xml, or the name a feed is given): a file under its own name. A route never
  // ends in one.
  if (/\/[^/]+\.xml$/.test(path)) return path.slice(1);
  // An old route that is a file (redirectFrom: /how-to/old.html, /old.htm): the forwarding page at that path, not a
  // folder of it. A route never ends in one; a path ending in "/" falls through, as before.
  if (/\/[^/]+\.html?$/.test(path)) return path.slice(1);
  // Anything else is a shell route: one index.html per route, so deep links load without rewrites.
  const route = path.replace(/^\/+|\/+$/g, "");
  return route ? `${route}/index.html` : "index.html";
}

// ─────────────────────────────────────────────────────────────────────────────
// HMR socket messages  (dev-server → dev-ui, push over the hotreloader `ws` socket)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Protocol version of this file's wire shapes — HTTP responses AND socket messages.
 *
 * Bump it whenever a shape changes incompatibly (a field removed, renamed or retyped; an HMR arm
 * removed). Adding an optional field does not need a bump, and neither does adding an HMR arm: a shell
 * bundled before the arm existed receives it, matches none of its handlers and does nothing. The
 * server announces it three ways —
 * the `hello` socket message, the `X-PD-Protocol` response header, and `VersionInfo.protocol` —
 * and the shell compares it against the value it was bundled with, so a stale shell talking to a
 * newer server says so instead of misbehaving silently. Same idea as GRAPH_ARTIFACT_VERSION.
 */
export const PD_PROTOCOL_VERSION = 1;

/** Response header carrying PD_PROTOCOL_VERSION on every dev-server response. */
export const PD_PROTOCOL_HEADER = "X-PD-Protocol";

/**
 * The live-reload generation a `pd dev` response was rendered from: `<boot>.<n>`, where `<boot>` names the
 * server process and `<n>` counts the reload messages it has sent. Sent by a live server on every response
 * (this header), in `hello`, and on every reload message (content-swap, css-link-swap, tree-changed,
 * page-changed), bumped when such a message is sent, after the change's state is in place. A request takes
 * it before anything else, so a document rendered while a change landed carries the generation from before
 * it. A client that later sees a newer one knows its document may predate a change it never heard about
 * (sent while its socket was not open, or while its fetch was in flight) and fetches it again. Absent when
 * the server has no live reload (`pd build`). Additive: no protocol bump.
 */
export const PD_GENERATION_HEADER = "X-PD-Generation";

/** True when generation `a` is older than `b`: from an earlier server process, or a lower count. Either
 *  absent compares as not behind (a server without live reload never makes a client refetch). */
export function generationBehind(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return false;
  const [bootA, countA] = a.split(".");
  const [bootB, countB] = b.split(".");
  return bootA !== bootB || Number(countA) < Number(countB);
}

/**
 * HMR socket messages, discriminated on `type`:
 *  - hello         : sent once per connection — carries PD_PROTOCOL_VERSION.
 *  - content-swap  : template / data / `.ts` change → re-fetch and swap the preview document.
 *  - css-link-swap : SCSS change → re-point the per-component `<link>` in the live iframe, no reload.
 *  - error         : a render or build failure, surfaced on the Console.
 *  - tree-changed  : a component was added or removed → re-fetch the tree.
 *  - collision     : a handle collision quarantined a component → surfaced on the Console.
 *  - orphan-variant: a data variant has no base template, so it was left out → surfaced on the Console.
 *  - page-changed  : a storefront page (or the nav) changed → storefront pages reload. The
 *                    workbench shell receives it too and ignores it.
 *  - tokens-changed: the design tokens may have changed (a DTCG file, the base layer or a theme was saved) →
 *                    the workbench's Tokens view and Tokens tab read /api/tokens again.
 *
 * NOTE: A11yResult / meta.a11y were removed in M4.11. Rendered a11y findings are produced
 * client-side (axe in the live iframe) and do not flow through the HMR channel.
 */
/**
 * A CSS-only change rebuilt the affected component's origin file.
 * The client finds the matching `<link data-pd-comp>` in the iframe and
 * updates its href to the cache-busted URL — no srcdoc rewrite, no state loss.
 */
export interface CssLinkSwapMessage {
  type: "css-link-swap";
  /** Component whose per-origin CSS file changed. */
  componentId: ComponentId;
  /** New URL, e.g. "/_pd/components/atoms/button.css?v=1717000000000". */
  href: string;
  /**
   * Ordered closure hrefs for the currently-previewed component (`lastComponentId`).
   * Absent when no preview is active. Each href is `/_pd/components/<id>.css?v=<timestamp>`,
   * in DFS post-order (deepest dependency first). The client reconciles the preview head's
   * pd-managed links against this list: add missing, remove dead, bump survivors.
   * Only components with non-empty CSS output are included.
   */
  orderedHrefs?: string[];
  /**
   * Present (true) when the component's CSS was empty before this change and is not now. A component with
   * no CSS gets no link (the link set holds linkable components only), so a document rendered while it
   * was empty has no link for it to update.
   */
  cssBecameNonEmpty?: true;
  /** The generation this message bumped the server to (PD_GENERATION_HEADER); set by the server. */
  generation?: string;
}

/** Fired when a .hbs is added or removed — client re-fetches /api/tree to rebuild the nav. */
export interface TreeChangedMessage {
  type: "tree-changed";
  /** The generation this message bumped the server to (PD_GENERATION_HEADER); set by the server. */
  generation?: string;
}

/** M6: a handle collision was detected at discovery time. Both paths are named so the author
 *  can resolve the conflict (rename or move a file). The tree remains operational; the
 *  quarantined component is excluded until the collision is resolved. */
export interface CollisionMessage {
  type: "collision";
  handle: string;
  incumbentPath: string;
  quarantinedPath: string;
}

/** A data-overlay variant was left out at discovery time: it has no base template to overlay (OrphanVariantEntry).
 *  Both paths are named, so the author can add the template or remove the data file. */
export interface OrphanVariantMessage {
  type: "orphan-variant";
  variantPath: string;
  basePath: string;
}

/** A storefront page changed. `route` names the page ("/guides/setup/"); null means a page was added
 *  or removed, so the nav — and with it every page — changed. */
export interface PageChangedMessage {
  type: "page-changed";
  route: string | null;
  /** The generation this message bumped the server to (PD_GENERATION_HEADER); set by the server. */
  generation?: string;
}

/** The design tokens may have changed (TokensAnswer, mcp.ts): a DTCG file was saved, added or removed, or the base
 *  layer or a theme was compiled again. Sent whatever is on screen. Not a reload message: it moves no generation, so
 *  a storefront page never reloads for it. */
export interface TokensChangedMessage {
  type: "tokens-changed";
}

export type HmrMessage = HelloMessage | ContentSwapMessage | ErrorMessage | CssLinkSwapMessage | TreeChangedMessage | CollisionMessage
  | OrphanVariantMessage | PageChangedMessage | TokensChangedMessage;

/** First frame on every connection. Lets the shell detect a protocol mismatch with the server. */
export interface HelloMessage {
  type: "hello";
  protocol: number;
  /** The current live-reload generation (PD_GENERATION_HEADER). */
  generation?: string;
}

export interface ContentSwapMessage {
  type: "content-swap";
  componentId: ComponentId;
  // No HTML payload: the iframe re-points/reloads its standalone document URL.
  /** The generation this message bumped the server to (PD_GENERATION_HEADER); set by the server. */
  generation?: string;
}

export interface ErrorMessage {
  type: "error";
  /** Which pipeline failed — keeps build errors from masquerading as render errors. */
  scope: "build" | "render";
  /** Component-scoped where known (e.g. a missing partial in this component). */
  componentId?: ComponentId;
  /** A legible, already-formatted message (per M1: not a raw Handlebars stack trace). */
  message: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Notes for implementers
// ─────────────────────────────────────────────────────────────────────────────
//
// • Theme is a CLIENT concern: the shell stores the active theme in sessionStorage and
//   sets `data-theme` on the preview document body. It is NOT in this protocol — the
//   server doesn't need to know which theme the client is previewing. (Theme CSS files
//   themselves are served as static assets via the existing M1 theme-swap mechanism.)
//   NOTE this is the COMPONENT theme (#2 of the three theming systems, see docs/development/architecture.md);
//   the syntax-highlighter theme (#3) follows OS prefers-color-scheme and is also not here.
//
// • Routing is a CLIENT concern: `/atoms/button` (component), `/atoms` and `/atoms/input`
//   (folder overviews, M4.3) are History-API routes in the SPA. The data API is addressed by
//   id / folder path, not by the SPA URL. Deep-linking = the shell reads the path on mount and
//   fetches /api/component/:id or /api/overview/:path, and opens ancestor tree nodes.
//
// • Layout precedence (M4.2) is RESOLVED server-side: category default ← category index.md
//   frontmatter ← component override. The shell consumes the final LayoutMode on
//   ComponentDetail / FolderOverview(Item) / TreeNode and never re-derives it.
//
// • Tree (M4.3): recursive, rendered as native <details>/<summary> + <ul>/<li>. hasOverview is
//   true for group/category folders with ≥1 public component, with or without an index.md. Private components are nested
//   under their owner and hidden by default behind a show-internals toggle.
//
// • If implementing the shell reveals a gap here — e.g. the data API can't express a
//   `.json`-less component cleanly (it can: ComponentSource.json is optional), or a
//   multi-instance preview document needs addressing for later snapshots — stop and
//   extend this contract deliberately rather than working around it in one package.