// Shared E2E helpers.
//
// These were duplicated per spec — `gotoComponent` in 14 files, `selectTheme` in 2. The copies had
// drifted into THREE different readiness contracts, which is why this module exports two navigation
// helpers rather than one: merging them would silently change the wait for eleven specs.
//
//   1. `gotoComponent`      — resolves once the Stage says its document is ready (waitForStageReady,
//                             #274), whichever document that is. What most specs used.
//   2. `gotoComponentReady` — additionally waits for the REQUESTED component to be present inside
//                             the iframe, and for the Stage to say that document is ready
//                             (waitForStageReady, #274). Strictly stronger: it cannot resolve against
//                             the "about:blank" transitional state, which matters for specs that
//                             mutate files and then re-navigate.
//
// Tier 3 — additionally waiting for every linked stylesheet's cssRules to be reachable — stays
// local to css-external.spec.ts. It is used by one spec, needs a 15s budget, and exists to serve
// CSSOM rule-counting; hoisting a single-use helper would add indirection without removing any
// duplication.
//
// Each spec kept the tier it already had. Tier 1 waited only for a srcdoc until #274: a test could then
// act before the document had loaded, before the shell listened to it, or before the frame had its height.

import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Navigate to a component and wait until the Stage says its document is ready (waitForStageReady). */
/** The key that moves focus to the next control. Safari's Tab skips buttons and links by default, and its users press
 *  Option-Tab to reach them: in WebKit the specs press Alt+Tab, as they do. */
export const tabKey = (browserName: string): string => browserName === "webkit" ? "Alt+Tab" : "Tab";

/** Move focus to `selector` with the keyboard alone, from the start of the page, as a keyboard user gets there. */
export async function tabTo(page: Page, selector: string, browserName: string): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 50; i++) {
    await page.keyboard.press(tabKey(browserName));
    if (await page.evaluate(sel => document.activeElement?.matches(sel) ?? false, selector)) return;
  }
  throw new Error(`tabTo: ${selector} not reached in 50 presses of ${tabKey(browserName)}`);
}

export async function gotoComponent(page: Page, id: string, search = ""): Promise<void> {
  await page.goto(`/${id}${search}`);
  await waitForStageReady(page);
}

/**
 * Wait until the Stage says its document is ready (data-pd-ready, stage/frame-ready.ts, #274): loaded, the shell
 * listening to it, its height applied. With `id`, that document is the component's. The document's content alone is
 * there before all three.
 */
export async function waitForStageReady(page: Page, id?: string): Promise<void> {
  await page.waitForFunction((componentId: string | null) => {
    const f = document.getElementById("preview-frame") as HTMLIFrameElement | null;
    const ready = f?.getAttribute("data-pd-ready");
    if (!f || !ready || ready !== f.getAttribute("data-pd-doc")) return false;
    return componentId === null || !!f.contentDocument?.querySelector(`body[data-component-id='${componentId}']`);
  }, id ?? null);
}

/**
 * Navigate and wait until the Stage's document is the requested component's and ready (waitForStageReady) — not
 * merely any srcdoc. Use when a previous navigation or an HMR reload could leave a stale/blank document.
 */
export async function gotoComponentReady(page: Page, id: string, search = ""): Promise<void> {
  await page.goto(`/${id}${search}`);
  await waitForStageReady(page, id);
}

/**
 * Select a theme by value.
 *
 * The picker is radio inputs inside a <details> (it was a <select class="theme-select"> until it
 * was rebuilt). Dispatching `change` programmatically matches the old `selectOption()` semantics and
 * works even when the <li> chip covers the input.
 *
 * Throws when the radio is absent: a silent no-op here is exactly how a11y-rendered.spec.ts's
 * theme-rescan test came to assert nothing at all.
 */
export async function selectTheme(page: Page, name: string): Promise<void> {
  const found = await page.evaluate((n) => {
    const radio = document.querySelector(`input.theme-radio[value="${n}"]`) as HTMLInputElement | null;
    if (!radio) return false;
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }, name);
  if (!found) throw new Error(`selectTheme: no theme radio with value "${name}"`);
}

/** Open the Nav Rail's Filter disclosure (closed by default), as a reader does: a click on its summary. */
export async function openFilters(page: Page): Promise<void> {
  const details = page.locator("details.filter-picker");
  if (!(await details.evaluate(d => (d as HTMLDetailsElement).open))) await page.click(".filter-picker-summary");
}

/** The rail in a pinned font, the same on every machine: the repo's Montserrat (variable, every weight), scaled with
 *  size-adjust 90%, so the foot row needs 294.7px of its 303px at the default rail width: about 8px of slack for the
 *  pixel or two Linux and macOS render the same font apart over a line this long, and still too little for any real
 *  addition (a button, a longer label, a wider gap). The macOS system font it was fitted to needs 300.3px.
 *  The workbench's own font is system-ui, so whether the row is one line
 *  depends on the reader's font: a wider one (CI's Linux font) wraps it, cleanly, by design. Only the "one line"
 *  checks pin the font; the clean-wrap checks run in the machine's own font. */
