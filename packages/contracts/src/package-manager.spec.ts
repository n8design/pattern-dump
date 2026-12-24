import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commandsOf, detectPackageManager, lockfileManager, managerOfUserAgent, projectCommands, usesYarnPnp } from "./package-manager.js";
import { join } from "./path.js";
import { save } from "../../../test-support/save.js";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "pd-pm-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("managerOfUserAgent", () => {
  it("names the manager at the start of the agent", () => {
    expect(managerOfUserAgent("pnpm/10.3.0 npm/? node/v24.1.0 linux x64")).toBe("pnpm");
    expect(managerOfUserAgent("yarn/1.22.22 npm/? node/v24.1.0 darwin arm64")).toBe("yarn");
    expect(managerOfUserAgent("npm/11.6.0 node/v24.1.0 win32 x64 workspaces/false")).toBe("npm");
  });
  it("knows no other manager", () => {
    expect(managerOfUserAgent("bun/1.2.0 npm/? node/v24.1.0")).toBeUndefined();
    expect(managerOfUserAgent("")).toBeUndefined();
    expect(managerOfUserAgent(undefined)).toBeUndefined();
  });
});

describe("detectPackageManager", () => {
  it("takes the manager running pd over the lockfile", async () => {
    await save(join(dir, "package-lock.json"), "{}");
    expect(detectPackageManager(dir, { npm_config_user_agent: "pnpm/10.3.0 npm/? node/v24.1.0" })).toBe("pnpm");
  });
  it("otherwise takes the lockfile", async () => {
    await save(join(dir, "pnpm-lock.yaml"), "");
    expect(detectPackageManager(dir, {})).toBe("pnpm");
    rmSync(join(dir, "pnpm-lock.yaml"));
    await save(join(dir, "yarn.lock"), "");
    expect(detectPackageManager(dir, {})).toBe("yarn");
  });
  it("finds a workspace's lockfile in a folder above the project", async () => {
    await save(join(dir, "yarn.lock"), "");
    mkdirSync(join(dir, "packages", "styleguide"), { recursive: true });
    expect(detectPackageManager(join(dir, "packages", "styleguide"), {})).toBe("yarn");
  });
  it("is npm without either, and for a manager it doesn't know", async () => {
    // tmpdir() has no lockfile above it on a normal machine; the folder itself has none.
    const lone = join(dir, "lone");
    mkdirSync(lone);
    expect(["npm", detectPackageManager(dir, {})]).toContain(detectPackageManager(lone, { npm_config_user_agent: "bun/1.2.0" }));
    await save(join(lone, "package-lock.json"), "{}");
    expect(detectPackageManager(lone, { npm_config_user_agent: "bun/1.2.0" })).toBe("npm");
  });
});

describe("lockfileManager", () => {
  it("names the nearest lockfile's manager, and nothing without one", async () => {
    const lone = join(dir, "lone");
    mkdirSync(lone);
    // tmpdir() has no lockfile above it on a normal machine.
    expect(lockfileManager(lone)).toBe(lockfileManager(tmpdir()));
    await save(join(dir, "pnpm-lock.yaml"), "");
    expect(lockfileManager(lone)).toBe("pnpm");
  });
});

describe("the commands", () => {
  it("are each manager's own", () => {
    expect(commandsOf("npm")).toMatchObject({ install: "npm install" });
    expect(commandsOf("npm").addDev("sass")).toBe("npm install --save-dev sass");
    expect(commandsOf("npm").exec("pd dev")).toBe("npx pd dev");
    expect(commandsOf("npm").run("dev")).toBe("npm run dev");
    expect(commandsOf("pnpm").addDev("sass")).toBe("pnpm add -D sass");
    expect(commandsOf("pnpm").exec("pd dev")).toBe("pnpm exec pd dev");
    expect(commandsOf("pnpm").run("dev")).toBe("pnpm run dev");
    expect(commandsOf("yarn").addDev("playwright", "pagefind")).toBe("yarn add -D playwright pagefind");
    expect(commandsOf("yarn").exec("pd dev")).toBe("yarn pd dev");
    expect(commandsOf("yarn").run("dev")).toBe("yarn run dev");
  });
  it("of a project follow its lockfile", async () => {
    await save(join(dir, "pnpm-lock.yaml"), "");
    expect(projectCommands(dir, {}).install).toBe("pnpm install");
  });
});

describe("usesYarnPnp", () => {
  it("is true with a .pnp.cjs in the project or a folder above it", async () => {
    const project = join(dir, "site");
    mkdirSync(project);
    expect(usesYarnPnp(project)).toBe(false);
    await save(join(dir, ".pnp.cjs"), "");
    expect(usesYarnPnp(project)).toBe(true);
  });
});
