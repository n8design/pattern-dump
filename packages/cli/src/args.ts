// Command-line parsing for `pd`, kept pure: argv + cwd in, a typed command out. No process access,
// so every flag and default is unit-testable. src/index.ts does the running.
//
// Built on node:util parseArgs (no dependency): `--flag value` and `--flag=value` both work, repeated
// flags take the last value, and an unknown flag or a missing value is an error rather than being
// silently ignored as the old hand-rolled scanner did.

import { resolve } from "@pattern-dump/contracts/path";
import { parseArgs } from "node:util";

export type AuditFormat = "md" | "text" | "json";

export type Command =
  | { kind: "dev"; root: string; configPath?: string; port?: number; wsPort?: number; clearScreen?: boolean }
  | { kind: "audit"; root: string; configPath?: string; format: AuditFormat; strict?: boolean }
  | { kind: "export"; root: string; configPath?: string; out?: string }
  | { kind: "social"; root: string; configPath?: string }
  | { kind: "front-matter"; root: string; configPath?: string }
  | { kind: "graph"; root: string; configPath?: string; json: boolean }
  | { kind: "mcp"; root: string; configPath?: string }
  | { kind: "describe"; root: string; configPath?: string; id: string; json: boolean }
  | { kind: "affected"; root: string; configPath?: string; targets: string[]; json: boolean }
  | { kind: "build"; root: string; configPath?: string; out?: string; base?: string; audit?: boolean; browser?: boolean; checkWorkers?: number; skipChecks?: string[] }
  | { kind: "init"; target: string; yes: boolean; name?: string; brand?: string; examples?: boolean;
      storefront?: boolean; search?: boolean; systemTheme?: boolean; install?: boolean; git?: boolean; pdSource?: string;
      site?: string; workbenchUrl?: string }
  | { kind: "help"; topic?: string }
  | { kind: "version" }
  | { kind: "error"; message: string };

const COMMANDS = ["init", "dev", "audit", "build", "social", "front-matter", "export", "graph", "describe", "affected", "mcp"] as const;

/** `--root` and `--config` resolve against the invoking cwd, independently of each other: a config
 *  may live outside the root it opens (a read-only project you don't own). The config's own paths
 *  still resolve against the root — see PatternDumpConfig. */
const rootAndConfig = {
  root: { type: "string" },
  config: { type: "string" },
  help: { type: "boolean", short: "h" },
} as const;

function port(value: string | undefined, flag: string): number | undefined | Error {
  if (value === undefined) return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : new Error(`${flag} must be a port number (got "${value}")`);
}

