// Pins the CLI's flags and defaults. Written against the behaviour of the hand-rolled parser this
// replaced, so the move to util.parseArgs cannot quietly change what an existing invocation does.

import { describe, expect, it } from "vitest";
import { resolve } from "@pattern-dump/contracts/path";
import { parseCommand, USAGE } from "./args.js";

/** An absolute path as a command resolves it: on Windows it gets the current drive. */
const at = (path: string): string => resolve(path);
const cwd = at("/work/project");

describe("pd dev", () => {
  it("defaults the root to cwd and sets nothing else", () => {
    expect(parseCommand(["dev"], cwd)).toEqual({ kind: "dev", root: cwd });
  });

  it("resolves --root and --config against cwd, independently", () => {
    expect(parseCommand(["dev", "--root", "../ds", "--config", "bench/pd.config.ts"], cwd)).toEqual({
      kind: "dev", root: at("/work/ds"), configPath: at("/work/project/bench/pd.config.ts"),
    });
  });

  it("parses ports, in both --flag value and --flag=value form", () => {
    expect(parseCommand(["dev", "--port", "4100", "--ws-port=4101"], cwd))
      .toEqual({ kind: "dev", root: cwd, port: 4100, wsPort: 4101 });
  });

  it("dev: --clear-screen / --no-clear-screen, not both", () => {
    expect(parseCommand(["dev", "--no-clear-screen"], cwd)).toEqual({ kind: "dev", root: cwd, clearScreen: false });
    expect(parseCommand(["dev", "--clear-screen"], cwd)).toEqual({ kind: "dev", root: cwd, clearScreen: true });
    expect(parseCommand(["dev", "--clear-screen", "--no-clear-screen"], cwd))
      .toEqual({ kind: "error", message: "--clear-screen and --no-clear-screen cannot both be given" });
  });

  it("takes the last value of a repeated flag, as before", () => {
    expect(parseCommand(["dev", "--port", "1", "--port", "2"], cwd)).toMatchObject({ port: 2 });
  });

  it("rejects a non-numeric port instead of starting on NaN", () => {
    expect(parseCommand(["dev", "--port", "abc"], cwd)).toMatchObject({ kind: "error" });
  });
});

describe("pd audit", () => {
  it("defaults the format to md", () => {
    expect(parseCommand(["audit"], cwd)).toEqual({ kind: "audit", root: cwd, format: "md" });
  });

  it("accepts md|text|json and rejects anything else", () => {
    expect(parseCommand(["audit", "--format", "json"], cwd)).toMatchObject({ format: "json" });
    expect(parseCommand(["audit", "--format", "html"], cwd)).toEqual({
      kind: "error", message: '--format must be one of md|text|json (got "html")',
    });
  });
});

describe("pd build", () => {
  it("resolves --out and the root against the current folder, never --out against the root (#232); --base as given", () => {
    expect(parseCommand(["build"], at("/work/project"))).toEqual({ kind: "build", root: at("/work/project") });
    expect(parseCommand(["build", "--root", "ds", "--out", "site", "--base=/docs/"], at("/work/project")))
      .toEqual({ kind: "build", root: at("/work/project/ds"), out: at("/work/project/site"), base: "/docs/" });
  });

  it("--browser also checks the storefront's pages in Chromium; without it, nothing is set", () => {
    expect(parseCommand(["build", "--browser"], "/w")).toEqual({ kind: "build", root: "/w", browser: true });
    expect(parseCommand(["build"], "/w")).not.toHaveProperty("browser");
  });

  it("--no-audit and --audit override the config; both together are an error", () => {
    expect(parseCommand(["build", "--no-audit"], "/w")).toEqual({ kind: "build", root: "/w", audit: false });
    expect(parseCommand(["build", "--audit"], "/w")).toEqual({ kind: "build", root: "/w", audit: true });
    expect(parseCommand(["build", "--audit", "--no-audit"], "/w")).toMatchObject({ kind: "error" });
  });

  it("--skip-checks takes a comma-separated list, passed on as given; empty skips none", () => {
    expect(parseCommand(["build", "--skip-checks=a11y"], "/w")).toEqual({ kind: "build", root: "/w", skipChecks: ["a11y"] });
    expect(parseCommand(["build", "--skip-checks", "a11y, html"], "/w")).toEqual({ kind: "build", root: "/w", skipChecks: ["a11y", "html"] });
    expect(parseCommand(["build", "--skip-checks="], "/w")).toEqual({ kind: "build", root: "/w", skipChecks: [] });
    expect(parseCommand(["build"], "/w")).not.toHaveProperty("skipChecks");
  });

  it("--check-workers takes a whole number of 1 or more; left out, the build chooses", () => {
    expect(parseCommand(["build", "--check-workers", "3"], "/w")).toEqual({ kind: "build", root: "/w", checkWorkers: 3 });
    expect(parseCommand(["build", "--check-workers", "1"], "/w")).toEqual({ kind: "build", root: "/w", checkWorkers: 1 });
    expect(parseCommand(["build"], "/w")).not.toHaveProperty("checkWorkers");
    for (const bad of ["0", "-2", "1.5", "many", ""]) {
      expect(parseCommand(["build", `--check-workers=${bad}`], "/w")).toEqual({
        kind: "error", message: `--check-workers takes a whole number of 1 or more (got "${bad}")`,
      });
    }
  });
});

