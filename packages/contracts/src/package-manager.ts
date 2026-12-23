// The package manager a project uses, and its commands: what `pd init` installs with and what every message that names
// a command prints (`pnpm exec pd dev`, `yarn add -D sass`). npm, pnpm and yarn; anything else is npm.
//
// Which one: the manager that runs pd (its npm_config_user_agent, set by `pnpm dlx`, `yarn pd`, `npm run`), otherwise
// the lockfile in the project or a folder above it (a workspace keeps one at its root), otherwise npm.
//
// Yarn Plug'n'Play has no node_modules folder, and Pattern Dump finds the project's packages there: a project with
// `.pnp.cjs` is refused with the setting that gives it one (yarnPnpMessage).
//
// Node only: a separate entry (`@pattern-dump/contracts/package-manager`), as `./path`.

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "./path.js";

export type PackageManager = "npm" | "pnpm" | "yarn";

const LOCKFILES: ReadonlyArray<readonly [string, PackageManager]> = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
  ["npm-shrinkwrap.json", "npm"],
];

/** The folders from `dir` up to the file system's root. */
function* upFrom(dir: string): Generator<string> {
  let at = resolve(dir);
  for (;;) {
    yield at;
    const parent = dirname(at);
    if (parent === at) return;
    at = parent;
  }
}

/** The manager named by a user agent such as `pnpm/10.3.0 npm/? node/v24.1.0 linux x64`; undefined for any other. */
export function managerOfUserAgent(agent: string | undefined): PackageManager | undefined {
  const name = /^([a-z]+)\//.exec(agent ?? "")?.[1];
  return name === "npm" || name === "pnpm" || name === "yarn" ? name : undefined;
}

/** The manager of the nearest lockfile in `dir` or a folder above it; undefined without one. */
export function lockfileManager(dir: string): PackageManager | undefined {
  for (const at of upFrom(dir)) {
    for (const [file, manager] of LOCKFILES) if (existsSync(join(at, file))) return manager;
  }
  return undefined;
}

/** The package manager for the project in `dir`: the one running pd, else the nearest lockfile's, else npm. */
export function detectPackageManager(dir: string, env: NodeJS.ProcessEnv = process.env): PackageManager {
  return managerOfUserAgent(env["npm_config_user_agent"]) ?? lockfileManager(dir) ?? "npm";
}

/** The commands of one manager, as a person types them. */
export interface PackageManagerCommands {
  readonly name: PackageManager;
  /** Installs what package.json lists: `npm install`. */
  readonly install: string;
  /** Installs exactly what the lockfile says, as CI does: `npm ci`. */
  readonly ci: string;
  /** Adds packages to devDependencies: `pnpm add -D sass`. */
  addDev(...packages: string[]): string;
  /** Adds packages to devDependencies at the exact version given: `npm install --save-dev --save-exact a@1.2.0`. */
  addDevExact(...packages: string[]): string;
  /** Runs a package's binary from the project: `npx pd dev`, `pnpm exec pd dev`, `yarn pd dev`. */
  exec(command: string): string;
  /** Runs one of package.json's scripts: `npm run dev`. */
  run(script: string): string;
}

const COMMANDS: Record<PackageManager, PackageManagerCommands> = {
  npm: {
    name: "npm",
    install: "npm install",
    ci: "npm ci",
    addDev: (...p) => `npm install --save-dev ${p.join(" ")}`,
    addDevExact: (...p) => `npm install --save-dev --save-exact ${p.join(" ")}`,
    exec: c => `npx ${c}`,
    run: s => `npm run ${s}`,
  },
  pnpm: {
    name: "pnpm",
    install: "pnpm install",
    ci: "pnpm install --frozen-lockfile",
    addDev: (...p) => `pnpm add -D ${p.join(" ")}`,
    addDevExact: (...p) => `pnpm add -D -E ${p.join(" ")}`,
    exec: c => `pnpm exec ${c}`,
    run: s => `pnpm run ${s}`,
  },
  yarn: {
    name: "yarn",
    install: "yarn install",
    ci: "yarn install --frozen-lockfile",
    addDev: (...p) => `yarn add -D ${p.join(" ")}`,
    addDevExact: (...p) => `yarn add -D -E ${p.join(" ")}`,
    exec: c => `yarn ${c}`,
    run: s => `yarn run ${s}`,
  },
};

/** The commands of `manager`. */
export function commandsOf(manager: PackageManager): PackageManagerCommands {
  return COMMANDS[manager];
}

/** The commands of the manager the project in `dir` uses (detectPackageManager). */
export function projectCommands(dir: string, env: NodeJS.ProcessEnv = process.env): PackageManagerCommands {
  return COMMANDS[detectPackageManager(dir, env)];
}

/** The project in `dir` (or a workspace above it) is installed with Yarn Plug'n'Play: it has a `.pnp.cjs`. */
export function usesYarnPnp(dir: string): boolean {
  for (const at of upFrom(dir)) if (existsSync(join(at, ".pnp.cjs"))) return true;
  return false;
}

/** Why a Plug'n'Play project is refused, and the setting that fixes it. */
export const yarnPnpMessage =
  "Yarn Plug'n'Play isn't supported: Pattern Dump needs the project's packages in a node_modules folder. "
  + "Add `nodeLinker: node-modules` to .yarnrc.yml, then run yarn install.";
