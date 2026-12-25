// `pd audit` output formatters.
//
// Pure string builders over the shared `AuditRollup` from @pattern-dump/contracts — the same view
// model the workbench's Audit facet renders, so the CLI report and the UI cannot drift.
//
// No I/O, no server state. `formatAudit` and `AuditFormat` are part of the package's public
// contract (packages/core imports both), so index.ts re-exports them.

import { AUDIT_JSON_VERSION, buildAuditRollup } from "@pattern-dump/contracts";
import type { AuditJson, AuditRollup, AuditScope, AuditStyle, AuditTokens, AuditUnreadKey, AuditXraySkip, DiagnosticsGraph, PatternLabAudit } from "@pattern-dump/contracts";
import { BEHAVIOUR_NAMES } from "./pattern-lab.js";

/** The `pd audit` output formats. The renderers below serialize the shared `AuditRollup`
 *  (now defined in `@pattern-dump/contracts`, so the workbench facet renders from the same builder). */
export type AuditFormat = "md" | "text" | "json";

/** The scope as Markdown: a heading, two lists and the closing note. */
function scopeMarkdown(scope: AuditScope): string[] {
  const item = (i: AuditScope["covered"][number]) => `- **${i.name}:** ${i.detail}`;
  return [
    "## Scope", "",
    "Covered: static checks on a single render, without browser layout.", "",
    ...scope.covered.map(item), "",
    "Not covered:", "",
    ...scope.notCovered.map(item), "",
    scope.note,
  ];
}

/** The scope as plain text: the same content, no Markdown. */
function scopeText(scope: AuditScope): string[] {
  const item = (i: AuditScope["covered"][number]) => `  - ${i.name}: ${i.detail}`;
  return [
    "Scope", "",
    "Covered: static checks on a single render, without browser layout.",
    ...scope.covered.map(item), "",
    "Not covered:",
    ...scope.notCovered.map(item), "",
    scope.note,
  ];
}

/** The style couplings, one line each, in the order the rollup has them: what each component borrows, then whose
 *  classes its stylesheets style. Information, not defects: they are never counted. */
function styleLines(style: AuditStyle, bullet: string, code: (s: string) => string): string[] {
  const lines: string[] = [];
  for (const b of style.borrowed) {
    lines.push(`${bullet}${b.component} uses ${b.classes.map(c => code(`.${c}`)).join(", ")} of ${b.owner} without including it`);
  }
  for (const c of style.couplings) {
    const classes = c.classes.map(x => `${code(`.${x.name}`)} (${code(x.selector)})`).join(", ");
    lines.push(`${bullet}${c.from} styles ${classes} of ${c.component}, in ${c.stylesheet}`);
  }
  return lines;
}

/** The custom properties declared nowhere, one line each: component, property and the rules that read it without a
 *  fallback. A warning beside the findings, never in the defect count. */
function undeclaredLines(style: AuditStyle, bullet: string, code: (s: string) => string): string[] {
  return style.undeclared.map(u =>
    `${bullet}${u.component} reads ${code(u.property)} without a fallback in ${u.selectors.map(code).join(", ")}, and nothing declares it`);
}

/** The section's total: "3 properties in 2 components". */
const undeclaredTotal = (t: NonNullable<AuditRollup["undeclaredTotals"]>): string =>
  `${t.properties} ${t.properties === 1 ? "property" : "properties"} in ${t.components} ${t.components === 1 ? "component" : "components"}`;

/** The token section's heading and its lines: the count and the file, then each finding and each note. Warnings beside
 *  the findings, never in the defect count. */
const TOKENS_HEADING = "Design tokens (TOKEN_UNDESCRIBED, TOKEN_VALUE_MISMATCH, TOKEN_UNDECLARED: warnings, not in the defect count)";
function tokenSummary(t: AuditTokens): string {
  const count = `${t.tokens} ${t.tokens === 1 ? "token" : "tokens"}`;
  const findings = `${t.findings.length} ${t.findings.length === 1 ? "finding" : "findings"}`;
  return t.file ? `${count}, described in ${t.file}: ${findings}.` : `${count}, no DTCG file: ${findings}.`;
}
function tokenLines(t: AuditTokens, bullet: string, code: (s: string) => string): string[] {
  return [
    ...t.findings.map(f => `${bullet}${code(f.code)} ${code(f.token)}: ${f.message}`),
    ...t.notes.map(n => `${bullet}${n}`),
  ];
}

/** Markdown renderer. The part above the scope is guarded by a same-graph→same-md regression test. */
/** The heading of what relies on Pattern Lab compatibility, with its count and what the count is out of (#423):
 *  "12 places rely on Pattern Lab compatibility (compat: "pattern-lab-handlebars"), in all 40 previews", or "…, in 38
 *  of 40 previews; 2 couldn't be checked", so two runs' counts compare like with like. */