export function parseCommand(argv: string[], cwd: string): Command {
  const [cmd, ...rest] = argv;
  if (cmd === undefined || cmd === "help" || cmd === "--help" || cmd === "-h") {
    return { kind: "help", ...(rest[0] ? { topic: rest[0] } : {}) };
  }
  if (cmd === "--version" || cmd === "-v") return { kind: "version" };
  if (!(COMMANDS as readonly string[]).includes(cmd)) {
    return { kind: "error", message: `unknown command "${cmd}"` };
  }

  try {
    if (cmd === "init") return parseInit(rest, cwd);

    if (cmd === "dev") {
      const { values } = parseArgs({
        args: rest, strict: true, allowPositionals: false,
        options: {
          ...rootAndConfig, port: { type: "string" }, "ws-port": { type: "string" },
          "clear-screen": { type: "boolean" }, "no-clear-screen": { type: "boolean" },
        },
      });
      if (values.help) return { kind: "help", topic: cmd };
      const clear = toggle(values, "clear-screen");
      if (clear instanceof Error) return { kind: "error", message: clear.message };
      const p = port(values.port, "--port");
      const ws = port(values["ws-port"], "--ws-port");
      if (p instanceof Error) return { kind: "error", message: p.message };
      if (ws instanceof Error) return { kind: "error", message: ws.message };
      return {
        kind: "dev",
        ...base(values, cwd),
        ...(p !== undefined ? { port: p } : {}),
        ...(ws !== undefined ? { wsPort: ws } : {}),
        ...(clear !== undefined ? { clearScreen: clear } : {}),
      };
    }

    if (cmd === "audit") {
      const { values } = parseArgs({
        args: rest, strict: true, allowPositionals: false,
        options: { ...rootAndConfig, format: { type: "string" }, strict: { type: "boolean" } },
      });
      if (values.help) return { kind: "help", topic: cmd };
      const format = values.format ?? "md";
      if (format !== "md" && format !== "text" && format !== "json") {
        return { kind: "error", message: `--format must be one of md|text|json (got "${format}")` };
      }
      return { kind: "audit", ...base(values, cwd), format, ...(values.strict ? { strict: true } : {}) };
    }

    if (cmd === "mcp") {
      const { values } = parseArgs({ args: rest, strict: true, allowPositionals: false, options: { ...rootAndConfig } });
      if (values.help) return { kind: "help", topic: cmd };
      return { kind: "mcp", ...base(values, cwd) };
    }

    if (cmd === "graph" || cmd === "describe" || cmd === "affected") {
      const { values, positionals } = parseArgs({
        args: rest, strict: true, allowPositionals: cmd !== "graph",
        options: { ...rootAndConfig, json: { type: "boolean" } },
      });
      if (values.help) return { kind: "help", topic: cmd };
      const json = values.json === true;
      if (cmd === "graph") return { kind: "graph", ...base(values, cwd), json };
      if (cmd === "describe") {
        if (positionals.length !== 1) return { kind: "error", message: "pd describe takes one component id, such as atoms/button" };
        return { kind: "describe", ...base(values, cwd), id: positionals[0]!, json };
      }
      if (positionals.length === 0) return { kind: "error", message: "pd affected takes one or more component ids or changed files" };
      return { kind: "affected", ...base(values, cwd), targets: positionals, json };
    }

    if (cmd === "build") {
      const { values } = parseArgs({
        args: rest, strict: true, allowPositionals: false,
        options: {
          ...rootAndConfig, out: { type: "string" }, base: { type: "string" },
          audit: { type: "boolean" }, "no-audit": { type: "boolean" }, browser: { type: "boolean" },
          "check-workers": { type: "string" }, "skip-checks": { type: "string" },
        },
      });
      if (values.help) return { kind: "help", topic: cmd };
      const audit = toggle(values, "audit");
      if (audit instanceof Error) return { kind: "error", message: audit.message };
      const workers = values["check-workers"];
      if (workers !== undefined && !/^[1-9]\d*$/.test(workers)) {
        return { kind: "error", message: `--check-workers takes a whole number of 1 or more (got "${workers}")` };
      }
      // --out resolves against the current folder, as in pd export (#232); the config's build.outDir and outDir
      // stay relative to the root.
      return {
        kind: "build", ...base(values, cwd),
        ...(values.out !== undefined ? { out: resolve(cwd, values.out) } : {}),
        ...(values.base !== undefined ? { base: values.base } : {}),
        ...(audit !== undefined ? { audit } : {}),
        ...(values.browser ? { browser: true } : {}),
        ...(workers !== undefined ? { checkWorkers: Number(workers) } : {}),
        // A comma-separated list; empty skips none (over build.skipChecks in the config).
        ...(values["skip-checks"] !== undefined ? { skipChecks: values["skip-checks"].split(",").map(c => c.trim()).filter(Boolean) } : {}),
      };
    }

    if (cmd === "social" || cmd === "front-matter") {
      const { values } = parseArgs({ args: rest, strict: true, allowPositionals: false, options: { ...rootAndConfig } });
      if (values.help) return { kind: "help", topic: cmd };
      return { kind: cmd, ...base(values, cwd) };
    }

    const { values } = parseArgs({
      args: rest, strict: true, allowPositionals: false,
      options: { ...rootAndConfig, out: { type: "string" } },
    });
    if (values.help) return { kind: "help", topic: cmd };
    // --out resolves against the current folder, as in pd build; runExport checks it is outside the root.
    return { kind: "export", ...base(values, cwd), ...(values.out !== undefined ? { out: resolve(cwd, values.out) } : {}) };
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

/** `--x` / `--no-x` pairs. Implemented as two options rather than parseArgs' allowNegative, with which
 *  the last one given would win: here giving both is an error. */
function toggle(values: Record<string, unknown>, name: string): boolean | undefined | Error {
  const on = values[name] === true;
  const off = values[`no-${name}`] === true;
  if (on && off) return new Error(`--${name} and --no-${name} cannot both be given`);
  return on ? true : off ? false : undefined;
}

function parseInit(rest: string[], cwd: string): Command {
  // --site <package> before 1.0, now --styleguide <package>. Found before parseArgs, which can't read a bare --site.
  if (rest.some(a => a === "--site" || a.startsWith("--site="))) {
    return { kind: "error", message: "--site <package> is now --styleguide <package> (a website beside a new design system: --with-site)" };
  }
  const { values, positionals } = parseArgs({
    args: rest, strict: true, allowPositionals: true,
    options: {
      name: { type: "string" },
      brand: { type: "string" },
      examples: { type: "boolean" }, "no-examples": { type: "boolean" },
      // A website beside the design system: --with-site and --without-site, two flags of their own rather than a
      // --no- pair. A website on an existing style guide instead: --styleguide <package>.
      // --storefront and --no-storefront are their names before 0.8.0: an error naming the new one (OLD_INIT_FLAGS).
      "with-site": { type: "boolean" }, "without-site": { type: "boolean" },
      storefront: { type: "boolean" }, "no-storefront": { type: "boolean" },
      search: { type: "boolean" }, "no-search": { type: "boolean" },
      "system-theme": { type: "boolean" }, "no-system-theme": { type: "boolean" },
      install: { type: "boolean" }, "no-install": { type: "boolean" },
      git: { type: "boolean" }, "no-git": { type: "boolean" },
      "pd-source": { type: "string" },
      styleguide: { type: "string" },
      "workbench-url": { type: "string" },
      yes: { type: "boolean", short: "y" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return { kind: "help", topic: "init" };
  const old = OLD_INIT_FLAGS.find(([name]) => values[name] === true);
  if (old) return { kind: "error", message: `--${old[0]} is now --${old[1]}` };
  if (positionals.length > 1) return { kind: "error", message: `init takes one folder (got ${positionals.join(", ")})` };

  const names = ["examples", "search", "system-theme", "install", "git"] as const;
  const toggles: Record<(typeof names)[number] | "storefront", boolean | undefined> =
    { examples: undefined, storefront: undefined, search: undefined, "system-theme": undefined, install: undefined, git: undefined };
  for (const name of names) {
    const t = toggle(values, name);
    if (t instanceof Error) return { kind: "error", message: t.message };
    toggles[name] = t;
  }
  const site = websiteFlags(values);
  if (site instanceof Error) return { kind: "error", message: site.message };
  toggles.storefront = site;
  return {
    kind: "init",
    target: resolve(cwd, positionals[0] ?? "."),
    yes: values.yes === true,
    ...(values.name !== undefined ? { name: values.name } : {}),
    ...(values.brand !== undefined ? { brand: values.brand } : {}),
    ...(toggles.examples !== undefined ? { examples: toggles.examples } : {}),
    ...(toggles.storefront !== undefined ? { storefront: toggles.storefront } : {}),
    ...(toggles.search !== undefined ? { search: toggles.search } : {}),
    ...(toggles["system-theme"] !== undefined ? { systemTheme: toggles["system-theme"] } : {}),
    ...(toggles.install !== undefined ? { install: toggles.install } : {}),
    ...(toggles.git !== undefined ? { git: toggles.git } : {}),
    ...(values["pd-source"] !== undefined ? { pdSource: values["pd-source"] } : {}),
    ...(values.styleguide !== undefined ? { site: values.styleguide } : {}),
    ...(values["workbench-url"] !== undefined ? { workbenchUrl: values["workbench-url"] } : {}),
  };
}

/** pd init's flags by their names before 0.8.0, each with its name since: given, they are an error naming it. */
const OLD_INIT_FLAGS = [["storefront", "with-site"], ["no-storefront", "without-site"]] as const;

/** Whether to write a website beside the design system: --with-site or --without-site; both is an error. */
function websiteFlags(values: Record<string, unknown>): boolean | undefined | Error {
  const on = values["with-site"] === true;
  const off = values["without-site"] === true;
  if (on && off) return new Error("--with-site and --without-site cannot both be given");
  return on ? true : off ? false : undefined;
}

function base(values: { root?: string; config?: string }, cwd: string): { root: string; configPath?: string } {
  return {
    root: values.root ? resolve(cwd, values.root) : cwd,
    ...(values.config ? { configPath: resolve(cwd, values.config) } : {}),
  };
}

export const USAGE = `Usage: pd <command> [options]

  init [dir]   Set up a new Pattern Dump project (default: the current folder)
    --name <name>      Package name (default: the folder name; a generic one such as styleguide or
                       site is scoped by its parent folder: acme-web/site gives @acme-web/site)
    --brand <title>    Title shown in the Nav Rail; with --styleguide, the site's title
                       (default: the name, or the parent folder's for a scoped one)
    --no-examples      Structure, config and themes only, no starter components
    --with-site        Also a website: pages, a skin, and a GitHub Pages workflow (default: no;
                       --without-site to say no without being asked)
    --no-search        With a website: leave Pagefind out (default: a devDependency, so pd build
                       writes the site's search index)
    --no-system-theme  With a website: the light theme as the default, and pages in light colours
                       (default: a system theme that follows the viewer's light or dark setting)
    --styleguide <package>  A website on an existing style guide instead: its npm name (@acme/styleguide,
                       or @acme/styleguide@1.2.0) or its folder (../styleguide). Writes pages, a config
                       and a package.json only; the components, styles and skin come from the package
    --workbench-url <url>  With --styleguide: where the style guide's workbench is published, a full address
                       or a path on the site's host (default: /workbench/)
    --no-install       Skip the install (with npm, pnpm or yarn: the one running pd init)
    --git / --no-git   Run git init (default: yes, unless already inside a repository)
    --pd-source <src>  Where to install Pattern Dump from: a .tgz file or an npm spec
    -y, --yes          Accept every default without asking

  dev      Start the local dev server
    --root <path>      Open a specific project root (default: current directory)
    --config <path>    Use a config file outside the root (paths resolve against --root)
    --port <n>         HTTP port (default 4000, env: PD_PORT)
    --ws-port <n>      WebSocket port (default port+1, env: PD_WS_PORT)
    --no-clear-screen  Keep what the terminal showed: pd dev clears the screen once at start,
                       earlier output stays in the scrollback (default: dev.clearScreen in the
                       config; --clear-screen forces it back on)

  audit    Build the diagnostics graph and emit the report + serialized JSON
    --root <path>      Audit a specific project root
    --config <path>    Use a config file outside the root
    --format <fmt>     Report format: md (default) | text | json (json → stdout only)
    --strict           Fail on any finding: by default pd audit fails (exit code 1) on an error,
                       not on warnings alone

  build    Write a static snapshot of the workbench: plain files for any static host
    --root <path>      Build a specific project root
    --config <path>    Use a config file outside the root
    --out <dir>        Output folder, relative to the current folder (default: build.outDir, outDir, or
                       dist, each relative to the root)
    --base <path>      Where it will be hosted: / or a subpath such as /docs/ (default: build.basePath,
                       then /)
    --browser          Also check the site's pages in Chromium: contrast and the accessibility
                       rules that need a rendered page, and each image's variant against its size.
                       Uses the project's own Playwright (a devDependency of the project)
    --no-audit         Leave the corpus audit out: it is not run, and the workbench has no Audit tab
                       (default: build.audit in the config; --audit forces it back in)
    --check-workers <n>  Threads that check the site's pages for accessibility; 1 checks them in
                       one (default: the cores less one, at most 8, within a quarter of the memory)
    --skip-checks=a11y,html  Leave checks out, for a quick local build: a11y, the site pages'
                       accessibility; html, the components' markup against HTML's content model.
                       The report says so. Default: every check runs (build.skipChecks)

  social   Render the site's social images into the project (social/ beside the pages), to commit,
           so a build without Chromium uses them. Uses the project's own Playwright
    --root <path>      A specific project root
    --config <path>    Use a config file outside the root

  front-matter  Write Front Matter CMS's configuration for the site's pages: a content type per layout
           and a snippet per component, as pd-*.json files under .frontmatter/config/
    --root <path>      A specific project root
    --config <path>    Use a config file outside the root

  export   Write the subject's flattened families back out in corrected form
    --root <path>      Export a specific project root (read-only)
    --out <dir>        Durable output sink, relative to the current folder (must be outside --root)
    --config <path>    Use a config file outside the root

  graph    Print the project graph: components, stylesheets, classes and pages, and how they connect
    --root <path>      A specific project root
    --config <path>    Use a config file outside the root
    --json             The graph as JSON, the same as api/graph.json in a build; without it, a summary

  describe <id>  What a component accepts, where it is used, which stylesheets style it, and what breaks
                 if it changes (its contract, usage, ownership and blast radius)
    --root <path>, --config <path>, --json   As for graph

  affected <id|file>...  Everything a change reaches: the components and pages to check before handing
                 over. Takes component ids and changed files (paths from the current folder)
    --root <path>, --config <path>, --json   As for graph

  mcp      The MCP server over stdio, for a client that starts a process (an .mcp.json, the Claude
           desktop app). Answers about the project, current after every save
    --root <path>      A specific project root (default: the current folder)
    --config <path>    Use a config file outside the root

  help     Show this help
  --version, -v        Print the installed version

Environment
  PD_DEBUG=1           Print the stack trace of an error, not its message alone, and in pd dev each event the
                       file watcher receives, handles or drops`;
