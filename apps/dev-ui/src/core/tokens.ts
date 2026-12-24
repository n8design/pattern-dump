// The design tokens as the workbench shows them (GET /api/tokens): read by the Tokens view in the Stage
// (stage/tokens-view.ts) and the Inspector's Tokens tab (inspector/tokens-tab.ts), which share these parts.

import { PD_ROUTES, slugLabel, type TokenEntry, type TokensAnswer } from "@pattern-dump/contracts";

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

/** A value column: one theme and scheme, and how it is labelled. */
export interface TokenColumn { theme: string | null; scheme: "light" | "dark"; label: string }

/** The value columns: one per theme and scheme the answer has, in its order (the theme picker's, light before dark),
 *  each named by the label rule as the theme picker names it ("System (light)", "High contrast"). A project without
 *  themes or a dark scheme has one column, "Value". */
export function columnsOf(answer: TokensAnswer): TokenColumn[] {
  const seen = new Map<string, TokenColumn>();
  const twoSchemes = new Set(answer.themes.filter(t => t.scheme === "system").map(t => t.name));
  // A theme's title (themes.titles) when it has one, else its file name as a label.
  const titled = new Map(answer.themes.map(t => [t.name, t.title ?? slugLabel(t.name)]));
  const nameOf = (theme: string) => titled.get(theme) ?? slugLabel(theme);
  for (const t of answer.tokens) {
    for (const v of t.values) {
      const key = `${v.theme ?? ""}\u0000${v.scheme}`;
      if (seen.has(key)) continue;
      const label = v.theme === null ? slugLabel(v.scheme)
        : twoSchemes.has(v.theme) ? `${nameOf(v.theme)} (${v.scheme})` : nameOf(v.theme);
      seen.set(key, { theme: v.theme, scheme: v.scheme, label });
    }
  }
  const columns = [...seen.values()];
  if (columns.length === 1 && columns[0]!.theme === null) columns[0]!.label = "Value";
  return columns;
}

/** What token `t` shows under column `c`: its value, "can't resolve" (with the reason where the view shows it), or
 *  nothing in that theme. */
function shownUnder(t: TokenEntry, c: TokenColumn, problems: boolean): string {
  const row = t.values.find(v => v.theme === c.theme && v.scheme === c.scheme);
  return !row ? "none" : row.value === null ? `unresolved\u0000${problems ? row.problem ?? "" : ""}` : `value\u0000${row.value}`;
}

/** A column as shown: the columns it stands for and their labels, joined. */
export interface ShownColumn { columns: TokenColumn[]; label: string }

/**
 * The columns as shown for `tokens` (#306): columns under which every one of them shows the same are one, labelled
 * with all their labels, a comma between them ("light, system (light)"), so a system theme no longer repeats light and dark. Each keeps
 * the order of its first column. Display only: the answer keeps one value per theme and scheme. `problems: false` for a
 * view that doesn't show why a value can't be resolved (the Inspector's tab): two such values then look the same.
 */
export function mergedColumns(columns: TokenColumn[], tokens: TokenEntry[], o: { problems?: boolean } = {}): ShownColumn[] {
  const merged = new Map<string, TokenColumn[]>();
  for (const c of columns) {
    const key = tokens.map(t => shownUnder(t, c, o.problems ?? true)).join("\u0001");
    merged.set(key, [...merged.get(key) ?? [], c]);
  }
  return [...merged.values()].map(cs => ({ columns: cs, label: cs.map(c => c.label).join(", ") }));
}

/** What a value looks like beside its text: a colour swatch, a length bar or a font sample; none for anything else. */
export function sampleOf(t: TokenEntry, value: string): HTMLElement | null {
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
