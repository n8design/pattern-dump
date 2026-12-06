// The Inspector's Tokens tab: the design tokens the open component reads (TokenEntry.usedBy, from GET /api/tokens),
// each with its value in every theme and scheme as text beside a swatch or sample, its description or "No
// description", and a link to the full list (stage/tokens-view.ts). VIEW ONLY: the tokens are the server's.
//
// The answer is kept until a save that can change it (tokens-changed, a stylesheet or template change: hmr.ts calls
// dropTokens), so moving between components reads it once.

import { WORKBENCH_ROUTES, type TokenEntry, type TokensAnswer } from "@pattern-dump/contracts";
import { dom } from "../core/dom.js";
import { routeHref } from "../core/runtime.js";
import { session } from "../core/session.js";
import { store } from "../core/store.js";
import { columnsOf, fetchTokens, mergedColumns, sampleOf } from "../core/tokens.js";

let kept: Promise<TokensAnswer> | null = null;

/** Forget the kept tokens: the next render reads them again. */
export function dropTokens(): void {
  kept = null;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** The tokens component `id` reads (a variant's are its base's), sorted by name. */
export function tokensOf(answer: TokensAnswer, id: string): TokenEntry[] {
  const base = id.split("~")[0]!;
  return answer.tokens.filter(t => t.usedBy.includes(base));
}

/** Render the tab for component `id` into the Inspector. */
/** Counts the renders: only the newest draws, so an answer read before a save never paints over a later one. */
let renders = 0;

export async function renderTokensTab(id: string): Promise<void> {
  const mine = ++renders;
  // While the tokens are read, the tab says so rather than keeping another tab's content.
  if (!kept) {
    dom.panelContent.innerHTML = "";
    dom.panelContent.append(el("p", "rel-empty", "Reading the tokens…"));
  }
  let answer: TokensAnswer;
  try {
    answer = await (kept ??= fetchTokens().catch(e => { kept = null; throw e; }));
  } catch (e) {
    if (mine !== renders || store.local.panelTab !== "tokens") return;
    const p = el("p", "audit-error", `The tokens could not be read: ${e instanceof Error ? e.message : String(e)}. Reopen the tab to retry.`);
    p.setAttribute("role", "alert");
    dom.panelContent.innerHTML = "";
    dom.panelContent.append(p);
    return;
  }
  // A newer render, another component or another tab came while the tokens were read.
  if (mine !== renders || store.local.panelTab !== "tokens" || session.current?.id !== id) return;
  const section = el("section", "tokens-tab");
  section.setAttribute("aria-labelledby", "tokens-tab-title");
  const h = el("h3", "rel-group-heading", "Tokens this component reads");
  h.id = "tokens-tab-title";
  section.append(h);

  const read = tokensOf(answer, id);
  if (read.length === 0) {
    section.append(el("p", "rel-empty", "It reads no design token."));
  } else {
    const columns = columnsOf(answer);
    const list = el("ul", "tokens-tab-list");
    list.setAttribute("role", "list");
    for (const t of read) {
      const li = el("li", "tokens-tab-item");
      li.dataset.token = t.name;
      const name = el("h4", "tokens-tab-name");
      name.append(el("code", "token-name-text", t.name));
      li.append(name);
      const values = el("dl", "tokens-tab-values");
      // A value two themes share is shown once, under both their names (#306). The tab doesn't say why a value can't be
      // resolved, so two such values are the same here.
      for (const { columns: [c], label } of mergedColumns(columns, [t], { problems: false })) {
        const row = t.values.find(v => v.theme === c!.theme && v.scheme === c!.scheme);
        values.append(el("dt", "tokens-tab-theme", label));
        const dd = el("dd", "tokens-tab-value");
        if (!row) dd.append(el("span", "token-none", "Not in this theme"));
        else if (row.value === null) dd.append(el("span", "token-none", "Can't resolve"));
        else {
          const line = el("span", "token-value-line");
          const sample = sampleOf(t, row.value);
          if (sample) line.append(sample);
          line.append(el("code", "token-value-text", row.value));
          dd.append(line);
        }
        values.append(dd);
      }
      li.append(values);
      if (t.deprecated !== false) {
        li.append(el("p", "token-deprecated", typeof t.deprecated === "string" ? `Deprecated: ${t.deprecated}` : "Deprecated"));
      }
      if (t.description !== null) li.append(el("p", "tokens-tab-description", t.description));
      else {
        const missing = el("p", "token-undescribed");
        const glyph = el("span", "token-undescribed-glyph", "▲");
        glyph.setAttribute("aria-hidden", "true");
        missing.append(glyph, "No description");
        li.append(missing);
      }
      list.append(li);
    }
    section.append(list);
  }
  const all = el("a", "tokens-tab-all", "All tokens");
  all.href = routeHref(WORKBENCH_ROUTES.tokens);
  section.append(all);

  dom.panelContent.innerHTML = "";
  dom.panelContent.append(section);
}