export function patternLabHeadline(p: PatternLabAudit): string {
  const n = p.places.length;
  const u = p.unchecked.length;
  const of = u ? `in ${p.previews - u} of ${p.previews} previews; ${u} couldn't be checked` : `in all ${p.previews} previews`;
  return `${n} ${n === 1 ? "place relies" : "places rely"} on Pattern Lab compatibility (compat: "${p.compat}"), ${of}`;
}

/** What relies on Pattern Lab compatibility, one line each (component, behaviour, the file to change), then what
 *  couldn't be checked; and when nothing does, that it can be switched off. */
function patternLabLines(p: PatternLabAudit, bullet: string, code: (s: string) => string): string[] {
  const lines = p.places.map(r => `${bullet}${code(r.component)} · ${BEHAVIOUR_NAMES[r.behaviour]} · ${code(r.file)}`);
  if (p.unchecked.length) {
    lines.push(`${bullet}Not checked, their markup differs on each render (a random id?): ${p.unchecked.map(code).join(", ")}`);
  }
  if (!p.places.length && !p.unchecked.length) lines.push(`${bullet}Nothing relies on it: remove ${code(`compat: "${p.compat}"`)} from the config.`);
  return lines;
}

/** The heading of the front-matter keys Pattern Dump doesn't read (#359): notes, never defects. */
const UNREAD_HEADING = "Front-matter keys Pattern Dump doesn't read (notes, not defects)";

function renderAuditMarkdown(r: AuditRollup): string {
  const lines: string[] = [];
  lines.push(`# Diagnostics audit${r.subjectSha ? ` · ${r.subjectSha}` : ""}`);
  lines.push("");
  lines.push(`**${r.headline}**`);
  lines.push("");
  lines.push(`Render outcomes: ${r.renderOutcomes.ok} ok, ${r.renderOutcomes.blank} blank, ${r.renderOutcomes.error} error.`);
  lines.push("");
  lines.push("## Rules by blast radius (components affected; occurrences secondary)");
  lines.push("");
  lines.push("| rule | components | occurrences | tag |");
  lines.push("| --- | ---: | ---: | --- |");
  for (const rule of r.rulesByBlast) {
    lines.push(`| \`${rule.engine}:${rule.ruleId}\` | ${rule.components} | ${rule.occurrences} | ${rule.tags.join(", ")} |`);
  }
  lines.push("");
  lines.push("## Per component");
  lines.push("");
  for (const c of r.perComponent) {
    lines.push(`### ${c.id}  _(render: ${c.render})_`);
    if (c.occurrences.length === 0) lines.push("- (no defects; render outcome noted above)");
    for (const o of c.occurrences) {
      lines.push(`- \`${o.engine}:${o.ruleId}\` **[${o.tag}]** ${o.message}${o.domPath ? ` · \`${o.domPath}\`` : ""}`);
    }
    lines.push("");
  }
  if (r.style) {
    lines.push("## Style couplings (information, not defects)");
    lines.push("");
    const style = styleLines(r.style, "- ", s => `\`${s}\``);
    lines.push(...(style.length ? style : ["- (none)"]));
    lines.push("");
    lines.push("## Custom properties declared nowhere (PROPERTY_UNDECLARED: warnings, not in the defect count)");
    lines.push("");
    lines.push(`${undeclaredTotal(r.undeclaredTotals!)}.`);
    lines.push("");
    lines.push(...undeclaredLines(r.style, "- ", s => `\`${s}\``));
    if (r.style.undeclared.length) lines.push("");
  }
  if (r.tokens) {
    lines.push(`## ${TOKENS_HEADING}`);
    lines.push("");
    lines.push(tokenSummary(r.tokens));
    lines.push("");
    const t = tokenLines(r.tokens, "- ", s => `\`${s}\``);
    lines.push(...t);
    if (t.length) lines.push("");
  }
  if (r.patternLab) {
    lines.push(`## ${patternLabHeadline(r.patternLab)}`);
    lines.push("");
    lines.push(...patternLabLines(r.patternLab, "- ", s => `\`${s}\``));
    lines.push("");
  }
  if (r.unreadKeys?.length) {
    lines.push(`## ${UNREAD_HEADING}`);
    lines.push("");
    lines.push(...r.unreadKeys.map(k => `- \`${k.file}:${k.line}\` ${k.message}`));
    lines.push("");
  }
  if (r.xraySkipped?.length) {
    lines.push(`## ${xrayHeading(r.xraySkipped.length)}`);
    lines.push("");
    lines.push(...r.xraySkipped.map(s => `- \`${s.component}\` · ${XRAY_PROBLEMS[s.problem]} · \`${s.file}\``));
    lines.push("");
  }
  lines.push(...scopeMarkdown(r.scope));
  lines.push("");
  return lines.join("\n");
}

