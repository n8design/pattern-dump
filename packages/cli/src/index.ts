#!/usr/bin/env node
// @pattern-dump/cli — the `pd` binary. Parsing is pure (./args.ts); this file only runs the result.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { parseCommand, USAGE } from "./args.js";
import { runInit } from "./init/run.js";
import { detectLocalBuild } from "./init/local-build.js";
import { PD_PACKAGE_NAME, PD_VERSION } from "./distribution.js";
import { cwd, fileURLToPath } from "@pattern-dump/contracts/path";
import { projectCommands, usesYarnPnp, yarnPnpMessage } from "@pattern-dump/contracts/package-manager";

const command = parseCommand(process.argv.slice(2), cwd());

/** Core (and with it the dev server) is loaded only by the commands that run it: `pd -v` and `pd help` print
 *  and exit without it. Loading it takes most of a cold start (about 0.75 s of 0.83 s idle, measured on Node 22). */
const core = () => "root" in command && usesYarnPnp(command.root)
  // Under Plug'n'Play nothing is in node_modules: refused before anything is looked for there.
  ? Promise.reject(new Error(yarnPnpMessage))
  : import("@pattern-dump/core");

/** sass is the project's (a peer of Pattern Dump): when it's missing, the command that adds it, else undefined. A package
 *  manager that doesn't install peers (yarn 1) leaves it out. */
function missingSass(e: unknown): string | undefined {
  if (!(e instanceof Error) || (e as { code?: unknown }).code !== "ERR_MODULE_NOT_FOUND") return undefined;
  if (/Cannot find package '([^']+)'/.exec(e.message)?.[1] !== "sass") return undefined;
  const root = "root" in command ? command.root : cwd();
  return "sass isn't installed in this project: Pattern Dump compiles the project's styles with the project's own sass. "
    + `Add it: ${projectCommands(root).addDev("sass")}`;
}

/** A failed command, on stderr: `[pd] Error: <message>`, every command alike, its stack only with PD_DEBUG=1
 *  (listed in USAGE). A setup mistake is written for the person who made it; a stack is for whoever reports a
 *  fault in Pattern Dump. */
function reportError(e: unknown): void {
  const debug = process.env["PD_DEBUG"] === "1";
  if (debug) { console.error("[pd] Error:", e); return; }
  const sass = missingSass(e);
  if (sass) { console.error(`[pd] Error: ${sass}`); return; }
  // An error whose message says little (an AggregateError's is often empty; fetch's "fetch failed") has the reason in
  // its cause: its first line, after it. A ConfigError is written for the person editing the config, whole; its cause
  // is for PD_DEBUG=1.
  const message = e instanceof Error ? e.message : String(e);
  const cause = e instanceof Error && e.name !== "ConfigError" && e.cause instanceof Error && e.cause.message !== message
    ? e.cause.message.split("\n")[0]!.trim() : "";
  console.error(`[pd] Error: ${[message, cause && `(${cause})`].filter(Boolean).join(" ")}`);
}

