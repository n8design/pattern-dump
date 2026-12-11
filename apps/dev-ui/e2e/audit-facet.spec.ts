// Corpus Audit facet (Inspector panel, third tab).
//
// Coverage before this file: ONE assertion in the whole 280-test suite — layout.spec.ts:207
// checking that a tab labelled "Audit" exists. Nothing exercised loadAudit()'s four states, the
// rendered rollup, the audit-link click-through, or the HMR freshness hook. These tests are written
// against the CURRENT implementation, deliberately, so they can serve as a characterisation net for
// the main.ts decomposition: a pure code move must not change any assertion here.

import { test, expect, type Page } from "@playwright/test";
import { gotoComponent } from "./helpers.js";
import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "path";
import { fileURLToPath } from "url";
import { save } from "../../../test-support/save.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testBench = path.resolve(__dirname, "../../../test-bench");

/** Panel tabs share the `data-tab` attribute with the dock tabs — always scope to .panel-tabs. */
const PANEL_TAB = (name: string) => `.panel-tabs button[data-tab="${name}"]`;
const openAuditTab = async (page: import("@playwright/test").Page) => {
  await page.click(PANEL_TAB("audit"));
};

const auditPanel = ".panel-content .audit-panel";

/** The facet shows a loaded rollup: no loading placeholder, and the headline. */
const expectAuditLoaded = async (page: import("@playwright/test").Page): Promise<void> => {
  await expect(page.locator(`${auditPanel} .audit-loading`)).toHaveCount(0);
  await expect(page.locator(`${auditPanel} .audit-headline`)).toBeVisible({ timeout: 10_000 });
};

