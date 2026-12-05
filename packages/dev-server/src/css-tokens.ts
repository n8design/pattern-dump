// Custom properties read from compiled CSS: the one walk behind a theme's swatches (themes.ts), the colour tokens of
// the document base layer, which a symbol image's standalone file declares (symbols.ts), and the properties each
// rule reads and declares, for the graph (the end of this file).
//
// A LEAF: postcss over a string, no files, no server state.
//
// `scopedDeclarations` lists every custom property declared in a rule whose selector is in scope, in document
// order, each with the at-rule it sits in: none, `@media (prefers-color-scheme: dark)` or `@supports`. A theme reads
// the last value of each name. `baseTokens` resolves each `--color-*` of `:root` / `html` to a light and a dark value,
// the way a current browser does:
//
//   - `light-dark(a, b)` anywhere gives light `a` and dark `b`;
//   - a declaration inside `@supports` wins over one outside it (it is the one a browser that passes the test uses,
//     the outside one its fallback);
//   - outside `@supports`, a value is light and dark alike, unless `@media (prefers-color-scheme: dark)` declares the
//     same name again, which gives dark;
//   - `var(--x)` is replaced by `--x`'s light or dark value, followed through further `var()`s.
//
// Sass is never read: the values are those of the CSS PD compiled. A value that can't be resolved this way (a cycle,
// a `var()` to an unknown name, `light-dark()` without two values) is reported, not guessed.

import postcss from "postcss";
import selectorParser from "postcss-selector-parser";

export type DeclarationContext = "plain" | "media-dark" | "supports" | "other";

export interface ScopedDeclaration { prop: string; value: string; context: DeclarationContext }

/** Every declaration `wanted` accepts (by default, every custom property) in a rule `inScope` accepts (by its
 *  selectors), in document order. */
export function scopedDeclarations(
  css: string, inScope: (selectors: string[]) => boolean, wanted: (prop: string) => boolean = p => p.startsWith("--"),
): ScopedDeclaration[] {
  const out: ScopedDeclaration[] = [];
  postcss.parse(css).walkRules(rule => {
    if (!inScope(rule.selectors)) return;
    const context = contextOf(rule);
    rule.walkDecls(decl => {
      if (wanted(decl.prop)) out.push({ prop: decl.prop, value: decl.value, context });
    });
  });
  return out;
}

/** The at-rule a rule (or a nested at-rule) sits in, as a declaration's context. */
export function contextOf(rule: postcss.Rule | postcss.AtRule): DeclarationContext {
  let context: DeclarationContext = "plain";
  for (let p = rule.parent; p && p.type !== "root"; p = p.parent) {
    if (p.type !== "atrule") continue;
    const at = p as postcss.AtRule;
    if (at.name === "supports") return "supports";
    if (at.name === "media" && /prefers-color-scheme\s*:\s*dark/i.test(at.params)) context = "media-dark";
    else context = "other";
  }
  return context;
}

export interface TokenValue { light: string; dark: string }

export interface BaseTokens {
  /** Each `--color-*` of `:root` / `html` that resolves, by name. */
  tokens: Map<string, TokenValue>;
  /** Each name that is declared but can't be resolved, with why. */
  unresolved: Map<string, string>;
}

const ROOT = (selectors: string[]): boolean => selectors.some(s => s.trim() === ":root" || s.trim() === "html");

/** The colour tokens of the document base layer: every `--color-*` on `:root` / `html`, as a light and a dark value. */
export function baseTokens(css: string): BaseTokens {
  const { tokens, unresolved } = resolveLayers([scopedDeclarations(css, ROOT)]);
  for (const name of tokens.keys()) if (!name.startsWith("--color-")) tokens.delete(name);
  for (const name of unresolved.keys()) if (!name.startsWith("--color-")) unresolved.delete(name);
  return { tokens, unresolved };
}

/** A selector list in the token scope: one of its selectors is exactly `:root` or `html`. */
export const rootScope = ROOT;

/**
 * Every custom property of `layers` resolved to a light and a dark value, as `baseTokens` resolves them: a later
 * layer that declares a name replaces the earlier layers' declarations of it (a theme over the base layer: its rule
 * comes later, or has a selector that wins), and each layer's own declarations combine as described at the top.
 */
