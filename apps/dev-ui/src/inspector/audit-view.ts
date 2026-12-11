// Corpus diagnostics audit view — the right-panel Audit facet.
//
// VIEW ONLY. Fetches the shipped bipartite graph from GET /api/audit and renders the SHARED
// `buildAuditRollup` (from @pattern-dump/contracts — the same builder the `pd audit` CLI uses, so the
// two never drift). No detection, no derivation here: the rollup is computed by the one builder; this
// module is a DOM renderer over it.
//
// Selection-INDEPENDENT: the facet shows the whole corpus, never the selected component. It stays
// mounted across component navigation and only refetches on open / on an HMR content change (Commit 5).

import type { AuditResponse, AuditRollup, AuditScopeItem } from "@pattern-dump/contracts";
import { buildAuditRollup, PD_ROUTES, WORKBENCH_ROUTES } from "@pattern-dump/contracts";
import { routeHref, runtime } from "../core/runtime.js";

// NOTE on severity: the shipped `AuditRollup` deliberately does NOT carry per-occurrence severity
// (buildAuditRollup drops it from rulesByBlast/perComponent — the CLI report is blast-radius + tag
// oriented, not severity-oriented). So this corpus facet is severity-agnostic and does not reuse
// `severityGlyph`; that reuse only applies where the source shape exposes severity (the per-component
// panel). Rendering faithfully = rendering exactly what the rollup carries.
//
// FUTURE (gated on demand, not built): surfacing errors-vs-warnings in the corpus view would be an
// `AuditRollup` extension — add a severity field/rollup in buildAuditRollup (contracts). Cost: it adds
// a field to the rollup, which is the `pd audit --format json` contract, so it needs its own byte-shape
// guard alongside the md snapshot. OPEN QUESTION first: blast radius (component-count) is already the
// honest corpus metric, so severity may belong only in the per-component view — decide the value before
// paying the contract cost.

/** Fetch the graph and build the rollup with the shared builder. Throws on a non-ok response. */
export async function fetchAuditRollup(signal?: AbortSignal): Promise<AuditRollup> {
  const res = await fetch(PD_ROUTES.audit, signal ? { signal } : undefined);
  if (!res.ok) throw new Error(`audit fetch failed: ${res.status}`);
  const graph = (await res.json()) as AuditResponse;
  return buildAuditRollup(graph, {
    ...(graph.subjectSha ? { subjectSha: graph.subjectSha } : {}), ...(graph.style ? { style: graph.style } : {}),
    ...(graph.tokens ? { tokens: graph.tokens } : {}),
  });
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K, cls?: string, text?: string,
): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** Append text to a node, turning `backticked` spans into <code>. Text only — never parsed as HTML. */
function appendWithCode(parent: HTMLElement, text: string): void {
  text.split("`").forEach((part, i) => {
    if (part === "") return;
    parent.appendChild(i % 2 === 1 ? el("code", "audit-scope-code", part) : document.createTextNode(part));
  });
}

/** `[SUBJECT-DEBT]` / `[PD-GAP]` badge — the attribution that makes a corpus number defensible. */
function tagBadge(tag: string): HTMLSpanElement {
  const s = el("span", "audit-tag", `[${tag}]`);
  s.dataset.tag = tag;
  return s;
}

/** A navigable component id → real `<a href>` to the SPA component route. The route is `/<id>` (the
 *  same path the nav tree links use); `/component/<id>` is the API path, NOT the route. SPA
 *  interception is wired in main.ts; on its own the link still lands correctly via a full nav.
 *  Links navigate; never a button. */
function componentLink(id: string): HTMLAnchorElement {
  const a = el("a", "audit-link", id);
  a.href = routeHref(`/${id.split("/").map(encodeURIComponent).join("/")}`);
  return a;
}

/** Render the rollup into a fresh section element. Pure DOM construction (no innerHTML with
 *  finding text — messages/ids are arbitrary subject content, set via textContent). */
