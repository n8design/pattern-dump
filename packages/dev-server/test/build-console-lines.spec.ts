// What pd build prints of the server it runs for itself (#331): not that server's start lines (its address is a
// random port that is gone when the build ends; the build's own lines say what it does), and a problem of the 404
// page under the address the page is built at, /404.html, never "null".
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfig } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const NOW = new Date("2027-01-02T03:04:05.000Z");
let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-build-console-")); });
afterAll(async () => { vi.restoreAllMocks(); if (tmp) await rm(tmp, { recursive: true, force: true }); });

async function benchCopy(extra: Record<string, string>): Promise<string> {
  const root = join(tmp, "bench");
  for (const file of execFileSync("git", ["ls-files", "storefront-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const to = join(root, file.slice("storefront-bench/".length));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(repo, file), to);
  }
  for (const [rel, text] of Object.entries(extra)) await save(join(root, rel), text);
  return root;
}

describe("pd build's console", () => {
  it("prints no start lines of its own server, and names the 404 page's problem at /404.html", async () => {
    // A 404 page whose layout doesn't exist: a problem of that page, which stops the build.
    const root = await benchCopy({ "pages/404.md": "---\ntitle: Lost\nlayout: no-such-layout\n---\n\nNothing here.\n" });
    const printed: string[] = [];
    const keep = (...args: unknown[]): void => { printed.push(args.map(String).join(" ")); };
    vi.spyOn(console, "log").mockImplementation(keep);
    vi.spyOn(console, "warn").mockImplementation(keep);
    vi.spyOn(console, "error").mockImplementation(keep);
    const config = validateConfig({ ...benchConfig, build: { workbench: false }, site: { ...benchConfig.site!, workbenchUrl: "/workbench/" } }, "test");
    await buildStaticSite(config, root, { outDir: join(tmp, "out"), pdVersion: "0.0.0-test", now: NOW }).catch(() => undefined);
    vi.restoreAllMocks();
    const lines = printed.flatMap(p => p.split("\n"));
    expect(lines.filter(l => /\[pd\] (Listening at|Ready in)/.test(l))).toEqual([]);
    expect(lines.filter(l => l.startsWith("[site] null"))).toEqual([]);
    expect(lines).toContain("[site] /404.html:");
  }, 120_000);
});
