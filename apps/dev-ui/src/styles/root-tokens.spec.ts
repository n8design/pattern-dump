import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile } from "sass";
import { describe, expect, it } from "vitest";

// The frame's colour tokens as compiled: each one light-dark(<light>, <dark>). The dark pass left the light frame as
// it was, apart from the control edges and focus/active outlines raised to 3:1 (docs/development/palette.md); these
// tests hold the light values there, and keep a token from going back to a stub (the same value twice).

const { css } = compile(fileURLToPath(new URL("./shell.scss", import.meta.url)));
const root = css.match(/:root\s*\{([^}]*)\}/)![1]!.replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = new Map([...root.matchAll(/(--pd-[a-z-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));

/** The two arguments of a light-dark() value, split at its top-level comma. */
function lightDark(value: string): [string, string] | null {
  const m = value.match(/^light-dark\((.*)\)$/);
  if (!m) return null;
  let depth = 0;
  for (let i = 0; i < m[1]!.length; i++) {
    const c = m[1]![i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) return [m[1]!.slice(0, i).trim(), m[1]!.slice(i + 1).trim()];
  }
  return null;
}

describe("the frame's colour tokens", () => {
  it("follow the system setting, and the previews keep their own scheme", () => {
    expect(root).toMatch(/color-scheme:\s*light dark;/);
    expect(tokens.get("--pd-preview-scheme")).toBe("light");
  });

  it("keep the light values the frame had before the dark pass", () => {
    const light: Record<string, string> = {
      "--pd-surface": "#F4F7FA",
      "--pd-border-rest": "#D4DAE0",
      "--pd-ink": "#3B4B59",
      "--pd-link": "oklch(53% 0.14 255deg)",
      "--pd-link-hover": "color-mix(in oklch, var(--pd-link), black 20%)",
      "--pd-accent": "var(--pd-brand)",
      // Raised to 3:1 in the dark pass (Stefan, 2026-12-01): the edges of controls and focus/active outlines.
      "--pd-border-control": "oklch(64% 0.018 242.5deg)",
      "--pd-border-active": "oklch(61% 0.018 242.5deg)",
    };
    for (const [name, value] of Object.entries(light)) expect(lightDark(tokens.get(name) ?? "")?.[0], name).toBe(value);
    expect(tokens.get("--pd-brand")).toBe("#CD0B0B");
    expect(tokens.get("--pd-warning")).toBe("oklch(72% 0.16 65deg)");
    expect(tokens.get("--pd-ink-muted")).toBe("color-mix(in srgb, var(--pd-ink) 80%, transparent)");
    // Removed in 1.0 (Stefan, 2026-12-03): the pink/brown dividers are the neutral hairline now, and the on-accent ink
    // had no use left.
    for (const gone of ["--pd-warm-sand", "--pd-divider", "--pd-accent-ink"]) expect(tokens.has(gone), gone).toBe(false);
  });

  it("give every focus ring its own colour (Stefan, 1.0): #2a637f light, #318eb1 dark", () => {
    expect(lightDark(tokens.get("--pd-focus") ?? "")).toEqual(["oklch(47.4% 0.074 233deg)", "oklch(60.8% 0.1 227deg)"]);
    expect(tokens.get("--pd-focus-width")).toBe("0.0625rem");
    expect(tokens.get("--pd-focus-offset")).toBe("0.125rem");
  });

  it("have a dark value of their own: none is a stub", () => {
    const pairs = [...tokens].filter(([, v]) => v.startsWith("light-dark("));
    // The frame's scheme-dependent colours, by name: one added or removed fails here until this list says so.
    expect(pairs.map(([n]) => n).sort()).toEqual(["--pd-accent", "--pd-border-active", "--pd-border-control",
      "--pd-border-rest", "--pd-focus", "--pd-ink", "--pd-link", "--pd-link-hover", "--pd-surface"]);
    for (const [name, value] of pairs) {
      const split = lightDark(value);
      expect(split, name).not.toBeNull();
      expect(split![1], name).not.toBe(split![0]);
    }
  });
});

describe("the frame's font weights (Stefan, 1.0)", () => {
  const WEIGHTS = { regular: ["400", "400"], medium: ["500", "450"], semibold: ["600", "550"], bold: ["700", "650"] };
  /** The declarations of the first rule whose selector matches, inside an @media prelude when one is given. */
  const block = (selector: RegExp, media?: RegExp): Map<string, string> => {
    const scope = media ? css.slice(css.search(media)) : css;
    const m = scope.match(new RegExp(selector.source + "\\s*\\{([^}]*)\\}"));
    return new Map([...(m?.[1] ?? "").matchAll(/(--pd-font-weight-[a-z]+)\s*:\s*([^;]+);/g)].map((x) => [x[1]!, x[2]!.trim()]));
  };

  it("are tokens on :root, the light values", () => {
    for (const [name, [light]] of Object.entries(WEIGHTS)) expect(tokens.get(`--pd-font-weight-${name}`), name).toBe(light);
  });

  it("resolve to the lighter dark values under both dark rules: an explicit Dark choice, and a dark system unless Light is chosen", () => {
    const explicit = block(/:root\[data-pd-scheme=dark\]/);
    const system = block(/:root:not\(\[data-pd-scheme=light\]\)/, /@media\s*\(prefers-color-scheme:\s*dark\)/);
    for (const [name, [, dark]] of Object.entries(WEIGHTS)) {
      if (name === "regular") continue; // 400 in both: lighter would thin the body text
      expect(explicit.get(`--pd-font-weight-${name}`), `explicit ${name}`).toBe(dark);
      expect(system.get(`--pd-font-weight-${name}`), `system ${name}`).toBe(dark);
    }
  });

  it("leave no literal font-weight in the workbench's styles: every one is a token", () => {
    const dir = fileURLToPath(new URL("./regions/", import.meta.url));
    const literals: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".scss"))) {
      readFileSync(dir + file, "utf8").split("\n").forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, "");
        const m = code.match(/font-weight\s*:\s*([^;]+);/);
        if (m && !/^var\(--pd-font-weight-[a-z]+\)$/.test(m[1]!.trim())) literals.push(`${file}:${i + 1} ${m[1]!.trim()}`);
      });
    }
    expect(literals).toEqual([]);
  });
});

