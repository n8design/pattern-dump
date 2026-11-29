import { defineConfig, devices } from "@playwright/test";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { prepare } from "../prepare.js";

// Plain text in every console line of the servers and the workers (see mounts-bench's config for why).
process.env["FORCE_COLOR"] = "0";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bench = path.resolve(__dirname, "..");
const site = path.join(bench, "site");
const repo = path.resolve(bench, "..");
const cli = path.join(repo, "packages/cli/dist/index.js");
const server = path.join(repo, "apps/dev-ui/e2e/static-server.mjs");

// The kiosk bench on its own port, apart from the other suites (dev-ui 4100/4200, storefront 4300/4400, skin 4600/4700,
// package bench 4800/4900, mounts bench 5200-5301) and your dev server (4000). Component pages exist only in pd build,
// so the suite tests the built site, served as plain files.
const STATIC_PORT = process.env["KB_STATIC_PORT"] ?? "5400";
const WORKBENCH_OUT = path.join(os.tmpdir(), "pd-e2e-kiosk-bench-workbench");

// The starter's skin, before the build reads it (prepare.mjs).
await prepare();

export default defineConfig({
  testDir: ".",
  captureGitInfo: { commit: true, diff: false },
  workers: 1,
  retries: process.env["CI"] ? 2 : 0,
  failOnFlakyTests: !!process.env["CI"],
  reporter: process.env["CI"] ? [["github"], ["list"]] : [["list"]],
  use: { trace: "on-first-retry", video: "retain-on-failure" },
  projects: [
    { name: "kiosk-static", use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${STATIC_PORT}` } },
  ],
  webServer: [{
    command: `node ${cli} build --out "${WORKBENCH_OUT}" && node ${server} --dir "${path.join(site, ".out", "site")}" --base / --port ${STATIC_PORT}`,
    cwd: site,
    url: `http://127.0.0.1:${STATIC_PORT}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  }],
});