export function resolveLayers(layers: readonly ScopedDeclaration[][]): BaseTokens {
  // Each layer's light and dark value per name, as written: @supports over plain, a dark media query's for dark (a
  // light-dark() value is both). A later layer replaces what it declares: both, or only dark when it declares a name
  // only inside @media (prefers-color-scheme: dark), so a System theme's dark override keeps the base's light value.
  const raw = new Map<string, { light?: string; dark?: string }>();
  for (const layer of layers) {
    const own = new Map<string, { plain?: string; dark?: string; supports?: string }>();
    for (const d of layer) {
      if (d.context === "other") continue;
      const entry = own.get(d.prop) ?? {};
      if (d.context === "supports") entry.supports = d.value;
      else if (d.context === "media-dark") entry.dark = d.value;
      else entry.plain = d.value;
      own.set(d.prop, entry);
    }
    for (const [name, e] of own) {
      const chosen = e.supports ?? e.plain;
      const before = raw.get(name) ?? {};
      if (chosen === undefined) { raw.set(name, { ...before, dark: e.dark! }); continue; }
      const dark = lightDark(chosen) === null && e.supports === undefined && e.dark !== undefined ? e.dark : chosen;
      raw.set(name, { light: chosen, dark });
    }
  }
  // Each name's light and dark value before var() is followed.
  const split = new Map<string, TokenValue>();
  const unresolved = new Map<string, string>();
  for (const [name, e] of raw) {
    if (e.light === undefined) {
      // Only a dark value: there is nothing for light.
      unresolved.set(name, "it is declared only inside @media (prefers-color-scheme: dark)");
      continue;
    }
    const ld = lightDark(e.light);
    if (ld === "invalid") { unresolved.set(name, `light-dark() needs two values: ${e.light}`); continue; }
    const darkRaw = e.dark ?? e.light;
    const darkLd = lightDark(darkRaw);
    if (darkLd === "invalid") { unresolved.set(name, `light-dark() needs two values: ${darkRaw}`); continue; }
    split.set(name, { light: ld ? ld.light : e.light, dark: darkLd ? darkLd.dark : darkRaw });
  }
  const tokens = new Map<string, TokenValue>();
  for (const name of split.keys()) {
    const light = follow(split, name, "light", []);
    const dark = follow(split, name, "dark", []);
    const problem = typeof light === "object" ? light.problem : typeof dark === "object" ? dark.problem : undefined;
    if (problem !== undefined) unresolved.set(name, problem);
    else tokens.set(name, { light: light as string, dark: dark as string });
  }
  return { tokens, unresolved };
}

/** Where a token is declared: the file and line it was written at (from the compile's source map), the rule's
 *  selector and at-rule, and the value as compiled. */
export interface TokenSite { prop: string; value: string; selector: string; context: DeclarationContext; file: string; line: number }

/** Every custom property one top-level node of compiled CSS declares in a rule `inScope` accepts, each where it was
 *  written (`originOf`: a declaration's file and line, null when the source map has none). */
export function declarationSites(
  node: postcss.ChildNode, inScope: (selectors: string[]) => boolean,
  originOf: (decl: postcss.Declaration) => { file: string; line: number } | null,
): TokenSite[] {
  const out: TokenSite[] = [];
  const visit = (rule: postcss.Rule): void => {
    if (!inScope(rule.selectors)) return;
    const context = contextOf(rule);
    for (const decl of rule.nodes ?? []) {
      if (decl.type !== "decl" || !PROPERTY_NAME.test(decl.prop)) continue;
      const at = originOf(decl);
      if (at) out.push({ prop: decl.prop, value: decl.value, selector: rule.selector, context, ...at });
    }
  };
  if (node.type === "rule") visit(node);
  else if (node.type === "atrule") node.walkRules(visit);
  return out;
}

/** `light-dark(a, b)` as its two values; null for any other value; "invalid" when it hasn't two. */
function lightDark(value: string): TokenValue | null | "invalid" {
  const m = /^light-dark\(([\s\S]*)\)$/i.exec(value.trim());
  if (!m) return null;
  const parts = topLevelSplit(m[1]!);
  return parts.length === 2 && parts.every(p => p !== "") ? { light: parts[0]!, dark: parts[1]! } : "invalid";
}

function topLevelSplit(s: string): string[] {
  const parts: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && depth === 0) { parts.push(s.slice(start, i).trim()); start = i + 1; }
  }
  parts.push(s.slice(start).trim());
  return parts;
}

