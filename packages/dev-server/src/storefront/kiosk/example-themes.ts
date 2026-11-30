// The themes a component page offers for its examples (FIX-KIOSK-REAL 3): the themes of the root the component comes
// from, never the site skin's. A design system's themes theme its components; a skin's theme themes the site. A root
// is the project ("") or a pattern package (its name).
//
//   - The component's own root's themes, when it has any.
//   - Otherwise (a design system that brings no themes, themed by the project's): every theme except the ones of the
//     root the component pages' layout comes from, the skin.
//   - The default: the project's default theme when it is on the list, else the root's own default, else the first.

import { discoverThemeFiles } from "../../themes.js";

export interface ThemeRoot { dir: string; source?: string; default?: string }

export interface ExampleThemesInput {
  /** The root the documented component comes from. */
  source: string;
  /** The root the component page's layout comes from. */
  layoutSource: string;
  roots: readonly ThemeRoot[];
  order: readonly string[];
  /** The themes the server has compiled: a name not among them is never offered. */
  known: readonly string[];
  defaultTheme: string | undefined;
}

export async function exampleThemes(input: ExampleThemesInput): Promise<{ names: string[]; default: string } | undefined> {
  const sourceOf = new Map(input.roots.map(r => [r.dir, r.source ?? ""]));
  const files = (await discoverThemeFiles(input.roots.map(r => r.dir), input.order)).filter(f => input.known.includes(f.name));
  const own = files.filter(f => sourceOf.get(f.dir) === input.source);
  const names = (own.length ? own : files.filter(f => sourceOf.get(f.dir) !== input.layoutSource)).map(f => f.name);
  if (!names.length) return undefined;
  const rootDefault = input.roots.find(r => (r.source ?? "") === input.source)?.default;
  const pick = [input.defaultTheme, rootDefault].find((n): n is string => n !== undefined && names.includes(n)) ?? names[0]!;
  return { names, default: pick };
}
