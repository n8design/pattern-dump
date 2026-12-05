// The design tokens as the workbench shows them (GET /api/tokens): read by the Tokens view in the Stage
// (stage/tokens-view.ts) and the Inspector's Tokens tab (inspector/tokens-tab.ts), which share these parts.

import { PD_ROUTES, type TokenEntry, type TokensAnswer } from "@pattern-dump/contracts";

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

/** The value columns: one per theme and scheme the answer has, in its order. */
export function columnsOf(answer: TokensAnswer): Array<{ theme: string | null; scheme: "light" | "dark"; label: string }> {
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