/** A name's value in one mode with every `var()` replaced; a problem when one can't be. */
function follow(split: Map<string, TokenValue>, name: string, mode: "light" | "dark", seen: string[]): string | { problem: string } {
  if (seen.includes(name)) return { problem: `its value refers to itself (${[...seen, name].join(" → ")})` };
  const own = split.get(name);
  if (!own) return { problem: `${seen.length ? `${seen[seen.length - 1]} refers to ${name}, which` : name} is not declared on :root` };
  let problem: string | undefined;
  const value = own[mode].replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (all, ref: string, fallback?: string) => {
    if (problem !== undefined) return all;
    if (!split.has(ref) && fallback !== undefined) return fallback.trim();
    const r = follow(split, ref, mode, [...seen, name]);
    if (typeof r === "object") { problem = r.problem; return all; }
    return r;
  });
  if (problem === undefined && /\bvar\(/.test(value)) problem = `var() it can't follow: ${own[mode]}`;
  return problem !== undefined ? { problem } : value;
}

// ---- Which custom properties a stylesheet reads and declares (the graph's uses-property and declares edges) ----
//
// Read per compiled rule, so a var() a Sass mixin or variable wrote sits on the selector that includes it. A use is
// keyed to the class the rule styles: per complex selector, the classes of the rightmost compound that has one
// (`.card > div` styles inside `.card`); the classes of the compounds before it are its context (`.tile .card`:
// `.card` within `.tile`). A class in a pseudo-class's argument (`:not(.x)`) is neither. A selector with no class at
// all (`:root`, `body`) keys the use to the stylesheet itself (`class: null`).

/** One place a rule reads a property: the class it styles (null: a rule with no class), and the classes it does so
 *  inside, empty for an own use. `fallback`: the default every read of it there gives (`var(--x, 30rem)`: `30rem`),
 *  as written; absent when one read has none, and `selector` is then the first rule that reads it without one. */
export interface PropertyUse { property: string; class: string | null; within: string[]; selector: string; fallback?: string }

/** What a stylesheet's rules read and declare. `uses`: one per property, class and context, the first selector. */
export interface PropertyFacts {
  uses: PropertyUse[];
  declares: Map<string, { selector: string; context: DeclarationContext }>;
}

export const emptyPropertyFacts = (): PropertyFacts => ({ uses: [], declares: new Map() });

const PROPERTY_NAME = /^--[\w-]+$/;

/** Every custom property a value reads, once each, in order: each `var(--x)`, one inside another's fallback too. A
 *  name Sass would build (`--#{$x}`) never reaches compiled CSS, so none is skipped here. */
export function varNames(value: string): string[] {
  return [...new Set(varReads(value).map(r => r.name))];
}

/** Every `var()` in `source`, in order, by its offset: the property it reads and its fallback as written, trimmed
 *  (`var(--x, 30rem)`: `30rem`; `var(--x,)`: the empty string; none without a comma). A scan that matches
 *  parentheses, so a var() inside another's fallback, or inside calc(), is read too (`var(--a, var(--b))` reads --a
 *  with a fallback and --b without). Quoted strings are skipped; a name that isn't one (`--#{$x}`) too. */
export function varReads(source: string): Array<{ name: string; offset: number; fallback?: string }> {
  const out: Array<{ name: string; offset: number; fallback?: string }> = [];
  // A string's contents blanked, offsets kept: nothing in quotes is a var() or a parenthesis.
  const text = source.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, q => `${q[0]}${" ".repeat(q.length - 2)}${q[0]}`);
  const re = /\bvar\(/gi;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let depth = 1, i = m.index + m[0].length, comma = -1;
    for (; i < text.length && depth > 0; i++) {
      const c = text[i]!;
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === "," && depth === 1 && comma < 0) comma = i;
    }
    const close = depth === 0 ? i - 1 : i;
    const name = text.slice(m.index + m[0].length, comma >= 0 ? comma : close).trim();
    if (!PROPERTY_NAME.test(name)) continue;
    out.push({ name, offset: m.index, ...(comma >= 0 ? { fallback: source.slice(comma + 1, close).trim() } : {}) });
  }
  return out;
}

/** Where a selector list's rule applies, per complex selector: the classes it styles and the classes it does so
 *  inside. `classes` empty: a selector with no class. */
