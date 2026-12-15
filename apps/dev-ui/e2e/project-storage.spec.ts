// Two projects served from one address, in turn (pd dev on one port): each keeps its own workbench settings. The
// store's key ends in the project's name (ShellRuntime.project), and a stored theme the project doesn't have falls
// back to its default and is stored over, never applied. Settings kept before 1.0.2, under the key without a name,
// are read once by the first project that loads and dropped.

import { test, expect, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "path";
import { fileURLToPath } from "url";
import { selectTheme } from "./helpers.js";
import { save } from "../../../test-support/save.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(__dirname, "../../..");

/** A port nobody holds right now. */
const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const s = createServer();
  s.once("error", reject);
  s.listen(0, "127.0.0.1", () => {
    const address = s.address();
    s.close(() => (address && typeof address === "object" ? resolve(address.port) : reject(new Error("no port"))));
  });
});

let port = 0;
let wsPort = 0;
let child: ChildProcess | undefined;

/** pd dev of `root` on this spec's ports, once the one before it has let them go. */
async function serve(root: string): Promise<void> {
  await stop();
  const started = spawn(process.execPath,
    [path.join(repo, "packages/cli/dist/index.js"), "dev", "--root", root, "--port", String(port), "--ws-port", String(wsPort)],
    { cwd: repo, env: { ...process.env, FORCE_COLOR: "0" }, stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  started.stderr?.on("data", (d: Buffer) => { stderr += d.toString(); });
  const exited = new Promise<void>(resolve => started.once("exit", () => resolve()));
  const ready = (async () => {
    for (;;) {
      try { if ((await fetch(`http://localhost:${port}/api/version`)).ok) return true; } catch { /* not up yet */ }
      await new Promise(r => setTimeout(r, 100));
    }
  })();
  if (!(await Promise.race([ready, exited.then(() => false)]))) throw new Error(`pd dev of ${root} did not start: ${stderr}`);
  child = started;
}

async function stop(): Promise<void> {
  const running = child;
  child = undefined;
  if (!running || running.exitCode !== null) return;
  const exited = new Promise(resolve => running.once("exit", resolve));
  running.kill();
  await exited;
}

/** The workbench at the root, once the store has hydrated (it writes the reconciled state back). */
async function open(page: Page, project: string): Promise<void> {
  await page.goto(`http://localhost:${port}/`);
  await expect(page.locator(".rail-scheme")).toBeVisible();
  await expect.poll(() => stored(page, project)).not.toBeNull();
}

const stored = (page: Page, project: string) => page.evaluate(key => {
  const raw = localStorage.getItem(key);
  return raw === null ? null : JSON.parse(raw) as { theme: string; colorScheme: string };
}, `pd-view-state:${project}`);

test.describe("Two projects on one address keep their own settings", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(async () => { [port, wsPort] = [await freePort(), await freePort()]; });
  test.afterAll(stop);

  test("a theme and a colour scheme chosen in one project stay out of the other, and stay in the first", async ({ page }) => {
    test.setTimeout(120_000);
    await serve("test-bench");
    await open(page, "test-bench");
    await selectTheme(page, "brand-red");
    await page.click(`.rail-scheme-option[for="pd-scheme-dark"]`);
    await expect.poll(async () => (await stored(page, "test-bench"))?.theme).toBe("brand-red");
    expect((await stored(page, "test-bench"))?.colorScheme).toBe("dark");

    // Another project on the same address: none of test-bench's settings.
    await serve("package-bench");
    await open(page, "package-bench");
    await expect(page.locator("html")).not.toHaveAttribute("data-pd-scheme", /.*/);
    expect(await stored(page, "package-bench")).toMatchObject({ theme: "", colorScheme: "auto" });
    await page.click(`.rail-scheme-option[for="pd-scheme-light"]`);
    await expect.poll(async () => (await stored(page, "package-bench"))?.colorScheme).toBe("light");

    // Back to test-bench: its own settings, as it left them.
    await serve("test-bench");
    await open(page, "test-bench");
    await expect(page.locator("html")).toHaveAttribute("data-pd-scheme", "dark");
    await expect(page.locator(`input.theme-radio[value="brand-red"]`)).toBeChecked();
    expect(await stored(page, "test-bench")).toMatchObject({ theme: "brand-red", colorScheme: "dark" });
  });

  test("the theme row is there for a project with themes, and not at all for one without", async ({ page }) => {
    test.setTimeout(60_000);
    await serve("test-bench");
    await open(page, "test-bench");
    await expect(page.locator(".theme-picker")).toBeVisible();
    await expect(page.locator("input.theme-radio")).not.toHaveCount(0);

    // A project with no themes at all: no empty swatch, no "(no theme)", no row.
    const root = await mkdtemp(path.join(tmpdir(), "pd-no-themes-"));
    try {
      await save(path.join(root, "package.json"), JSON.stringify({ name: "no-themes", private: true }));
      await save(path.join(root, "pattern-dump.config.json"),
        JSON.stringify({ sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./.out" }));
      await save(path.join(root, "src/patterns/atoms/badge/badge.hbs"), `<span class="badge">Badge</span>\n`);
      await serve(root);
      await open(page, "no-themes");
      await expect(page.locator(".theme-picker")).toBeHidden();
      expect(await page.locator(".rail-group-preview").innerText()).not.toContain("(no theme)");
      await expect(page.locator(".a11y-picker")).toBeVisible();
    } finally {
      await stop();
      await rm(root, { recursive: true, force: true });
    }
  });

  test("settings kept under the old key are read once and dropped; a theme the project lacks is not applied", async ({ page }) => {
    test.setTimeout(60_000);
    await serve("package-bench");
    await page.goto(`http://localhost:${port}/api/version`);
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem("pd-view-state", JSON.stringify({ theme: "Teams.light", colorScheme: "dark" }));
    });
    await open(page, "package-bench");
    await expect(page.locator("html")).toHaveAttribute("data-pd-scheme", "dark");
    // package-bench doesn't have it: the stored one falls back to the default, and is stored over. Polled: the old
    // value is copied under the new key at once, and stored over only once the themes have loaded (hydrate).
    await expect.poll(() => stored(page, "package-bench")).toMatchObject({ theme: "", colorScheme: "dark" });
    expect(await page.evaluate(() => localStorage.getItem("pd-view-state"))).toBeNull();
  });
});
