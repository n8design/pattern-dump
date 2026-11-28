// The Inspector's Audit facet — the corpus diagnostics view.
//
// Selection-INDEPENDENT: it shows the whole corpus, never the selected component, and renders from a
// cached rollup. auditState/auditRollup are module-private; the only way another module changes them
// is clearAuditError(), which is why that function exists rather than the tab handler writing the
// state directly as it used to.

import type { AuditRollup } from "@pattern-dump/contracts";
import { generationBehind } from "@pattern-dump/contracts";
import { dom } from "../core/dom.js";
import { store } from "../core/store.js";
import { fetchAuditRollup, renderAuditView } from "./audit-view.js";

// Selection-independent. Renders from a cached rollup; a `renderPanel()` fired by a selection change
// re-renders from cache (no refetch). A load is kicked only on first open (idle) and by refreshAudit()
// (HMR). The state enum keeps a failed fetch from re-triggering a load on every render.
type AuditState = "idle" | "loading" | "loaded" | "error";
let auditState: AuditState = "idle";
let auditRollup: AuditRollup | null = null;
// The request whose answer may be shown: starting a new one aborts the one before, and an answer that
// arrives for any other request is dropped, so the newest rollup always wins.
let inFlight: AbortController | null = null;
// The newest live-reload generation a refresh was started for (refreshAudit).
let refreshedFor: string | undefined;

export async function loadAudit(): Promise<void> {
  inFlight?.abort();
  const request = new AbortController();
  inFlight = request;
  // A refresh of a rollup already on screen keeps it there until the new one arrives: no placeholder, so
  // the tab keeps its scroll position and focus. Only a first load (or one after an error) shows it.
  const refreshing = auditState === "loaded" && auditRollup !== null;
  if (!refreshing) {
    auditState = "loading";
    if (store.local.panelTab === "audit") renderAuditFacet(); // show the loading placeholder now
  }
  let rollup: AuditRollup | null;
  try {
    rollup = await fetchAuditRollup(request.signal);
  } catch {
    rollup = null; // a failed fetch, or this one aborted for a newer one
  }
  if (inFlight !== request) return; // a newer request was started meanwhile: its answer is the one shown
  inFlight = null;
  auditRollup = rollup;
  auditState = rollup ? "loaded" : "error";
  if (store.local.panelTab !== "audit") return;
  if (refreshing && rollup) showInPlace(rollup);
  else renderAuditFacet(); // render result / error
}

/**
 * Fetch the audit again: the tab's own refresh, and the HMR hook. `generation` is the live-reload generation
 * of the message that asked for it. One save sends all its messages at one generation, one per changed
 * component, so a refresh already started for that generation (or a newer one) covers them: one save, one
 * request. Without a generation (an error message, or a server without live reload) it always refetches.
 */
export function refreshAudit(generation?: string): void {
  if (generation !== undefined) {
    if (refreshedFor !== undefined && !generationBehind(refreshedFor, generation)) return;
    refreshedFor = generation;
  }
  void loadAudit();
}

// The new rollup in place of the one on screen, keeping what the reader had: the scroll position, which
// collapsible sections were open, and the focused link or summary (found again by its text and target).
function showInPlace(rollup: AuditRollup): void {
  const box = dom.panelContent;
  const { scrollTop, scrollLeft } = box;
  const active = document.activeElement;
  const focused = active instanceof HTMLElement && box.contains(active) ? focusKey(active) : null;
  const open = Array.from(box.querySelectorAll("details"), d => d.open);
  box.replaceChildren(renderAuditView(rollup));
  box.querySelectorAll("details").forEach((d, i) => { const was = open[i]; if (was !== undefined) d.open = was; });
  if (focused) {
    const again = Array.from(box.querySelectorAll<HTMLElement>(focused.tag)).find(e => focusKey(e).id === focused.id);
    again?.focus({ preventScroll: true });
  }
  box.scrollTop = scrollTop;
  box.scrollLeft = scrollLeft;
}

function focusKey(e: HTMLElement): { tag: string; id: string } {
  const tag = e.tagName.toLowerCase();
  return { tag, id: `${e.className}|${e.getAttribute("href") ?? ""}|${e.textContent ?? ""}` };
}

/**
 * Clear a stuck error so the next render retries.
 *
 * A failed audit is sticky BY DESIGN: renderPanel runs on every navigation, so retrying on render
 * would hammer a failing endpoint once per component change. But reopening the tab is a deliberate
 * user action, and the panel's own copy promises "Reopen the tab to retry" — so the tab handler
 * calls this, and only an `error` is reset. A `loaded` facet still renders from cache.
 *
 * Exists so the auditState write lives with auditState. The tab handler used to mutate it directly,
 * the one place outside this group that did — which would have been a cross-module write the moment
 * the audit facet became its own module.
 */
export function clearAuditError(): void {
  if (auditState === "error") auditState = "idle";
}

export function renderAuditFacet(): void {
  if (auditState === "idle") { void loadAudit(); return; } // first open → kick a load (it renders)
  if (auditState === "loaded" && auditRollup) {
    dom.panelContent.replaceChildren(renderAuditView(auditRollup));
    return;
  }
  dom.panelContent.innerHTML =
    "<section class='audit-panel' aria-label='Corpus diagnostics audit'>" +
    (auditState === "loading"
      ? "<p class='audit-loading'>Loading corpus audit…</p>"
      : "<p class='audit-error'>Corpus audit unavailable. Reopen the tab to retry.</p>") +
    "</section>";
}
