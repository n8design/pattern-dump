// The Tokens view: every design token in the Stage (GET /api/tokens, the MCP tool `tokens`'s answer), a table per
// group (the DTCG group, or the name's first word without one). Each row: the token and where it is declared, its
// value in every theme and scheme (a swatch for a colour, a sample for a length or a font, always with the value as
// text beside it), its description, and the components that read it. A filter, and "Only undescribed".
//
// VIEW ONLY: the values, findings and readers are the server's (tokens.ts). Below 40em of Stage width (60em with more
// than four value columns) the rows stack, each value under its theme's name, so 200% text never scrolls sideways.

import { PD_ROUTES, type TokenEntry, type TokensAnswer } from "@pattern-dump/contracts";
import { routeHref } from "../core/runtime.js";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** The tokens, from the server. Throws on a response that isn't ok. */
export async function fetchTokens(): Promise<TokensAnswer> {
  const res = await fetch(PD_ROUTES.tokens);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json() as TokensAnswer;
}

/** A token's group: its DTCG group (the path without its last part), else its name's first word. */
export function groupOf(t: TokenEntry): string {
  if (t.path) return t.path.includes(".") ? t.path.slice(0, t.path.lastIndexOf(".")) : t.path;
  return t.name.slice(2).split(/[-_]/)[0] || t.name;
}

/** The value columns: one per theme and scheme the answer has, in its order. */
function columnsOf(answer: TokensAnswer): Array<{ theme: string | null; scheme: "light" | "dark"; label: string }> {
  const seen = new Map<string, { theme: string | null; scheme: "light" | "dark"; label: string }>();
  const twoSchemes = new Set(answer.themes.filter(t => t.scheme === "system").map(t => t.name));
  for (const t of answer.tokens) {
    for (const v of t.values) {
      const key = `${v.theme ?? ""}\u0000${v.scheme}`;
      if (seen.has(key)) continue;
      const label = v.theme === null ? v.scheme : twoSchemes.has(v.theme) ? `${v.theme} (${v.scheme})` : v.theme;
      seen.set(key, { theme: v.theme, scheme: v.scheme, label });
    }
  }
  return [...seen.values()];
}

