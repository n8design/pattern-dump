// Design tokens as data (tokens.ts) on test/fixtures/tokens: each token's value per theme and scheme (var() followed,
// @supports winning, a theme over the base layer, one value that can't be resolved and says why), where it is
// declared, the components that read it, and what a DTCG file says of it; the three findings, each exactly once; and
// without a DTCG file one note for the undescribed tokens, nothing else. The same answer from pd dev's /api/tokens,
// from its MCP tool `tokens`, and from the project read without a server (pd audit).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { defineConfig, validateConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { buildAuditRollup, type AuditResponse, type TokenEntry, type TokensAnswer } from "@pattern-dump/contracts";
import { formatAudit, startDevServer, type DevServer } from "@pattern-dump/dev-server";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { buildProjectGraphAndTokens } from "../src/graph/standalone.js";
import { resolveServerConfig } from "../src/server-config.js";
import { filterTokens, readDtcg, type ProjectTokens } from "../src/tokens.js";
import { call, httpClient } from "./mcp-client.js";

const root = fileURLToPath(new URL("./fixtures/tokens/", import.meta.url));
const configWith = (tokens?: string | false): PatternDumpConfig => defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles", entry: "main.scss", ...(tokens !== undefined ? { tokens } : {}) },
  themes: { dir: "./themes", default: "light", switch: "stylesheet", order: ["light", "dark", "system"] },
});
const described = configWith("design/described.tokens.json");
const read = (config: PatternDumpConfig): Promise<ProjectTokens> =>
  buildProjectGraphAndTokens(resolveServerConfig(config, root, {}, []), { live: true }).then(r => r.tokens);

let withFile: ProjectTokens;
let withoutFile: ProjectTokens;
beforeAll(async () => {
  [withFile, withoutFile] = await Promise.all([read(described), read(configWith())]);
}, 60_000);

/** A project without themes: the tokens fixture (it has a dark scheme), and tokens-light (it hasn't). */
const noThemes = (dir: string): Promise<ProjectTokens> => buildProjectGraphAndTokens(resolveServerConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles", entry: "main.scss" },
}), fileURLToPath(new URL(`./fixtures/${dir}/`, import.meta.url)), {}, []), { live: true }).then(r => r.tokens);

const token = (answer: TokensAnswer, name: string): TokenEntry => {
  const t = answer.tokens.find(x => x.name === name);
  if (!t) throw new Error(`no token ${name}`);
  return t;
};
const valuesOf = (answer: TokensAnswer, name: string) =>
  token(answer, name).values.map(v => `${v.theme}/${v.scheme}: ${v.value ?? `(${v.problem})`}`);