test.describe("Audit facet — corpus diagnostics", () => {
  test("lists the style couplings as pd audit does: information, after the findings", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);
    const heading = page.locator(`${auditPanel} .audit-h`, { hasText: "Style couplings (information, not defects)" });
    await expect(heading).toBeVisible();
    // One table per kind, of one fixed shape: component · classes · component, not sentences.
    const tables = page.locator(`${auditPanel} table.audit-couplings`);
    await expect(tables).toHaveCount(2);
    await expect(page.locator(`${auditPanel} .audit-subh`)).toHaveText([
      "Uses another component's classes without including it", "Styles another component's classes"]);
    for (let i = 0; i < 2; i++) await expect(tables.nth(i).locator("thead th")).toHaveText(["Component", "Classes", "Owner"]);
    const cells = (row: import("@playwright/test").Locator) => row.locator("td");
    // organisms/toolbar writes Button's classes without including it.
    const borrowed = tables.nth(0).locator("tbody tr").filter({ hasText: "organisms/toolbar" });
    await expect(cells(borrowed)).toHaveText(["organisms/toolbar", ".df-button.df-button--ghost.df-button--primary", "atoms/button"]);
    await expect(cells(borrowed).first().locator("a.audit-link")).toHaveAttribute("href", "/organisms/toolbar");
    await expect(cells(borrowed).last().locator("a.audit-link")).toHaveAttribute("href", "/atoms/button");
    // test-bench's molecules/coupled: its stylesheet reaches into Button's class; the stylesheet and the selector are
    // named under the component and the class.
    const coupled = tables.nth(1).locator("tbody tr").filter({ hasText: "coupled.scss" });
    await expect(cells(coupled)).toHaveText([
      "molecules/coupledsrc/styles/02-molecules/coupled.scss", ".df-button.tb-coupled > .df-button", "atoms/button"]);
  });

  test("lists the custom properties declared nowhere beside the findings, with their own total", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);
    const heading = page.locator(`${auditPanel} .audit-h`, { hasText: "Custom properties declared nowhere" });
    await expect(heading).toBeVisible();
    await expect(page.locator(`${auditPanel} .audit-undeclared-total`)).toHaveText(/^\d+ propert(y|ies) in \d+ components?$/);
    // test-bench's atoms/theme-demo reads --tb-accent, which only the bare themes (themes-bare/) declare.
    const row = page.locator(`${auditPanel} .audit-undeclared > .audit-rule`).filter({ hasText: "atoms/theme-demo" });
    await expect(row).toHaveText("atoms/theme-demo reads --tb-accent without a fallback in .tb-themed, and nothing declares it");
    await expect(row.locator("a.audit-link")).toHaveAttribute("href", "/atoms/theme-demo");
  });

  test("renders the rollup: headline, totals, rules-by-blast and per-component pivots", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);

    await expect(page.locator(auditPanel)).toBeAttached({ timeout: 10_000 });
    await expect(page.locator(`${auditPanel} .audit-headline`)).not.toBeEmpty();

    // Totals: labelled stats, in the order renderAuditView emits them; test-bench has variants, counted apart.
    await expect(page.locator(`${auditPanel} .audit-totals .audit-stat-label`))
      .toHaveText(["Components", "Variants", "Affected", "Clean", "Defects", "Render"]);
    const [components, variants] = await page.locator(`${auditPanel} .audit-totals .audit-stat-value`).allTextContents();
    await expect(page.locator(`${auditPanel} .audit-headline`))
      .toHaveText(new RegExp(`^${components} components and ${variants} variants checked: `));

    // test-bench ships components with real findings (atoms/a11y-invalid among them), so both
    // pivots must be populated — the empty-state branches are NOT what we expect here.
    await expect(page.locator(`${auditPanel} .audit-rules .audit-rule`).first()).toBeAttached();
    await expect(page.locator(`${auditPanel} .audit-components .audit-component`).first()).toBeAttached();
    await expect(page.locator(`${auditPanel} .audit-empty`)).toHaveCount(0);

    // The scope boundary is not optional — the count is only honest beside what it excludes. A native <details>,
    // closed by default, its summary naming what it holds.
    const scope = page.locator(`${auditPanel} .audit-scope`);
    await expect(scope).not.toHaveAttribute("open");
    await expect(scope.locator("summary")).toHaveText("Scope: what this count does and does not cover");
    await scope.locator("summary").click();
    await expect(scope).toHaveAttribute("open", "");

    // It renders as real lists, not formatted source: no Markdown syntax reaches the page.
    await expect(scope.locator(".audit-scope-list[data-scope='covered'] > li").first()).toBeVisible();
    await expect(scope.locator(".audit-scope-list[data-scope='not-covered'] > li").first()).toBeVisible();
    await expect(scope.locator(".audit-scope-note")).toHaveText(/^No findings means/);
    await expect(scope.locator("code").first()).toBeVisible();
    const scopeText = (await scope.innerText()) ?? "";
    expect(scopeText).not.toMatch(/\*\*|^#+ |`/m);
    expect(await scope.locator(".audit-scope-name").first().evaluate(e => getComputedStyle(e).fontWeight)).toBe("600");
  });

  test("shows the loading placeholder while the rollup is in flight", async ({ page }) => {
    // Hold the first request so the transient state is observable rather than raced, then hand it on;
    // any later one goes straight through. No fetched response is held, so nothing can be fulfilled
    // after its route was settled (the "Route is already handled" race).
    let held = false;
    await page.route("**/api/audit", async (route) => {
      if (held) return route.continue();
      held = true;
      await new Promise((r) => setTimeout(r, 1_500));
      return route.continue();
    });

    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);

    await expect(page.locator(".panel-content .audit-loading")).toBeAttached({ timeout: 5_000 });
    await expect(page.locator(".panel-content .audit-loading")).toHaveText(/Loading corpus audit/);

    // …and it resolves into the real view rather than sticking.
    await expect(page.locator(`${auditPanel} .audit-headline`)).toBeAttached({ timeout: 10_000 });
    await expect(page.locator(".panel-content .audit-loading")).toHaveCount(0);
  });

  test("a failed fetch renders the error state, not a blank panel", async ({ page }) => {
    await page.route("**/api/audit", (route) => route.fulfill({ status: 500, body: "nope" }));

    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);

    const err = page.locator(".panel-content .audit-error");
    await expect(err).toBeAttached({ timeout: 10_000 });
    await expect(err).toHaveText(/Corpus audit unavailable/);
  });

  // Reopening the tab after an error retries -- which is what the panel's copy promises.
  //
  // This previously asserted the opposite, as a [PD-GAP] pinning the sticky-error defect. The
  // retry is deliberately driven by the TAB EVENT, not by renderAuditFacet: renderPanel runs on
  // every navigation, so retrying on render would hammer a failing endpoint once per component
  // change. The two assertions below are therefore a pair -- reopen retries, navigation does not.
  test("reopening the tab after an error retries the fetch", async ({ page }) => {
    let calls = 0;
    let failing = true;
    // Counts each request and settles it in one call: a 500 while failing, else handed on.
    await page.route("**/api/audit", (route) => {
      calls++;
      return failing ? route.fulfill({ status: 500, body: "nope" }) : route.continue();
    });

    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);
    await expect(page.locator(".panel-content .audit-error")).toBeAttached({ timeout: 10_000 });
    expect(calls).toBe(1);

    // Navigating while the failed facet is open must NOT retry -- that is the render storm the
    // sticky state exists to prevent, and it must survive this fix.
    //
    // Must be SPA navigation (a tree link), not page.goto: a full load reinitialises the shell, so
    // auditState starts at `idle` again and refetching is correct there. Only in-app navigation
    // exercises the renderPanel path this assertion is about.
    await page.click('.sidebar-tree a.tree-link[href="/atoms/badge"]');
    await expect(page).toHaveURL(/\/atoms\/badge/);
    await expect(page.locator(".panel-content .audit-error")).toBeAttached();
    expect(calls).toBe(1);

    // Make the endpoint healthy, then leave the tab and come back.
    failing = false;
    await page.click(PANEL_TAB("docs"));
    await expect(page.locator(".panel-content .audit-error")).toHaveCount(0);
    await openAuditTab(page);

    // The deliberate reopen retries, and the real view replaces the error.
    await expect(page.locator(`${auditPanel} .audit-headline`)).toBeAttached({ timeout: 10_000 });
    await expect(page.locator(".panel-content .audit-error")).toHaveCount(0);
    expect(calls).toBe(2);
  });

  test("audit-link navigates to the component (a real href, SPA-intercepted)", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);
    await expect(page.locator(`${auditPanel} .audit-headline`)).toBeAttached({ timeout: 10_000 });

    const link = page.locator(`${auditPanel} .audit-components a.audit-link`).first();
    await expect(link).toBeAttached();
    const targetId = (await link.textContent())!.trim();
    // Links navigate, buttons act — this must be a real anchor with a real href.
    await expect(link).toHaveAttribute("href", new RegExp(`^/${targetId.split("/")[0]}/`));

    await link.click();

    await expect(page).toHaveURL(new RegExp(`/${targetId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    await expect(page.locator("#preview-frame")).toHaveAttribute("srcdoc", /.+/);
  });

  test("facet is selection-independent: it survives navigating to another component", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);
    await expect(page.locator(`${auditPanel} .audit-headline`)).toBeAttached({ timeout: 10_000 });
    const headline = await page.locator(`${auditPanel} .audit-headline`).textContent();

    // The corpus view shows the whole corpus, never the selection — navigating must not blank it
    // or swap it for the docs pane.
    await page.click('.sidebar-tree a.tree-link[href="/atoms/a11y-invalid"]').catch(async () => {
      await page.goto("/atoms/a11y-invalid");
    });
    await page.waitForSelector("#preview-frame[srcdoc]");

    await expect(page.locator(PANEL_TAB("audit"))).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`${auditPanel} .audit-headline`)).toHaveText(headline!);
  });

  test("one stylesheet save that changes several components fetches the audit once", async ({ page }) => {
    test.setTimeout(60_000);
    type Seen = { type: string; generation?: string };
    type Probe = { __pdAuditFetches: number; __pdHandled: Seen[] };
    // In the page: count each /api/audit fetch when it is made, and record each socket message once the
    // shell's own handler has run (a listener added right after its own). The shell starts its audit fetch
    // before its handler's first await, so when a message is recorded, any fetch it caused is counted.
    await page.addInitScript(() => {
      const w = window as unknown as Probe;
      w.__pdAuditFetches = 0;
      w.__pdHandled = [];
      const nativeFetch = window.fetch.bind(window);
      window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (new URL(url, location.href).pathname.endsWith("/api/audit")) w.__pdAuditFetches++;
        return nativeFetch(input, init);
      };
      const add = WebSocket.prototype.addEventListener;
      const recording = new WeakSet<WebSocket>();
      WebSocket.prototype.addEventListener = function (this: WebSocket, ...args: Parameters<WebSocket["addEventListener"]>) {
        add.apply(this, args);
        if (args[0] !== "message" || recording.has(this)) return;
        recording.add(this);
        add.call(this, "message", (e: Event) => {
          try { w.__pdHandled.push(JSON.parse(String((e as MessageEvent).data)) as Seen); } catch { /* not JSON */ }
        });
      } as WebSocket["addEventListener"];
    });
    // The same messages as the socket carried them, to know how many the page has still to handle.
    const sent: Seen[] = [];
    page.on("websocket", ws => ws.on("framereceived", f => {
      try { sent.push(JSON.parse(String(f.payload)) as Seen); } catch { /* not JSON */ }
    }));
    const probe = (): Promise<Probe> => page.evaluate(() => {
      const w = window as unknown as Probe;
      return { __pdAuditFetches: w.__pdAuditFetches, __pdHandled: w.__pdHandled };
    });
    const swaps = (list: Seen[], from: number): Seen[] => list.slice(from).filter(m => m.type === "css-link-swap");
    // Waits until the page has handled every css-link-swap the socket carried since `sentFrom`/`handledFrom`,
    // and at least `least` of them; returns their generations.
    const handledSwaps = async (sentFrom: number, handledFrom: number, least: number): Promise<Set<string | undefined>> => {
      await expect.poll(async () => {
        const handled = swaps((await probe()).__pdHandled, handledFrom).length;
        const onSocket = swaps(sent, sentFrom).length;
        return onSocket >= least && handled === onSocket;
      }, { timeout: 15_000 }).toBe(true);
      return new Set(swaps(sent, sentFrom).map(m => m.generation));
    };

    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);
    await expectAuditLoaded(page);
    const start = await probe();
    expect(start.__pdAuditFetches).toBe(1);

    // Every component that writes $df-color-border (atoms/button, atoms/input, organisms/card, and what
    // includes them) changes.
    const tokensPath = path.join(testBench, "src/styles/00-base/_tokens.scss");
    const original = await readFile(tokensPath, "utf8");
    expect(original).toContain("$df-color-border: #cccccc;");
    let sentFrom = sent.length;
    let handledFrom = start.__pdHandled.length;
    try {
      await save(tokensPath, original.replace("$df-color-border: #cccccc;", "$df-color-border: #bbbbbb;"));
      // Several css-link-swaps, all at one generation (one save), and one audit fetch for all of them.
      const generations = await handledSwaps(sentFrom, handledFrom, 2);
      expect(generations.size).toBe(1);
      expect((await probe()).__pdAuditFetches).toBe(2);
    } finally {
      sentFrom = sent.length;
      handledFrom = (await probe()).__pdHandled.length;
      await save(tokensPath, original);
    }
    // The restore is one more save: once its messages are handled, one more fetch. Checked after the finally,
    // so a failure above is reported as itself.
    await handledSwaps(sentFrom, handledFrom, 2);
    expect((await probe()).__pdAuditFetches).toBe(3);
    await expectAuditLoaded(page);
  });

  test("an HMR content change while the facet is open refetches the rollup", async ({ page }) => {
    test.setTimeout(60_000);
    let calls = 0;
    // Counts each request and hands it on in one call. Fetching and then fulfilling left a window in
    // which the route could be settled while the fetch was in flight, and the fulfill then threw
    // "Route is already handled" (seen once on CI). The test only counts requests, so it never needs
    // the response in hand.
    await page.route("**/api/audit", (route) => {
      calls++;
      return route.continue();
    });

    await gotoComponent(page, "atoms/button");
    await openAuditTab(page);
    await expect(page.locator(`${auditPanel} .audit-headline`)).toBeAttached({ timeout: 10_000 });
    expect(calls).toBe(1);

    // The freshness hook (main.ts:2399-2402) sits OUTSIDE the `componentId === current?.id` gate,
    // so any content change refreshes an open audit facet.
    const jsonPath = path.join(testBench, "src/patterns/atoms/button/button.json");
    const original = await readFile(jsonPath, "utf8");
    try {
      const mutated = JSON.parse(original);
      mutated.label = `${mutated.label ?? "Button"} audited`;
      await save(jsonPath, JSON.stringify(mutated, null, 2));

      await expect.poll(() => calls, { timeout: 15_000 }).toBeGreaterThan(1);
    } finally {
      await save(jsonPath, original);
      // The restore fires its own watcher event; let it land so it doesn't leak into the next spec.
      await expect
        .poll(async () => page.locator("#preview-frame").getAttribute("srcdoc"), { timeout: 10_000 })
        .not.toContain("audited");
      // The restore also refetches the rollup. End the intercept only once that request's handler has
      // finished, so no handler is still running when the page closes.
      await page.unrouteAll({ behavior: "wait" });
    }
  });
});

// A port nobody holds right now. Another process can take it before pd dev binds it, so a start that fails
// tries again on fresh ones.
const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const s = createServer();
  s.once("error", reject);
  s.listen(0, "127.0.0.1", () => {
    const address = s.address();
    s.close(() => (address && typeof address === "object" ? resolve(address.port) : reject(new Error("no port"))));
  });
});

// This spec waits on the watcher's settle route (POST /_pd/__test/settle, watch.ts settle), which a pd dev serves
// only with PD_TEST_HOOKS=1. So it runs against a pd dev of its own on test-bench, started here with the flag,
// and the suite's shared server runs without it.
test.describe("Audit facet: a stylesheet save, on a server with the settle route", () => {
  const repo = path.resolve(__dirname, "../../..");
  let child: ChildProcess | undefined;
  let origin = "";

  test.beforeAll(async () => {
    test.setTimeout(90_000);
    for (let attempt = 1; !child; attempt++) {
      const [port, wsPort] = [await freePort(), await freePort()];
      const started = spawn(process.execPath,
        [path.join(repo, "packages/cli/dist/index.js"), "dev", "--root", "test-bench", "--port", String(port), "--ws-port", String(wsPort)],
        { cwd: repo, env: { ...process.env, PD_TEST_HOOKS: "1", FORCE_COLOR: "0" }, stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      started.stderr?.on("data", (d: Buffer) => { stderr += d.toString(); });
      const exited = new Promise<number | null>(resolve => started.once("exit", code => resolve(code)));
      const ready = (async () => {
        for (;;) {
          try { if ((await fetch(`http://localhost:${port}/api/version`)).ok) return true; } catch { /* not up yet */ }
          await new Promise(r => setTimeout(r, 100));
        }
      })();
      // Up, or exited (a port taken between finding and binding it): then again on fresh ports.
      if (await Promise.race([ready, exited.then(() => false)])) {
        child = started;
        origin = `http://localhost:${port}`;
      } else if (attempt >= 5) {
        throw new Error(`pd dev did not start: ${stderr}`);
      }
    }
  });

  test.afterAll(async () => {
    const running = child;
    if (!running || running.exitCode !== null) return;
    const exited = new Promise(resolve => running.once("exit", resolve));
    running.kill();
    await exited;
  });

  test("updates the style couplings without a reload or a re-audit", async ({ page }) => {
    test.setTimeout(60_000);
    // Waits until every change made so far is handled and its reload messages are sent.
    const settle = async (): Promise<void> => {
      const res = await page.request.post(`${origin}/_pd/__test/settle`);
      expect(res.status(), await res.text()).toBe(204);
    };
    const liveReaudits = async (): Promise<number> =>
      ((await (await page.request.get(`${origin}/api/audit`)).json()) as { _liveReaudits: number })._liveReaudits;
    // test-bench's atoms/theme-demo reads --tb-accent, which only the bare themes declare.
    const row = page.locator(`${auditPanel} .audit-undeclared > .audit-rule`).filter({ hasText: "atoms/theme-demo" });
    // How many such rows a loaded rollup shows; "loading" while the facet shows no loaded rollup.
    const rowsOnceLoaded = async (p: Page): Promise<number | "loading"> => {
      if (await p.locator(`${auditPanel} .audit-loading`).count() > 0) return "loading";
      if (!(await p.locator(`${auditPanel} .audit-headline`).isVisible())) return "loading";
      return row.count();
    };

    await page.goto(`${origin}/atoms/button`);
    await page.waitForSelector("#preview-frame[srcdoc]");
    await openAuditTab(page);
    await expect.poll(() => rowsOnceLoaded(page), { timeout: 15_000 }).toBe(1);
    await expect(row).toHaveText("atoms/theme-demo reads --tb-accent without a fallback in .tb-themed, and nothing declares it");
    const before = await liveReaudits();
    // Gone after a full load, so it says the page was never reloaded.
    await page.evaluate(() => { (window as unknown as { __pdSamePage?: true }).__pdSamePage = true; });

    const scssPath = path.join(testBench, "src/styles/01-atoms/theme-demo.scss");
    const original = await readFile(scssPath, "utf8");
    try {
      await save(scssPath, ".tb-themed { --tb-accent: #0a6d3b; color: var(--tb-accent); }\n");
      await settle();
      // The open tab shows a rollup fetched after the save: loaded, and without the row.
      await expect.poll(() => rowsOnceLoaded(page), { timeout: 15_000 }).toBe(0);
      expect(await page.evaluate(() => (window as unknown as { __pdSamePage?: true }).__pdSamePage)).toBe(true);
      // Findings ignore CSS: the save re-audited no component.
      expect(await liveReaudits()).toBe(before);
    } finally {
      await save(scssPath, original);
    }
    // The restore refreshes the open tab too, so nothing of this spec leaks into the next. Checked after the
    // finally, so a failure above is reported as itself, never as this check's.
    await settle();
    await expect.poll(() => rowsOnceLoaded(page), { timeout: 15_000 }).toBe(1);
  });
});
