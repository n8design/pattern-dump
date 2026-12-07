// The workbench opens on its start item (config shell.start: molecules/card) at its root, in pd dev and in the static
// build: the URL names the item, its preview renders, and Back doesn't return to an empty root. Read off the rendered
// page. pd dev is the suite's own (port 4800); the static workbench is the one the suite builds, served here.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.js";
import { spawn, type ChildProcess } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { freePort } from "../../packages/dev-server/test/free-ports.js";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const DEV = `http://localhost:${process.env["PB_DEV_PORT"] ?? "4800"}`;
const WORKBENCH_OUT = path.join(os.tmpdir(), "pd-e2e-package-bench-workbench");

// #146 diagnostic: what the page asked and heard (a component's answer with its diagnostics and the start of its
// preview's body), when each View Transition's update ran, and what the Stage holds, printed only when the card isn't
// there.
async function record(page: Page): Promise<string[]> {
  await page.addInitScript(() => {
    const start = Document.prototype.startViewTransition;
    if (!start) return;
    Document.prototype.startViewTransition = function (this: Document, update?: unknown) {
      const t0 = performance.now();
      console.log("pd-146 transition started");
      const run = typeof update === "function" ? update as () => unknown : undefined;
      return start.call(this, () => { console.log(`pd-146 transition update ran +${Math.round(performance.now() - t0)}ms`); return run?.(); });
    } as typeof Document.prototype.startViewTransition;
  });
  const t0 = Date.now();
  const log: string[] = [];
  const at = () => `${Date.now() - t0}ms`;
  page.on("request", r => { if (/\/(api|preview|_pd)\//.test(r.url())) log.push(`${at()} req ${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, "")}`); });
  page.on("requestfinished", async r => {
    if (!/\/(api|preview|_pd)\//.test(r.url())) return;
    const res = await r.response().catch(() => null);
    log.push(`${at()} done ${res?.status()} ${r.url().replace(/^https?:\/\/[^/]+/, "")} gen=${res?.headers()["x-pd-generation"] ?? "-"}`);
  });
  page.on("requestfailed", r => log.push(`${at()} FAILED ${r.url()} ${r.failure()?.errorText}`));
  page.on("console", m => log.push(`${at()} console.${m.type()} ${m.text().slice(0, 200)}`));
  page.on("websocket", ws => {
    log.push(`${at()} ws open ${ws.url()}`);
    ws.on("framereceived", f => log.push(`${at()} ws< ${String(f.payload).slice(0, 160)}`));
    ws.on("close", () => log.push(`${at()} ws close`));
  });
  page.on("framenavigated", f => { if (f !== page.mainFrame()) log.push(`${at()} frame navigated ${f.url().slice(0, 80)}`); });
  // A component's answer: what the server said about it and the start of its preview's body. An empty body comes from
  // one of three paths, told apart here: a quarantine (HANDLE_COLLISION), a render that threw (RENDER_ERROR), or a
  // render that gave nothing (no such diagnostic).
  page.on("response", async res => {
    if (!/\/api\/component\//.test(res.url())) return;
    const answer = await res.json().catch(() => null) as { diagnostics?: Array<{ kind?: string; message?: string }>; document?: string } | null;
    const diagnostics = (answer?.diagnostics ?? []).map(d => `${d.kind}: ${String(d.message).slice(0, 160)}`);
    const doc = answer?.document ?? "";
    const start = Math.max(0, doc.indexOf("<body"));
    log.push(`${at()} answer ${res.url().replace(/^https?:\/\/[^/]+/, "")} diagnostics=${JSON.stringify(diagnostics)} body=${JSON.stringify(doc.slice(start, start + 240))}`);
  });
  return log;
}

async function opensOnStart(page: Page, base: string): Promise<void> {
  const log = await record(page);
  await page.goto(`${base}/`);
  await expect(page).toHaveURL(`${base}/molecules/card`);
  await expect(page.locator(".preview-caption")).toHaveText("molecules/card");
  const frame = page.frameLocator("#preview-frame");
  try {
    await expect(frame.locator(".ds-card")).toBeVisible();
  } catch (e) {
    const stage = await page.evaluate(() => {
      const f = document.getElementById("preview-frame") as HTMLIFrameElement | null;
      const d = f?.contentDocument;
      return {
        pdDoc: f?.getAttribute("data-pd-doc") ?? null,
        pdReady: f?.getAttribute("data-pd-ready") ?? null,
        srcdocLength: f?.getAttribute("srcdoc")?.length ?? null,
        srcdocHasCard: f?.getAttribute("srcdoc")?.includes("ds-card") ?? null,
        srcdocHead: f?.getAttribute("srcdoc")?.slice(0, 300) ?? null,
        docUrl: d?.URL ?? null, ready: d?.readyState ?? null,
        body: d?.body?.outerHTML.slice(0, 400) ?? null,
        hidden: { single: document.getElementById("single-preview")?.hidden, overview: (document.querySelector(".category-overview") as HTMLElement | null)?.hidden },
        stageMessage: document.querySelector(".stage-message")?.textContent ?? null,
      };
    }).catch(err => ({ evaluateFailed: String(err) }));
    throw new Error(`${e instanceof Error ? e.message : String(e)}\nStage (#146): ${JSON.stringify(stage)}\nTimeline:\n${log.join("\n")}`, { cause: e });
  }
  const box = await page.locator("#preview-frame").boundingBox();
  expect(box?.height ?? 0).toBeGreaterThan(0);
  // shell.inset: 0, so the card sits flush in its frame.
  await expect(page.locator("#preview-frame")).toHaveCSS("padding-top", "0px");
}

test("pd dev: the root opens the start item", async ({ page }) => {
  await page.goto("about:blank");
  await opensOnStart(page, DEV);
  // The root was replaced, not added: Back leaves the workbench.
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});

test.describe("the static workbench", () => {
  let server: ChildProcess;
  let base = "";
  test.beforeAll(async () => {
    const port = await freePort();
    server = spawn(process.execPath, [path.join(repo, "apps/dev-ui/e2e/static-server.mjs"), "--dir", WORKBENCH_OUT, "--base", "/", "--port", String(port)]);
    base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(`${base}/`)).ok) break; } catch { /* not up */ }
      await new Promise(r => setTimeout(r, 100));
    }
  });
  test.afterAll(() => { server?.kill(); });

  test("the root opens the start item", async ({ page }) => {
    await opensOnStart(page, base);
  });

  // The build writes no style guide overview with a start item, so a root with a hash that names no route must not
  // ask for one (it showed "Could not load" on a 404).
  test("a root with a hash asks for no style guide overview", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", r => { if (r.url().includes("/api/overview")) asked.push(r.url()); });
    await page.goto(`${base}/#intro`, { waitUntil: "networkidle" });
    await expect(page.locator(".sidebar-tree a.tree-link").first()).toBeAttached();
    await expect(page.locator(".stage-message")).toHaveCount(0);
    expect(asked).toEqual([]);
  });
});