describe("the tokens and their values", () => {
  it("lists every custom property on :root of the base layer and the themes, any name, sorted", () => {
    expect(withFile.answer.tokens.map(t => t.name)).toEqual([
      "--brand-only", "--color-accent", "--color-border", "--color-ghost", "--color-surface", "--color-text",
      "--font-body", "--loop-a", "--loop-b", "--space-l", "--space-m",
    ]);
    expect(withFile.answer.themes).toEqual([
      { name: "light", scheme: "light" }, { name: "dark", scheme: "dark" }, { name: "system", scheme: "system" },
    ]);
  });

  it("resolves each per theme and scheme: light-dark(), the dark media query, var() chains, calc()", () => {
    expect(valuesOf(withFile.answer, "--color-border")).toEqual([
      "light/light: #111111", "dark/dark: #eeeeee", "system/light: #111111", "system/dark: #eeeeee",
    ]);
    // The system theme overrides it only inside the dark media query: its light value stays the base layer's.
    expect(valuesOf(withFile.answer, "--color-surface")).toEqual([
      "light/light: #ffffff", "dark/dark: #000000", "system/light: #ffffff", "system/dark: #111111",
    ]);
    expect(valuesOf(withFile.answer, "--space-l")[0]).toBe("light/light: calc(1rem * 2)");
  });

  it("gives the value a current browser uses: @supports over its fallback, a theme over the base layer", () => {
    expect(valuesOf(withFile.answer, "--color-accent")).toEqual([
      "light/light: oklch(50% 0.1 250)", "dark/dark: #88aaff", "system/light: oklch(50% 0.1 250)", "system/dark: oklch(50% 0.1 250)",
    ]);
  });

  it("reports a value it can't resolve, and a theme that doesn't declare a token, instead of guessing", () => {
    expect(token(withFile.answer, "--color-ghost").values[0]).toEqual({
      theme: "light", scheme: "light", value: null, problem: "--color-ghost refers to --nowhere, which is not declared on :root",
    });
    expect(valuesOf(withFile.answer, "--brand-only")).toEqual([
      `light/light: (the theme "light" doesn't declare it)`, `dark/dark: (the theme "dark" doesn't declare it)`,
      "system/light: 2px", "system/dark: 2px",
    ]);
  });

  it("with themes.switch attribute, a theme's :root applies in every theme: all its sheets are linked at once", async () => {
    const attribute = await read(defineConfig({ ...described, themes: { ...described.themes!, switch: "attribute" } }));
    expect(valuesOf(attribute.answer, "--brand-only")).toEqual(["light/light: 2px", "dark/dark: 2px", "system/light: 2px", "system/dark: 2px"]);
    // A theme's own [data-theme] rule stays its own.
    expect(valuesOf(attribute.answer, "--color-accent")[1]).toBe("dark/dark: #88aaff");
    expect(valuesOf(attribute.answer, "--color-accent")[0]).toBe("light/light: oklch(50% 0.1 250)");
  });

  it("says where each is declared, file and line as written, and which components read it", () => {
    expect(token(withFile.answer, "--color-accent").declared).toEqual([
      { file: "src/styles/base/_tokens.scss", line: 9, selector: ":root", value: "hsl(210 50% 40%)" },
      { file: "src/styles/base/_tokens.scss", line: 22, selector: ":root", value: "oklch(50% 0.1 250)" },
      { file: "themes/dark.theme.scss", line: 3, selector: "[data-theme=dark]", value: "#88aaff" },
    ]);
    // Two tokens a Sass loop writes from one line, with one value: each has its own declaration.
    expect(token(withFile.answer, "--loop-a").declared).toEqual([{ file: "src/styles/base/_tokens.scss", line: 16, selector: ":root", value: "4px" }]);
    expect(token(withFile.answer, "--loop-b").declared).toEqual([{ file: "src/styles/base/_tokens.scss", line: 16, selector: ":root", value: "4px" }]);
    expect(token(withFile.answer, "--space-m").usedBy).toEqual(["atoms/chip"]);
    expect(token(withFile.answer, "--color-border").usedBy).toEqual(["atoms/chip"]);
    expect(token(withFile.answer, "--color-surface").usedBy).toEqual([]);
  });

  it("lists the base styles that read a token in a rule of no class, by file and selector", () => {
    expect(token(withFile.answer, "--font-body").usedBy).toEqual([]);
    expect(token(withFile.answer, "--font-body").usedByBase).toEqual([{ file: "src/styles/base/_document.scss", selector: "body" }]);
    // A token another one reads on :root (an alias) is read by the base styles too.
    expect(token(withFile.answer, "--color-text").usedByBase).toEqual([{ file: "src/styles/base/_tokens.scss", selector: ":root" }]);
    // A component's own reads stay in usedBy, and a theme's are not listed.
    expect(token(withFile.answer, "--color-border").usedByBase).toEqual([]);
  });
});

describe("with a DTCG file", () => {
  it("takes the description, the type (a group's too), deprecation and the path, an override of the name too", () => {
    expect(token(withFile.answer, "--color-text")).toMatchObject({
      path: "color.text", type: "color", description: "Body text.", deprecated: "Use the theme's ink colour.", origin: { project: true },
    });
    expect(token(withFile.answer, "--space-m")).toMatchObject({ path: "spacing.medium", type: "dimension", description: "The default gap." });
    expect(token(withFile.answer, "--brand-only")).toMatchObject({ path: "brand.only", type: null, deprecated: true });
    expect(token(withFile.answer, "--space-l")).toMatchObject({ path: null, type: null, description: null, deprecated: false });
  });

  it("takes a $value that is the CSS's fallback (outside @supports) as agreeing: no mismatch for color.accent", () => {
    expect(withFile.audit.findings.filter(f => f.token === "--color-accent")).toEqual([]);
  });

  it("finds each of the three exactly once: undescribed, a $value the CSS disagrees with, an entry nothing declares", () => {
    expect(withFile.audit).toEqual({
      tokens: 11, file: "design/described.tokens.json", notes: [],
      findings: [
        { code: "TOKEN_UNDESCRIBED", token: "--space-l", message: "--space-l has no description in design/described.tokens.json" },
        {
          code: "TOKEN_VALUE_MISMATCH", token: "--color-border", path: "color.border",
          message: `color.border in design/described.tokens.json gives #123456, but the CSS gives #111111 in the theme "light": the CSS wins`,
        },
        {
          code: "TOKEN_UNDECLARED", token: "--color-missing", path: "color.missing",
          message: "color.missing in design/described.tokens.json describes --color-missing, which no base layer or theme declares on :root",
        },
      ],
    });
  });

  it("prints them in pd audit's section beside the findings, never in the defect count", () => {
    const graph = { components: [{ id: "atoms/chip", render: "ok" as const }], occurrences: [] } as unknown as Parameters<typeof formatAudit>[0];
    const md = formatAudit(graph, "md", { tokens: withFile.audit });
    expect(md).toContain("## Design tokens (TOKEN_UNDESCRIBED, TOKEN_VALUE_MISMATCH, TOKEN_UNDECLARED: warnings, not in the defect count)");
    expect(md).toContain("11 tokens, described in design/described.tokens.json: 3 findings.");
    expect(md).toContain("- `TOKEN_UNDECLARED` `--color-missing`: color.missing in design/described.tokens.json describes");
    expect(buildAuditRollup(graph, { tokens: withFile.audit }).totals.defects).toBe(0);
  });
});