switch (command.kind) {
  case "init": {
    const rl = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : null;
    runInit(command, {
      cwd: cwd(),
      // templates/ ships beside dist/ — the same relative position in this repo and in the package.
      templatesDir: fileURLToPath(new URL("../templates/", import.meta.url)),
      interactive: rl !== null,
      localBuild: detectLocalBuild(import.meta.url, PD_PACKAGE_NAME, PD_VERSION),
      async ask(question, fallback) {
        const answer = (await rl!.question(fallback ? `${question} (${fallback}): ` : `${question}: `)).trim();
        return answer || fallback;
      },
      async confirm(question, fallback) {
        const answer = (await rl!.question(`${question} (${fallback ? "Y/n" : "y/N"}): `)).trim().toLowerCase();
        return answer === "" ? fallback : answer.startsWith("y");
      },
      log: message => console.log(message),
      checkSite: async root => (await core()).checkSitePages(root),
      run: (cmd, args, cwd, onStderr) => new Promise(resolve => {
        const quiet = cmd === "git" && args[0] === "rev-parse";
        const stdio = quiet ? "ignore" : onStderr ? ["inherit", "inherit", "pipe"] as const : "inherit";
        const child = spawn(cmd, args, { cwd, stdio: stdio as never, shell: process.platform === "win32" });
        // Shown as it comes, and handed over for the message after a failure.
        child.stderr?.on("data", (chunk: Buffer) => { process.stderr.write(chunk); onStderr?.(chunk.toString("utf8")); });
        child.on("error", () => resolve(null));
        child.on("close", code => resolve(code));
      }),
    })
      .then(code => { rl?.close(); process.exitCode = code; })
      .catch((e) => { rl?.close(); reportError(e); process.exitCode = 1; });
    break;
  }

  case "dev":
    core().then(({ runDev }) => runDev(command.root, {
      version: PD_VERSION,
      ...(command.port !== undefined ? { port: command.port } : {}),
      ...(command.wsPort !== undefined ? { wsPort: command.wsPort } : {}),
    }, command.configPath, command.clearScreen !== undefined ? { clearScreen: command.clearScreen } : {})).catch((e: unknown) => {
      // A port conflict is an everyday situation with a known fix: its message says it, alone.
      if (typeof e === "object" && e !== null && (e as { code?: unknown }).code === "EADDRINUSE" && e instanceof Error && process.env["PD_DEBUG"] !== "1") {
        console.error(`[pd] ${e.message}`);
      } else {
        reportError(e);
      }
      process.exit(1);
    });
    break;

  case "audit":
    // The audit leaves handles open (renderer, jsdom), so it must exit explicitly — but only once
    // stdout has flushed. On a pipe Node writes stdout asynchronously, and a bare process.exit(0)
    // cut `pd audit --format json | …` off at the first 512 bytes. An empty write's callback runs
    // after every write queued before it.
    // It fails (exit code 1) when it found an error, or with --strict any finding, as pd build fails on its checks.
    core().then(({ runAudit }) => runAudit(command.root, command.configPath, command.format, { strict: command.strict === true }))
      .then(({ failed }) => process.stdout.write("", () => process.exit(failed ? 1 : 0)))
      .catch((e) => { reportError(e); process.exit(1); });
    break;

  case "build":
    // Explicit exit once written: the headless server's renderer may leave handles open.
    core().then(({ runBuild }) => runBuild(command.root, command.configPath, {
      ...(command.out !== undefined ? { out: command.out } : {}),
      ...(command.base !== undefined ? { base: command.base } : {}),
      ...(command.audit !== undefined ? { audit: command.audit } : {}),
      ...(command.browser ? { browser: true } : {}),
      ...(command.checkWorkers !== undefined ? { checkWorkers: command.checkWorkers } : {}),
      ...(command.skipChecks !== undefined ? { skipChecks: command.skipChecks } : {}),
      pdVersion: PD_VERSION,
    }))
      .then(() => process.stdout.write("", () => process.exit(0)))
      .catch((e) => { reportError(e); process.exit(1); });
    break;

  case "social":
    // Explicit exit once written, as for build: the headless server's renderer may leave handles open.
    core().then(({ runSocial }) => runSocial(command.root, command.configPath, PD_VERSION))
      .then(() => process.stdout.write("", () => process.exit(0)))
      .catch((e) => { reportError(e); process.exit(1); });
    break;

  case "front-matter":
    core().then(({ runFrontMatter }) => runFrontMatter(command.root, command.configPath))
      .then(() => process.stdout.write("", () => process.exit(0)))
      .catch((e) => { reportError(e); process.exit(1); });
    break;

  case "export":
    // Set exitCode rather than process.exit(0): export's stdout IS its report, and process.exit can
    // truncate buffered stdout on large output before it flushes. runExport leaves no open handles,
    // so Node exits cleanly once the report has drained.
    core().then(({ runExport }) => runExport(command.root, command.configPath, command.out))
      .then(() => { process.exitCode = 0; })
      .catch((e) => { reportError(e); process.exitCode = 1; });
    break;

  case "graph":
  case "describe":
  case "affected": {
    // Printed whole, then an explicit exit once stdout has drained (as for audit: a pipe writes asynchronously).
    // An unknown id is exit code 1, with the nearest ids.
    const run = core().then(c => command.kind === "graph" ? c.runGraph(command.root, command.configPath, command.json)
      : command.kind === "describe" ? c.runDescribe(command.root, command.configPath, command.id, command.json)
        : c.runAffected(command.root, command.configPath, command.targets, command.json, cwd()));
    run.then(out => process.stdout.write(`${out}\n`, () => process.exit(0)))
      .catch((e) => { reportError(e); process.exit(1); });
    break;
  }

  case "mcp":
    // Runs until the client closes stdin; then the server is closed and the process exits.
    core().then(({ runMcp }) => runMcp(command.root, command.configPath, PD_VERSION))
      .then(() => process.exit(0))
      .catch((e) => { reportError(e); process.exit(1); });
    break;

  case "help":
    console.log(USAGE);
    break;

  case "version":
    console.log(PD_VERSION);
    break;

  case "error":
    console.error(`[pd] Error: ${command.message}\n`);
    console.error(USAGE);
    process.exit(1);
    break;

  default: {
    const unhandled: never = command;
    void unhandled;
  }
}