/** What a value looks like beside its text: a colour swatch, a length bar or a font sample; none for anything else. */
function sampleOf(t: TokenEntry, value: string): HTMLElement | null {
  const type = t.type ?? "";
  const supports = (prop: string): boolean => typeof CSS !== "undefined" && CSS.supports(prop, value);
  if ((type === "color" || type === "") && supports("color")) {
    const s = el("span", "token-swatch");
    s.style.setProperty("--token-sample", value);
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  if ((type === "dimension" || type === "") && /\d/.test(value) && supports("inline-size")) {
    const s = el("span", "token-length");
    s.style.setProperty("--token-sample", value);
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  if ((type === "fontFamily" || (type === "" && /^--font/.test(t.name))) && supports("font-family")) {
    const s = el("span", "token-font", "Aa");
    s.style.fontFamily = value;
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  return null;
}

function valueCell(t: TokenEntry, row: TokenEntry["values"][number] | undefined, label: string): HTMLTableCellElement {
  const td = el("td", "token-value");
  td.dataset.label = label;
  if (!row) { td.append(el("span", "token-none", "Not in this theme")); return td; }
  if (row.value === null) {
    td.append(el("span", "token-none", "Can't resolve"));
    if (row.problem) td.append(el("span", "token-problem", row.problem));
    return td;
  }
  const sample = sampleOf(t, row.value);
  const line = el("span", "token-value-line");
  if (sample) line.append(sample);
  line.append(el("code", "token-value-text", row.value));
  td.append(line);
  return td;
}

function tokenRow(t: TokenEntry, columns: ReturnType<typeof columnsOf>): HTMLTableRowElement {
  const tr = el("tr", "token-row");
  tr.dataset.token = t.name;
  if (t.description === null) tr.dataset.undescribed = "";
  const name = el("th", "token-name");
  name.scope = "row";
  name.append(el("code", "token-name-text", t.name));
  if (t.path) name.append(el("span", "token-path", t.path));
  const where = t.declared[0];
  if (where) name.append(el("span", "token-where", `${where.file}:${where.line}`));
  if ("package" in t.origin) name.append(el("span", "token-origin", t.origin.package));
  tr.append(name);
  for (const c of columns) tr.append(valueCell(t, t.values.find(v => v.theme === c.theme && v.scheme === c.scheme), c.label));

  const desc = el("td", "token-description");
  desc.dataset.label = "Description";
  if (t.deprecated !== false) {
    desc.append(el("span", "token-deprecated", typeof t.deprecated === "string" ? `Deprecated: ${t.deprecated}` : "Deprecated"));
  }
  if (t.description !== null) {
    desc.append(el("span", "token-description-text", t.description));
  } else {
    // The warning glyph marks it; the words carry the meaning, in the normal ink (--pd-warning is a mark, never text).
    const missing = el("span", "token-undescribed");
    const glyph = el("span", "token-undescribed-glyph", "▲");
    glyph.setAttribute("aria-hidden", "true");
    missing.append(glyph, "No description");
    desc.append(missing);
  }
  tr.append(desc);

  const used = el("td", "token-used-by");
  used.dataset.label = "Used by";
  if (t.usedBy.length === 0) used.append(el("span", "token-none", "No component reads it"));
  else {
    const list = el("ul", "token-used-list");
    list.setAttribute("role", "list");
    for (const id of t.usedBy) {
      const li = el("li");
      const a = el("a", "token-used-link", id);
      a.href = routeHref(`/${id.split("/").map(encodeURIComponent).join("/")}`);
      li.append(a);
      list.append(li);
    }
    used.append(list);
  }
  tr.append(used);
  return tr;
}

/** Render the view into `host`, replacing what it held. */
export function renderTokensView(host: HTMLElement, answer: TokensAnswer): void {
  // Drawn again after a save: what the reader typed or checked, and where focus was, stay.
  const before = host.querySelector<HTMLElement>(".tokens-view");
  const kept = before ? {
    filter: before.querySelector<HTMLInputElement>(".tokens-filter")?.value ?? "",
    only: before.querySelector<HTMLInputElement>(".tokens-only-undescribed")?.checked ?? false,
    focus: document.activeElement === before.querySelector(".tokens-filter") ? "filter"
      : document.activeElement === before.querySelector(".tokens-only-undescribed") ? "only" : null,
  } : null;
  host.innerHTML = "";
  const view = el("section", "tokens-view");
  view.setAttribute("aria-labelledby", "tokens-view-title");
  const head = el("h1", "tokens-title", "Tokens");
  head.id = "tokens-view-title";
  view.append(head);

  const undescribed = answer.tokens.filter(t => t.description === null).length;
  const n = answer.tokens.length;
  view.append(el("p", "tokens-intro", n === 0
    ? "No design tokens: no custom property is declared on :root in the base layer or a theme."
    : `${n} ${n === 1 ? "token" : "tokens"} from the base layer and the themes, ${undescribed} without a description.`));
  if (n === 0) { host.append(view); view.setAttribute("data-pd-ready", ""); return; }

  const tools = el("div", "tokens-tools");
  const filterLabel = el("label", "tokens-filter-label", "Filter");
  const filter = el("input", "tokens-filter");
  filter.type = "search";
  filterLabel.append(filter);
  const onlyLabel = el("label", "tokens-only-label");
  const only = el("input", "tokens-only-undescribed");
  only.type = "checkbox";
  onlyLabel.append(only, `Only undescribed (${undescribed})`);
  const status = el("p", "tokens-status");
  status.setAttribute("role", "status");
  tools.append(filterLabel, onlyLabel);
  view.append(tools, status);

  const columns = columnsOf(answer);
  // More than four value columns need more room before the rows stack (_tokens.scss).
  if (columns.length > 4) view.dataset.wide = "";
  const groups = new Map<string, TokenEntry[]>();
  for (const t of answer.tokens) groups.set(groupOf(t), [...groups.get(groupOf(t)) ?? [], t]);
  const sections: HTMLElement[] = [];
  for (const [i, [group, tokens]] of [...groups].sort(([a], [b]) => a.localeCompare(b)).entries()) {
    const section = el("section", "tokens-group");
    // By position: two group names can't share an id (color.bg and color-bg would by their names).
    const id = `tokens-group-${i}`;
    section.setAttribute("aria-labelledby", id);
    const h2 = el("h2", "tokens-group-title", group);
    h2.id = id;
    const table = el("table", "tokens-table");
    const colgroup = el("colgroup");
    colgroup.append(el("col", "tokens-col-name"), ...columns.map(() => el("col", "tokens-col-value")),
      el("col", "tokens-col-description"), el("col", "tokens-col-used"));
    const thead = el("thead");
    const hr = el("tr");
    for (const text of ["Token", ...columns.map(c => c.label), "Description", "Used by"]) {
      const th = el("th", undefined, text);
      th.scope = "col";
      hr.append(th);
    }
    thead.append(hr);
    const tbody = el("tbody");
    for (const t of tokens) tbody.append(tokenRow(t, columns));
    table.append(colgroup, thead, tbody);
    section.append(h2, table);
    sections.push(section);
    view.append(section);
  }

  const apply = (): void => {
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    for (const section of sections) {
      let any = false;
      section.querySelectorAll<HTMLTableRowElement>("tr.token-row").forEach(tr => {
        const hit = (!only.checked || tr.dataset.undescribed !== undefined) && (q === "" || (tr.textContent ?? "").toLowerCase().includes(q));
        tr.hidden = !hit;
        if (hit) { any = true; shown += 1; }
      });
      section.hidden = !any;
    }
    status.textContent = shown === n ? "" : `Showing ${shown} of ${n} tokens.`;
  };
  filter.addEventListener("input", apply);
  only.addEventListener("change", apply);
  host.append(view);
  if (kept) {
    filter.value = kept.filter;
    only.checked = kept.only;
    apply();
    if (kept.focus === "filter") filter.focus();
    else if (kept.focus === "only") only.focus();
  }
  // Said once it is rendered and its controls listen, as the Stage frame says its document is ready (#274).
  view.setAttribute("data-pd-ready", "");
}