describe("without a DTCG file", () => {
  it("lists the tokens with their values, none described", () => {
    expect(withoutFile.answer.tokens.map(t => [t.name, t.description, t.path])).toEqual(
      withFile.answer.tokens.map(t => [t.name, null, null]));
    expect(withoutFile.answer.tokens.map(t => t.values)).toEqual(withFile.answer.tokens.map(t => t.values));
  });

  it("is one note for the undescribed tokens, not a finding each", () => {
    expect(withoutFile.audit).toEqual({
      tokens: 11, file: null, findings: [],
      notes: ["11 tokens have no description; describe them in src/styles/design.tokens.json"],
    });
  });

  it("says a file the config names that doesn't exist", async () => {
    const missing = await read(configWith("design/nowhere.tokens.json"));
    expect(missing.audit.notes).toEqual([
      "styles.tokens names design/nowhere.tokens.json, which doesn't exist",
      "11 tokens have no description; describe them in design/nowhere.tokens.json",
    ]);
  });
});

describe("reading a DTCG file", () => {
  it("maps a path to its custom property, and refuses text that isn't an object", () => {
    expect(readDtcg(`{ "a": { "b-c": { "$value": "1px" } } }`)).toEqual([
      { path: "a.b-c", property: "--a-b-c", description: null, type: null, deprecated: false, value: "1px" },
    ]);
    // An alias isn't a value to compare.
    expect(readDtcg(`{ "a": { "$value": "{b}" } }`)[0]).not.toHaveProperty("value");
    expect(() => readDtcg("[]")).toThrow("it is not a JSON object");
  });
});

describe("the MCP tool and /api/tokens", () => {
  let server: DevServer;
  let client: Client;
  beforeAll(async () => {
    server = await startDevServer(validateConfig(described, "tokens"), root, { port: 0, wsPort: 0 });
    client = await httpClient(server.port);
  }, 60_000);
  afterAll(async () => { await client?.close(); await server?.close(); });

  it("/api/tokens is the answer read without a server", async () => {
    const answer = await (await fetch(`http://127.0.0.1:${server.port}/api/tokens`)).json() as TokensAnswer;
    expect(answer).toEqual(withFile.answer);
  });

  it("the workbench's /api/audit carries the token section", async () => {
    const audit = await (await fetch(`http://127.0.0.1:${server.port}/api/audit`)).json() as AuditResponse;
    expect(audit.tokens).toEqual(withFile.audit);
  });

  const ask = async (args: Record<string, unknown>): Promise<TokensAnswer> => {
    const r = await call(client, "tokens", args);
    if (r.error !== undefined) throw new Error(r.error);
    return r.answer as TokensAnswer;
  };

  it("answers the approved shape, with its filters", async () => {
    const all = await ask({});
    expect(all).toEqual(withFile.answer);
    expect(Object.keys(all)).toEqual(["version", "themes", "tokens"]);
    expect(Object.keys(token(all, "--color-text"))).toEqual(["name", "path", "origin", "type", "description", "deprecated", "values", "declared", "usedBy", "usedByBase"]);
    const colours = await ask({ prefix: "--color-", theme: "dark" });
    expect(colours.themes).toEqual([{ name: "dark", scheme: "dark" }]);
    expect(colours.tokens.map(t => t.name)).toEqual(["--color-accent", "--color-border", "--color-ghost", "--color-surface", "--color-text"]);
    expect(token(colours, "--color-accent").values).toEqual([{ theme: "dark", scheme: "dark", value: "#88aaff" }]);
    expect((await ask({ prefix: "spacing." })).tokens.map(t => t.name)).toEqual(["--space-m"]);
    expect((await ask({ type: "color" })).tokens).toHaveLength(5);
    expect((await ask({ undescribed: true })).tokens.map(t => t.name)).toEqual(["--space-l"]);
  });

  it("refuses a theme the project hasn't, and an argument it doesn't know", async () => {
    await expect(client.callTool({ name: "tokens", arguments: { theme: "sepia" } })).rejects.toThrow(`there is no theme "sepia": the themes are light, dark, system`);
    await expect(client.callTool({ name: "tokens", arguments: { name: "--x" } })).rejects.toThrow("unknown argument: name");
  });

  it("filters as the tool does without a server too", () => {
    expect(filterTokens(withFile.answer, { undescribed: true }).tokens.map(t => t.name)).toEqual(["--space-l"]);
  });
});

describe("a project without themes", () => {
  it("has a light and a dark row per token when it has a dark scheme", async () => {
    const { answer } = await noThemes("tokens");
    expect(valuesOf(answer, "--color-text")).toEqual(["null/light: #111111", "null/dark: #eeeeee"]);
  }, 60_000);

  it("has only the light row when no token has a dark value of its own", async () => {
    const { answer } = await noThemes("tokens-light");
    expect(valuesOf(answer, "--color-text")).toEqual(["null/light: #111111"]);
    expect(valuesOf(answer, "--space-m")).toEqual(["null/light: 1rem"]);
  }, 60_000);
});