const PINNED_FONT = readFileSync(new URL("../../../skins/experimental/assets/skin-experimental/fonts/montserrat-variable.woff2", import.meta.url)).toString("base64");
export async function pinRailFont(page: Page): Promise<void> {
  await page.addStyleTag({ content: `@font-face { font-family: "pd-pinned"; font-weight: 100 900; size-adjust: 90%;
    src: url(data:font/woff2;base64,${PINNED_FONT}); }
    .sidebar, .sidebar * { font-family: "pd-pinned" !important; }` });
  await page.evaluate(async () => { await document.fonts.load('16px "pd-pinned"'); await document.fonts.ready; });
}

/** The foot row's layout: how many lines its items take (by vertical centre), whether each stays inside the row,
 *  whether any two overlap, and the smallest segment height (the 24px target). Used by rail-review.spec.ts and text-size.spec.ts. */
export const footRow = (page: Page) => page.evaluate(() => {
  const g = document.querySelector(".rail-group-interface")!.getBoundingClientRect();
  const items = [".rail-group-interface .rail-group-label", ".rail-toggle-cluster", ".rail-scheme-options"]
    .map(s => document.querySelector(s)!.getBoundingClientRect());
  const centres = items.map(r => r.top + r.height / 2);
  const lines = centres.filter((c, i) => centres.slice(0, i).every(d => Math.abs(c - d) > 6)).length;
  return {
    lines,
    inside: items.every(r => r.left >= g.left - 0.5 && r.right <= g.right + 0.5),
    overlap: items.some((a, i) => items.some((b, j) => i < j && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)),
    minTarget: Math.round(Math.min(...[...document.querySelectorAll(".rail-scheme-option")].map(o => o.getBoundingClientRect().height))),
  };
});

// ---- The workbench's polish (workbench-polish.spec.ts, and at 200% text in text-size.spec.ts) ----

/** The Copy button's place in the Dock, and the row it sits in. */
export const copyPlace = (page: Page) => page.evaluate(() => {
  const dock = document.querySelector(".dock")!.getBoundingClientRect();
  const btn = document.querySelector(".dock-copy-btn")!.getBoundingClientRect();
  const row = document.querySelector(".dock-facets")!.getBoundingClientRect();
  return { top: btn.top - dock.top, right: dock.right - btn.right, rowH: row.height, inside: btn.left >= dock.left && btn.right <= dock.right };
});

/** The first line of text in an element: its left edge from the Dock's, and its font size. */
export const firstLine = (page: Page, sel: string) => page.evaluate((sel) => {
  const el = document.querySelector(sel)!;
  const range = document.createRange();
  range.selectNodeContents(el);
  const line = [...range.getClientRects()].find((r) => r.width > 0)!;
  return { left: line.left - document.querySelector(".dock")!.getBoundingClientRect().left, size: parseFloat(getComputedStyle(el).fontSize) };
}, sel);

/** The colour-vision types by row, top to bottom. */
export const cvdRows = (page: Page) => page.evaluate(() => {
  const rows = new Map<number, string[]>();
  for (const b of document.querySelectorAll(".cvd-type-btn")) {
    const top = Math.round(b.getBoundingClientRect().top);
    rows.set(top, [...(rows.get(top) ?? []), (b.textContent ?? "").trim()]);
  }
  return [...rows.entries()].sort(([a], [b]) => a - b).map(([, names]) => names);
});

/** Scrolls the tree past the Atoms head and returns what shows between the tree's top edge and the pinned head. */
export const aboveThePinnedHead = (page: Page) => page.evaluate(async () => {
  const tree = document.querySelector(".sidebar-tree")!;
  const section = document.querySelector('.sidebar-tree > .tree-node[data-path="atoms"]')!;
  const head = section.querySelector(":scope > .tree-folder-row")!;
  // Into the Atoms section by three of its rows, measured against the tree, so its head is the one pinned.
  const rowH = section.querySelector(".tree-link")!.getBoundingClientRect().height;
  tree.scrollTop += section.getBoundingClientRect().top - tree.getBoundingClientRect().top + 3 * rowH;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const t = tree.getBoundingClientRect(), h = head.getBoundingClientRect(), s = section.getBoundingClientRect();
  const rows = [...tree.querySelectorAll(".tree-link")].filter((a) => {
    const b = a.getBoundingClientRect();
    return b.height > 0 && Math.min(b.bottom, h.top) - Math.max(b.top, t.top) > 0.5;
  }).map((a) => (a.textContent ?? "").trim());
  return { strip: h.top - t.top, rows, pinned: s.top < t.top && s.bottom > h.bottom };
});