describe("pd export", () => {
  it("resolves --out against the current folder, as pd build does (runExport checks it is outside the root)", () => {
    expect(parseCommand(["export", "--root", "ds", "--out", "../out"], cwd))
      .toEqual({ kind: "export", root: at("/work/project/ds"), out: at("/work/out") });
  });
});

describe("pd social", () => {
  it("takes --root and --config only, and is in the help", () => {
    expect(parseCommand(["social"], cwd)).toEqual({ kind: "social", root: cwd });
    expect(parseCommand(["social", "--root", "site", "--config", "pd.config.ts"], cwd))
      .toEqual({ kind: "social", root: at("/work/project/site"), configPath: at("/work/project/pd.config.ts") });
    expect(parseCommand(["social", "--out", "x"], cwd).kind).toBe("error");
    expect(parseCommand(["social", "--help"], cwd)).toEqual({ kind: "help", topic: "social" });
    expect(USAGE).toMatch(/^ {2}social +Render the site's social images into the project/m);
  });
});

describe("pd init", () => {
  it("reads --with-site and --without-site, and leaves the answer open without either", () => {
    expect(parseCommand(["init", "--with-site"], cwd)).toEqual({ kind: "init", target: cwd, yes: false, storefront: true });
    expect(parseCommand(["init", "--without-site"], cwd)).toEqual({ kind: "init", target: cwd, yes: false, storefront: false });
    expect(parseCommand(["init"], cwd)).not.toHaveProperty("storefront");
  });

  it("refuses --storefront and --no-storefront, their names before 0.8.0, naming the new flag", () => {
    expect(parseCommand(["init", "--storefront"], cwd)).toEqual({ kind: "error", message: "--storefront is now --with-site" });
    expect(parseCommand(["init", "--no-storefront"], cwd)).toEqual({ kind: "error", message: "--no-storefront is now --without-site" });
    expect(parseCommand(["init", "--with-site", "--storefront"], cwd)).toEqual({ kind: "error", message: "--storefront is now --with-site" });
  });

  it("reads --styleguide <package>: a website on an existing style guide", () => {
    expect(parseCommand(["init", "--styleguide", "../styleguide"], cwd)).toEqual({ kind: "init", target: cwd, yes: false, site: "../styleguide" });
    expect(parseCommand(["init", "site", "--styleguide=@acme/ui"], cwd)).toEqual({ kind: "init", target: at("/work/project/site"), yes: false, site: "@acme/ui" });
  });

  it("refuses --site, its name before 1.0, with or without a value, naming --styleguide and --with-site", () => {
    const message = "--site <package> is now --styleguide <package> (a website beside a new design system: --with-site)";
    for (const argv of [["--site", "../styleguide"], ["site", "--site=@acme/ui"], ["--site"], ["--site", "--yes"]]) {
      expect(parseCommand(["init", ...argv], cwd), argv.join(" ")).toEqual({ kind: "error", message });
    }
  });

  it("reads --search / --no-search and --system-theme / --no-system-theme, open without either", () => {
    expect(parseCommand(["init", "--no-search", "--system-theme"], cwd)).toMatchObject({ kind: "init", search: false, systemTheme: true });
    expect(parseCommand(["init", "--search", "--no-system-theme"], cwd)).toMatchObject({ kind: "init", search: true, systemTheme: false });
    const open = parseCommand(["init"], cwd);
    expect(open).not.toHaveProperty("search");
    expect(open).not.toHaveProperty("systemTheme");
    expect(parseCommand(["init", "--search", "--no-search"], cwd)).toEqual({ kind: "error", message: "--search and --no-search cannot both be given" });
  });

  it("defaults to the current folder and asks for everything else", () => {
    expect(parseCommand(["init"], cwd)).toEqual({ kind: "init", target: cwd, yes: false });
  });

  it("takes a folder, every answer as a flag, and --yes", () => {
    expect(parseCommand([
      "init", "../my-ds", "--name", "my-ds", "--brand=My DS", "--no-examples", "--no-install", "--git",
      "--pd-source", "./pattern-dump-0.1.0.tgz", "-y",
    ], cwd)).toEqual({
      kind: "init", target: at("/work/my-ds"), yes: true, name: "my-ds", brand: "My DS",
      examples: false, install: false, git: true, pdSource: "./pattern-dump-0.1.0.tgz",
    });
  });

  it("rejects contradictory toggles and more than one folder", () => {
    expect(parseCommand(["init", "--git", "--no-git"], cwd)).toEqual({ kind: "error", message: "--git and --no-git cannot both be given" });
    expect(parseCommand(["init", "--with-site", "--without-site"], cwd)).toEqual({ kind: "error", message: "--with-site and --without-site cannot both be given" });
    expect(parseCommand(["init", "--storefront", "--without-site"], cwd)).toEqual({ kind: "error", message: "--storefront is now --with-site" });
    expect(parseCommand(["init", "--storefront", "--no-storefront"], cwd)).toEqual({ kind: "error", message: "--storefront is now --with-site" });
    expect(parseCommand(["init", "a", "b"], cwd)).toMatchObject({ kind: "error" });
  });
});

describe("help and errors", () => {
  it("no command, help, --help and -h all mean help", () => {
    for (const argv of [[], ["help"], ["--help"], ["-h"]]) expect(parseCommand(argv, cwd).kind).toBe("help");
    expect(parseCommand(["help", "audit"], cwd)).toEqual({ kind: "help", topic: "audit" });
    expect(parseCommand(["dev", "--help"], cwd)).toEqual({ kind: "help", topic: "dev" });
  });

  it("--version and -v ask for the version; help lists it", () => {
    for (const argv of [["--version"], ["-v"]]) expect(parseCommand(argv, cwd)).toEqual({ kind: "version" });
    expect(USAGE).toMatch(/^ {2}--version, -v +Print the installed version$/m);
  });

  it("names api/graph.json as what pd graph --json matches, never the workbench's internal route (#244)", () => {
    expect(USAGE).toContain("the same as api/graph.json in a build");
    expect(USAGE).not.toContain("/api/graph");
  });

  it("an unknown command or flag is an error, not silently ignored", () => {
    expect(parseCommand(["serve"], cwd)).toEqual({ kind: "error", message: 'unknown command "serve"' });
    expect(parseCommand(["dev", "--prot", "4000"], cwd)).toMatchObject({ kind: "error" });
    expect(parseCommand(["dev", "--port"], cwd)).toMatchObject({ kind: "error" });
  });
});

describe("pd graph, pd describe, pd affected", () => {
  it("pd graph: --root, --config and --json, no positional", () => {
    expect(parseCommand(["graph"], cwd)).toEqual({ kind: "graph", root: cwd, json: false });
    expect(parseCommand(["graph", "--json", "--root", "../ds"], cwd)).toEqual({ kind: "graph", root: at("/work/ds"), json: true });
    expect(parseCommand(["graph", "atoms/button"], cwd)).toMatchObject({ kind: "error" });
  });

  it("pd describe takes exactly one id", () => {
    expect(parseCommand(["describe", "atoms/button", "--json"], cwd)).toEqual({ kind: "describe", root: cwd, id: "atoms/button", json: true });
    expect(parseCommand(["describe"], cwd)).toEqual({ kind: "error", message: "pd describe takes one component id, such as atoms/button" });
    expect(parseCommand(["describe", "a/b", "c/d"], cwd)).toMatchObject({ kind: "error" });
  });

  it("pd affected takes one or more ids or files", () => {
    expect(parseCommand(["affected", "src/styles/_tokens.scss", "atoms/button"], cwd))
      .toEqual({ kind: "affected", root: cwd, targets: ["src/styles/_tokens.scss", "atoms/button"], json: false });
    expect(parseCommand(["affected"], cwd)).toEqual({ kind: "error", message: "pd affected takes one or more component ids or changed files" });
  });

  it("pd mcp: --root and --config, nothing else", () => {
    expect(parseCommand(["mcp"], cwd)).toEqual({ kind: "mcp", root: cwd });
    expect(parseCommand(["mcp", "--root", "site"], cwd)).toEqual({ kind: "mcp", root: at("/work/project/site") });
    expect(parseCommand(["mcp", "site"], cwd)).toMatchObject({ kind: "error" });
  });

  it("each is in the help", () => {
    for (const cmd of ["graph", "describe <id>", "affected <id|file>...", "mcp"]) expect(USAGE).toContain(`  ${cmd}`);
  });
});