const anchorCache = new Map<string, Array<{ classes: string[]; within: string[] }>>();
export function selectorAnchors(selector: string): Array<{ classes: string[]; within: string[] }> {
  const cached = anchorCache.get(selector);
  if (cached) return cached;
  const out: Array<{ classes: string[]; within: string[] }> = [];
  try {
    selectorParser(list => {
      list.each(complex => {
        const compounds: string[][] = [[]];
        for (const node of complex.nodes) {
          if (node.type === "combinator") compounds.push([]);
          else if (node.type === "class") compounds[compounds.length - 1]!.push(node.value);
        }
        let at = compounds.length - 1;
        while (at >= 0 && compounds[at]!.length === 0) at--;
        if (at < 0) { out.push({ classes: [], within: [] }); return; }
        out.push({ classes: [...new Set(compounds[at])], within: [...new Set(compounds.slice(0, at).flat())] });
      });
    }).processSync(selector);
  } catch {
    // A selector postcss-selector-parser can't read: every class-looking token is styled, none is context.
    const classes = [...new Set([...selector.matchAll(/\.([\w-]+)/g)].map(m => m[1]!))];
    out.length = 0;
    out.push({ classes, within: [] });
  }
  if (anchorCache.size >= 20_000) anchorCache.clear();
  anchorCache.set(selector, out);
  return out;
}

/** Add what one rule reads and declares to `facts`: its declarations only, not a nested rule's (each rule is walked
 *  on its own). */
export function addRuleProperties(rule: postcss.Rule, facts: PropertyFacts): void {
  const seen = useKeys(facts);
  // Each property the rule reads, in order, with its fallback: null once one read has none.
  const read = new Map<string, string | null>();
  let context: DeclarationContext | undefined;
  for (const node of rule.nodes ?? []) {
    if (node.type !== "decl") continue;
    if (PROPERTY_NAME.test(node.prop) && !facts.declares.has(node.prop)) {
      facts.declares.set(node.prop, { selector: rule.selector, context: context ??= contextOf(rule) });
    }
    for (const r of varReads(node.value)) {
      const before = read.get(r.name);
      if (before === undefined) read.set(r.name, r.fallback ?? null);
      else if (r.fallback === undefined) read.set(r.name, null);
    }
  }
  if (read.size === 0) return;
  for (const anchor of selectorAnchors(rule.selector)) {
    for (const cls of anchor.classes.length ? anchor.classes : [null]) {
      for (const [property, fallback] of read) {
        const key = `${property}\u0000${cls ?? ""}\u0000${anchor.within.join(" ")}`;
        const use: PropertyUse = { property, class: cls, within: anchor.within, selector: rule.selector, ...(fallback !== null ? { fallback } : {}) };
        const prev = seen.get(key);
        if (!prev) { seen.set(key, use); facts.uses.push(use); continue; }
        // A later rule that reads it without a fallback makes it a use without one, at that rule.
        if (prev.fallback !== undefined && fallback === null) { prev.selector = rule.selector; delete prev.fallback; }
      }
    }
  }
}

/** An `@property --x` rule declares `--x`. */
export function addAtRuleProperty(at: postcss.AtRule, facts: PropertyFacts): void {
  const name = at.params.trim();
  if (at.name.toLowerCase() === "property" && PROPERTY_NAME.test(name) && !facts.declares.has(name)) {
    facts.declares.set(name, { selector: `@property ${name}`, context: contextOf(at) });
  }
}

/** The uses `facts` holds by key, so a later rule adds only what is new, or takes a use's fallback away. Kept per
 *  facts object. */
const keysOf = new WeakMap<PropertyFacts, Map<string, PropertyUse>>();
function useKeys(facts: PropertyFacts): Map<string, PropertyUse> {
  let keys = keysOf.get(facts);
  if (!keys) {
    keys = new Map(facts.uses.map(u => [`${u.property}\u0000${u.class ?? ""}\u0000${u.within.join(" ")}`, u]));
    keysOf.set(facts, keys);
  }
  return keys;
}

/** What a whole stylesheet reads and declares (a theme's compiled CSS, an assets.css file, a template's `<style>`).
 *  Text that doesn't parse gives nothing. `from` names the input: without it PostCSS draws a random id from
 *  Math.random, which would move a project helper's seeded sequence (plain-stylesheets.ts). */
export function propertyFacts(css: string, from: string): PropertyFacts {
  const facts = emptyPropertyFacts();
  let root: postcss.Root;
  try { root = postcss.parse(css, { from }); } catch { return facts; }
  root.walk(node => {
    if (node.type === "rule") addRuleProperties(node, facts);
    else if (node.type === "atrule") addAtRuleProperty(node, facts);
  });
  return facts;
}
