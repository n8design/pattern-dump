// The skin takes every colour from its tokens, so a site rebrands it by setting --sk-accent alone. Read
// from the skin's SCSS sources, and the demo component's that the skin dresses, comments removed.
import { describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

const skin = fileURLToPath(new URL("../", import.meta.url));
// The skin's own styles, keyed by their path in it; the demo's, under demo/.
const STYLE_ROOTS: Array<[root: string, prefix: string]> = [[join(skin, "styles"), ""], [join(skin, "demo", "src", "styles"), "demo/"]];
const TOKENS = "site/tokens.scss";
// The demo's design system has a tokens file of its own: an example never gets the skin's base layer, so the demo's
// component reads its tokens from its own (the same values).
const DEMO_TOKENS = "demo/base/tokens.scss";

async function sources(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [styles, prefix] of STYLE_ROOTS) {
    for (const entry of await readdir(styles, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".scss")) continue;
      const file = join(entry.parentPath, entry.name);
      const text = await readFile(file, "utf8");
      out.set(prefix + relative(styles, file), text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""));
    }
  }
  return out;
}

const patterns = join(skin, "patterns");
async function templates(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const entry of await readdir(patterns, { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".hbs")) out.set(entry.name, await readFile(join(entry.parentPath, entry.name), "utf8"));
  }
  return out;
}

// A colour written out, or one mixed from others: both belong in the tokens file.
const COLOUR_LITERAL = /#[0-9a-f]{3,8}\b|\b(?:oklch|oklab|lch|lab|rgba?|hsla?|hwb|color|color-mix|light-dark)\(/gi;

describe("the skin's colours", () => {
  it("are read from the skin and the demo both", async () => {
    const files = [...(await sources()).keys()];
    expect(files).toContain(TOKENS);
    expect(files).toContain("demo/components/callout.scss");
    expect(files).toContain(DEMO_TOKENS);
  });

  it("are written only in the tokens file", async () => {
    const found: string[] = [];
    for (const [file, text] of await sources()) {
      if (file === TOKENS || file === DEMO_TOKENS) continue;
      for (const m of text.matchAll(COLOUR_LITERAL)) found.push(`${file}: ${m[0]}`);
    }
    expect(found).toEqual([]);
  });

  it("use only tokens the tokens file defines", async () => {
    const all = await sources();
    const defined = new Set([...all.get(TOKENS)!.matchAll(/(--sk-[a-z0-9-]+)\s*:/g)].map(m => m[1]));
    // A value a skin template sets on an element, in its style attribute (a title's length), is defined there.
    for (const text of (await templates()).values()) {
      for (const style of text.matchAll(/style="([^"]*)"/g)) for (const m of style[1].matchAll(/(--sk-[a-z0-9-]+)\s*:/g)) defined.add(m[1]);
    }
    const undefinedUses: string[] = [];
    for (const [file, text] of all) {
      for (const m of text.matchAll(/var\(\s*(--sk-[a-z0-9-]+)/g)) if (!defined.has(m[1])) undefinedUses.push(`${file}: ${m[1]}`);
    }
    expect(undefinedUses).toEqual([]);
  });

  it("derive every accent tint from --sk-accent, which is defined once", async () => {
    const tokens = (await sources()).get(TOKENS)!;
    expect([...tokens.matchAll(/--sk-accent\s*:/g)]).toHaveLength(1);
    // Every other token that mixes in a colour, or takes one with relative colour syntax (from …), takes
    // the accent token, not a second literal accent.
    const derived = [...tokens.matchAll(/(--sk-[a-z0-9-]+)\s*:([^;]*(?:color-mix\(|\bfrom\s)[^;]*);/g)];
    expect(derived.length).toBeGreaterThan(0);
    for (const [, name, body] of derived) {
      expect(body, name).toContain("var(--sk-accent)");
      for (const m of body.matchAll(/\bfrom\s+(var\([^)]*\)|[^\s]+)/g)) expect(m[1], name).toBe("var(--sk-accent)");
    }
  });

  it("never use the workbench shell's --pd- properties", async () => {
    const found = [...await sources()].filter(([, text]) => text.includes("--pd-")).map(([file]) => file);
    expect(found).toEqual([]);
  });
});