export function renderAuditView(rollup: AuditRollup): HTMLElement {
  const section = el("section", "audit-panel");
  section.setAttribute("aria-label", "Corpus diagnostics audit");

  // Headline (the honest claim) + subject sha when pinned.
  const head = el("header", "audit-head");
  head.appendChild(el("p", "audit-headline", rollup.headline));
  if (rollup.subjectSha) head.appendChild(el("p", "audit-sha", rollup.subjectSha));
  // A static build carries the audit as of the build, not as of now — say so.
  if (runtime.mode === "static") {
    head.appendChild(el("p", "audit-sha", `Snapshot from ${new Date(runtime.builtAt).toLocaleString()}`));
  }
  section.appendChild(head);

  // Totals + render-outcome rollup.
  const t = rollup.totals, ro = rollup.renderOutcomes;
  const totals = el("dl", "audit-totals");
  const stat = (label: string, value: string): void => {
    totals.appendChild(el("dt", "audit-stat-label", label));
    totals.appendChild(el("dd", "audit-stat-value", value));
  };
  stat("Components", String(t.components - (t.variants ?? 0)));
  if (t.variants) stat("Variants", String(t.variants));
  stat("Affected", String(t.affected));
  stat("Clean", `${t.cleanPct}%`);
  stat("Defects", String(t.defects));
  stat("Render", `${ro.ok} ok · ${ro.blank} blank · ${ro.error} error`);
  section.appendChild(totals);

  // Rule → components pivot (blast radius; already sorted by the builder).
  section.appendChild(el("h3", "audit-h", "Rules by blast radius"));
  if (rollup.rulesByBlast.length === 0) {
    section.appendChild(el("p", "audit-empty", "No rule findings."));
  } else {
    const ul = el("ul", "audit-rules audit-blast");
    for (const r of rollup.rulesByBlast) {
      const li = el("li", "audit-rule");
      li.appendChild(el("code", "audit-rule-id", `${r.engine}:${r.ruleId}`));
      li.appendChild(el("span", "audit-rule-count", `${r.components} component${r.components === 1 ? "" : "s"} · ${r.occurrences} occ`));
      for (const tag of r.tags) li.appendChild(tagBadge(tag));
      ul.appendChild(li);
    }
    section.appendChild(ul);
  }

  // Component → rules pivot (only components with findings or a non-ok render — the builder filters).
  section.appendChild(el("h3", "audit-h", "Per component"));
  if (rollup.perComponent.length === 0) {
    section.appendChild(el("p", "audit-empty", "No components with findings or a non-ok render."));
  } else {
    const ul = el("ul", "audit-components");
    for (const c of rollup.perComponent) {
      const li = el("li", "audit-component");
      const cHead = el("div", "audit-component-head");
      cHead.appendChild(componentLink(c.id));
      if (c.render !== "ok") {
        const r = el("span", "audit-render", c.render);
        r.dataset.render = c.render;
        cHead.appendChild(r);
      }
      li.appendChild(cHead);

      const findings = el("ul", "audit-findings");
      for (const o of c.occurrences) {
        const f = el("li", "audit-finding");
        f.appendChild(el("code", "audit-finding-rule", `${o.engine}:${o.ruleId}`));
        f.appendChild(tagBadge(o.tag));
        f.appendChild(el("span", "audit-finding-msg", o.message));
        if (o.domPath) f.appendChild(el("code", "audit-finding-path", o.domPath));
        findings.appendChild(f);
      }
      li.appendChild(findings);
      ul.appendChild(li);
    }
    section.appendChild(ul);
  }

  // Style couplings: information beside the findings, never counted, as pd audit lists them (from the project graph).
  // Shown when the audit carries them. Each kind is a table of one fixed shape, component · class · component,
  // so the rows scan down their columns instead of reading as sentences. Components are links.
  if (rollup.style) {
    section.appendChild(el("h3", "audit-h", "Style couplings (information, not defects)"));
    const classCell = (names: Array<{ name: string; selector?: string }>): HTMLTableCellElement => {
      const td = el("td", "audit-coupling-classes");
      for (const c of names) {
        const line = el("span", "audit-coupling-class");
        line.appendChild(el("code", "audit-rule-id", `.${c.name}`));
        td.appendChild(line);
        if (c.selector !== undefined && c.selector !== `.${c.name}`) td.appendChild(el("code", "audit-coupling-selector", c.selector));
      }
      return td;
    };
    const table = (caption: string, head: [string, string, string], rows: Array<[Node, HTMLTableCellElement, Node]>): void => {
      if (rows.length === 0) return;
      section.appendChild(el("h4", "audit-subh", caption));
      const t = el("table", "audit-couplings");
      const tr = el("tr");
      for (const h of head) { const th = el("th", undefined, h); th.scope = "col"; tr.appendChild(th); }
      t.appendChild(el("thead")).appendChild(tr);
      const body = t.appendChild(el("tbody"));
      for (const [a, classes, b] of rows) {
        const row = el("tr");
        const first = el("td"); first.append(a);
        const last = el("td"); last.append(b);
        row.append(first, classes, last);
        body.appendChild(row);
      }
      section.appendChild(t);
    };
    table("Uses another component's classes without including it", ["Component", "Classes", "Owner"],
      rollup.style.borrowed.map(b => [componentLink(b.component), classCell(b.classes.map(name => ({ name }))), componentLink(b.owner)]));
    table("Styles another component's classes", ["Component", "Classes", "Owner"],
      rollup.style.couplings.map(c => {
        const from = el("span");
        from.append(componentLink(c.from), el("span", "audit-coupling-sheet", c.stylesheet));
        return [from, classCell(c.classes), componentLink(c.component)];
      }));
    if (rollup.style.borrowed.length === 0 && rollup.style.couplings.length === 0) {
      section.appendChild(el("p", "audit-empty", "None."));
    }

    // Custom properties declared nowhere (PROPERTY_UNDECLARED): warnings beside the findings, with their own total,
    // never in the defect count (the findings are CSS-invariant; these are CSS).
    section.appendChild(el("h3", "audit-h", "Custom properties declared nowhere (PROPERTY_UNDECLARED: warnings, not in the defect count)"));
    const t = rollup.undeclaredTotals ?? { properties: rollup.style.undeclared.length, components: 0 };
    section.appendChild(el("p", "audit-undeclared-total",
      `${t.properties} ${t.properties === 1 ? "property" : "properties"} in ${t.components} ${t.components === 1 ? "component" : "components"}`));
    const undeclared = el("ul", "audit-rules audit-undeclared");
    for (const u of rollup.style.undeclared) {
      const li = el("li", "audit-rule");
      const sentence = el("span", "audit-finding-msg");
      const selectors = el("span");
      u.selectors.forEach((s, i) => { if (i > 0) selectors.append(", "); selectors.append(el("code", "audit-rule-id", s)); });
      sentence.append(componentLink(u.component), " reads ", el("code", "audit-rule-id", u.property), " without a fallback in ",
        selectors, ", and nothing declares it");
      li.appendChild(sentence);
      undeclared.appendChild(li);
    }
    if (undeclared.childElementCount > 0) section.appendChild(undeclared);
  }

  // The project's design tokens (TOKEN_*): warnings beside the findings, with their own count, never in the defect
  // count. Each finding names its code and token; the notes (no DTCG file, a file that can't be read) follow.
  if (rollup.tokens) {
    const tk = rollup.tokens;
    section.appendChild(el("h3", "audit-h", "Design tokens (TOKEN_UNDESCRIBED, TOKEN_VALUE_MISMATCH, TOKEN_UNDECLARED: warnings, not in the defect count)"));
    const count = `${tk.tokens} ${tk.tokens === 1 ? "token" : "tokens"}`;
    const findings = `${tk.findings.length} ${tk.findings.length === 1 ? "finding" : "findings"}`;
    const total = el("p", "audit-tokens-total");
    total.append(tk.file ? `${count}, described in ` : `${count}, no DTCG file: ${findings}.`);
    if (tk.file) total.append(el("code", "audit-rule-id", tk.file), `: ${findings}.`);
    section.appendChild(total);
    // An action on its own line after the sentence, not a link in it: a full target.
    const open = el("a", "audit-tokens-link", "Open the tokens");
    open.href = routeHref(WORKBENCH_ROUTES.tokens);
    const action = el("p", "audit-tokens-open");
    action.appendChild(open);
    section.appendChild(action);
    const list = el("ul", "audit-rules audit-tokens");
    for (const f of tk.findings) {
      const li = el("li", "audit-rule");
      const sentence = el("span", "audit-finding-msg");
      sentence.append(el("code", "audit-rule-id", f.code), " ", el("code", "audit-rule-id", f.token), `: ${f.message}`);
      li.appendChild(sentence);
      list.appendChild(li);
    }
    for (const n of tk.notes) list.appendChild(el("li", "audit-rule", n));
    if (list.childElementCount > 0) section.appendChild(list);
  }

  // Scope — NOT optional. The number is only meaningful next to what it excludes. A native <details>, closed by
  // default: its summary says what it holds, so the caveat stays one click away. Built from the structured scope, never
  // from formatted text.
  const scope = el("details", "audit-scope");
  scope.appendChild(el("summary", "audit-scope-summary", "Scope: what this count does and does not cover"));
  const scopeList = (label: string, items: AuditScopeItem[], kind: string): void => {
    scope.appendChild(el("p", "audit-scope-label", label));
    const list = el("ul", "audit-scope-list");
    list.dataset.scope = kind;
    for (const item of items) {
      const li = el("li", "audit-scope-item");
      li.appendChild(el("strong", "audit-scope-name", `${item.name}: `));
      appendWithCode(li, item.detail);
      list.appendChild(li);
    }
    scope.appendChild(list);
  };
  scopeList("Covered: static checks on a single render, without browser layout.", rollup.scope.covered, "covered");
  scopeList("Not covered:", rollup.scope.notCovered, "not-covered");
  scope.appendChild(el("p", "audit-scope-note", rollup.scope.note));
  section.appendChild(scope);

  return section;
}
