// pd dev tells the workbench when the design tokens may have changed (tokens-changed, PR B of design tokens as data):
// a save of the DTCG file, in the styles folder or where styles.tokens names it, and a save of the base layer or a
// theme, with no component open too. A component's own stylesheet changes no token: no message. The message moves no
// generation, so a storefront page never reloads for it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@pattern-dump/config";
import type { TokensAnswer } from "@pattern-dump/contracts";
import { pdScratchDir } from "../src/scratch.js";
import { Bench, closeAll } from "./watch-harness.js";
import { save } from "../../../test-support/save.js";

const TOKENS = '{"type":"tokens-changed"}';
let tmp = "";
const roots: string[] = [];
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-tokens-watch-")); });
afterAll(async () => {
  await closeAll();
  for (const r of roots) await rm(pdScratchDir(r), { recursive: true, force: true });
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

async function project(name: string, tokensFile?: string, inStyles?: string): Promise<Bench> {
  const root = join(tmp, name);
  roots.push(root);
  for (const [rel, text] of Object.entries({
    "src/patterns/atoms/chip/chip.hbs": `<span class="tk-chip">Chip</span>\n`,
    "src/styles/main.scss": `@use "base/tokens";\n@use "atoms/chip";\n`,
    "src/styles/base/_tokens.scss": `:root {\n  --color-text: #111111;\n}\n`,
    "src/styles/atoms/_chip.scss": `.tk-chip {\n  color: var(--color-text);\n}\n`,
    "themes/dark.theme.scss": `[data-theme="dark"] {\n  color-scheme: dark;\n}\n`,
  })) await save(join(root, rel), text);
  // A file styles.tokens names is there before pd dev starts.
  if (tokensFile) await save(join(root, tokensFile), `{}\n`);
  // The styles folder's own DTCG file, there before pd dev starts, as test-bench's is.
  if (inStyles !== undefined) await save(join(root, "src/styles/design.tokens.json"), inStyles);
  const b = new Bench(root, null);
  await b.start(defineConfig({
    sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
    styles: { strategy: "parallel", dir: "./src/styles", entry: "main.scss", ...(tokensFile ? { tokens: tokensFile } : {}) },
    themes: { dir: "./themes", default: "dark" },
  }));
  return b;
}

const tokensOf = async (b: Bench): Promise<TokensAnswer> => (await (await fetch(`${b.origin}/api/tokens`)).json()) as TokensAnswer;

describe("tokens-changed", () => {
  it("is sent for the DTCG file in the styles folder, and /api/tokens then has its description", async () => {
    const b = await project("in-styles");
    const { messages } = await b.step(() => b.create("src/styles/design.tokens.json", `{"color":{"text":{"$description":"Body text."}}}\n`));
    expect(messages).toEqual([TOKENS]);
    expect((await tokensOf(b)).tokens.find(t => t.name === "--color-text")?.description).toBe("Body text.");
    const edited = await b.step(() => b.create("src/styles/design.tokens.json", `{"color":{"text":{"$description":"Ink."}}}\n`));
    expect(edited.messages).toEqual([TOKENS]);
    expect((await tokensOf(b)).tokens.find(t => t.name === "--color-text")?.description).toBe("Ink.");
    await b.close();
  }, 60_000);

  it("is sent for a DTCG file styles.tokens names outside every watched folder", async () => {
    const b = await project("outside", "design/tokens.json");
    const { messages } = await b.step(() => b.create("design/tokens.json", `{"color":{"text":{"$description":"Body text."}}}\n`));
    expect(messages).toEqual([TOKENS]);
    expect((await tokensOf(b)).tokens.find(t => t.name === "--color-text")?.description).toBe("Body text.");
    await b.close();
  }, 60_000);

  it("is sent for a base-layer save and a theme save with no component open, and for no component's stylesheet", async () => {
    const b = await project("styles");
    // A warm style build, as a workbench that has shown the tokens has.
    await tokensOf(b);
    const base = await b.step(() => b.create("src/styles/base/_tokens.scss", `:root {\n  --color-text: #222222;\n}\n`));
    expect(base.messages).toContain(TOKENS);
    expect((await tokensOf(b)).tokens.find(t => t.name === "--color-text")?.values[0]?.value).toBe("#222222");
    const theme = await b.step(() => b.create("themes/dark.theme.scss", `[data-theme="dark"] {\n  color-scheme: dark;\n  --color-text: #eeeeee;\n}\n`));
    expect(theme.messages).toContain(TOKENS);
    const own = await b.step(() => b.create("src/styles/atoms/_chip.scss", `.tk-chip {\n  color: var(--color-text);\n  padding: 0;\n}\n`));
    expect(own.messages).not.toContain(TOKENS);
    await b.close();
  }, 60_000);
});

// A save by rename (test-support save(), and how vim and other editors save) replaces the file's inode; a file
// removed and made again at once (git checkout, git stash pop) does too. Each must reach the workbench (#313).
describe("tokens-changed after a DTCG file is replaced (#313)", () => {
  const described = (text: string) => `{"color":{"text":{"$description":"${text}"}}}\n`;
  const description = async (b: Bench) => (await tokensOf(b)).tokens.find(t => t.name === "--color-text")?.description;

  it("is sent for each save by rename of a file there when pd dev starts", async () => {
    const b = await project("renamed", undefined, "{}\n");
    for (const text of ["First.", "Second.", "Third.", "Fourth.", "Fifth."]) {
      const { messages } = await b.step(() => b.create("src/styles/design.tokens.json", described(text)));
      expect(messages, text).toEqual([TOKENS]);
      expect(await description(b), text).toBe(text);
    }
    await b.close();
  }, 120_000);

  it("is sent for a file removed and made again at once", async () => {
    const b = await project("remade", undefined, described("Before."));
    const { messages } = await b.step(async () => {
      await b.remove("src/styles/design.tokens.json");
      await b.create("src/styles/design.tokens.json", described("Made again."));
    });
    expect(messages).toContain(TOKENS);
    expect(await description(b)).toBe("Made again.");
    await b.close();
  }, 60_000);

  it("is sent for a file removed, then made again in a later save", async () => {
    const b = await project("removed", undefined, described("Before."));
    const removed = await b.step(() => b.remove("src/styles/design.tokens.json"));
    expect(removed.messages).toEqual([TOKENS]);
    expect(await description(b)).toBe(null);
    const made = await b.step(() => b.create("src/styles/design.tokens.json", described("Made again.")));
    expect(made.messages).toEqual([TOKENS]);
    expect(await description(b)).toBe("Made again.");
    await b.close();
  }, 60_000);
});