/** Plain-text renderer — the same information, Markdown stripped; the headline and scope included. */
function renderAuditText(r: AuditRollup): string {
  const lines: string[] = [];
  lines.push(`Diagnostics audit${r.subjectSha ? ` · ${r.subjectSha}` : ""}`);
  lines.push("");
  lines.push(r.headline);
  lines.push("");
  lines.push(`Render outcomes: ${r.renderOutcomes.ok} ok, ${r.renderOutcomes.blank} blank, ${r.renderOutcomes.error} error.`);
  lines.push("");
  lines.push("Rules by blast radius (components affected; occurrences secondary):");
  if (r.rulesByBlast.length === 0) lines.push("  (none)");
  for (const rule of r.rulesByBlast) {
    lines.push(`  ${rule.engine}:${rule.ruleId} · components ${rule.components}, occurrences ${rule.occurrences} [${rule.tags.join(", ")}]`);
  }
  lines.push("");
  lines.push("Per component:");
  if (r.perComponent.length === 0) lines.push("  (no components with findings or non-ok render)");
  for (const c of r.perComponent) {
    lines.push(`  ${c.id} (render: ${c.render})`);
    if (c.occurrences.length === 0) lines.push("    (no defects; render outcome noted above)");
    for (const o of c.occurrences) {
      lines.push(`    ${o.engine}:${o.ruleId} [${o.tag}] ${o.message}${o.domPath ? ` · ${o.domPath}` : ""}`);
    }
  }
  lines.push("");
  if (r.style) {
    lines.push("Style couplings (information, not defects):");
    const style = styleLines(r.style, "  ", s => s);
    lines.push(...(style.length ? style : ["  (none)"]));
    lines.push("");
    lines.push(`Custom properties declared nowhere (PROPERTY_UNDECLARED: warnings, not in the defect count): ${undeclaredTotal(r.undeclaredTotals!)}`);
    lines.push(...undeclaredLines(r.style, "  ", s => s));
    lines.push("");
  }
  if (r.tokens) {
    lines.push(`${TOKENS_HEADING}: ${tokenSummary(r.tokens)}`);
    lines.push(...tokenLines(r.tokens, "  ", s => s));
    lines.push("");
  }
  if (r.patternLab) {
    lines.push(`${patternLabHeadline(r.patternLab)}:`);
    lines.push(...patternLabLines(r.patternLab, "  ", s => s));
    lines.push("");
  }
  if (r.unreadKeys?.length) {
    lines.push(`${UNREAD_HEADING}:`);
    lines.push(...r.unreadKeys.map(k => `  ${k.file}:${k.line}: ${k.message}`));
    lines.push("");
  }
  if (r.xraySkipped?.length) {
    lines.push(`${xrayHeading(r.xraySkipped.length)}:`);
    lines.push(...r.xraySkipped.map(s => `  ${s.component} · ${XRAY_PROBLEMS[s.problem]} · ${s.file}`));
    lines.push("");
  }
  lines.push(...scopeText(r.scope));
  lines.push("");
  return lines.join("\n");
}

/** JSON renderer: the rollup with its version first, so a reader can tell a shape it doesn't know (AUDIT_JSON_VERSION).
 *  Distinct from the raw bipartite graph JSON, which is persisted separately and reachable via its printed path. */
function renderAuditJson(r: AuditRollup): string {
  return JSON.stringify({ version: AUDIT_JSON_VERSION, ...r } satisfies AuditJson, null, 2);
}

/** How the report says why X-ray skips a component. */
const XRAY_PROBLEMS: Record<AuditXraySkip["problem"], string> = { "several-roots": "several roots", "text-only": "text only" };

/** The X-ray section's heading (site.xray): the components it can't mark, and why. */
function xrayHeading(n: number): string {
  return `${n} ${n === 1 ? "component" : "components"} X-ray can't mark, as ${n === 1 ? "its" : "their"} root isn't one element (site.xray)`;
}

/** Serialize the audit report in the requested format. `md`/`text`/`json` all render one rollup. */
export function formatAudit(
  graph: DiagnosticsGraph, format: AuditFormat = "md",
  opts: { subjectSha?: string; style?: AuditStyle; tokens?: AuditTokens; patternLab?: PatternLabAudit; unreadKeys?: AuditUnreadKey[]; xraySkipped?: AuditXraySkip[] } = {},
): string {
  const rollup = buildAuditRollup(graph, opts);
  return format === "json" ? renderAuditJson(rollup)
    : format === "text" ? renderAuditText(rollup)
    : renderAuditMarkdown(rollup);
}

/** Format the diagnostics graph as the `pd audit` Markdown report: headline, rules sorted by blast
 *  radius (component-count; occurrences secondary), per-component list, and the scope.
 *  Retained for back-compat; identical to `formatAudit(graph, "md", opts)`. */
export function formatAuditReport(graph: DiagnosticsGraph, opts: { subjectSha?: string } = {}): string {
  return renderAuditMarkdown(buildAuditRollup(graph, opts));
}

