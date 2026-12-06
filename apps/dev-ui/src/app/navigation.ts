// Navigation — rendering every region for a selection.
//
// The first module in app/, the orchestration layer. It lives here rather than core/ because it
// genuinely has to reach into several regions at once: applyComponent alone updates the stage
// (viewport), the dock (diagnostics, tabs), the Inspector (panel) and the Nav Rail (active item).
// core/ imports nothing outside itself; app/ is the only layer allowed to import regions.
//
// The URL is the single source of truth. A link click only pushes the URL; the router then calls
// into here. Nothing in this module decides WHERE to go — only how to render what the URL says.
//
// The per-selection cache resets here are similar but NOT identical, and must not be collapsed into
// one helper: applyComponent resets the render pair and then SEEDS dataCache/dataRaw from the payload,
// while swapVariant and navigateOverview null all four. init-order.spec.ts pins the consequence.

import type { ComponentDetail, FolderOverview, TreeNode } from "@pattern-dump/contracts";
import { fetchTokens } from "../core/tokens.js";
import { renderTokensView } from "../stage/tokens-view.js";
import { WORKBENCH_ROUTES } from "@pattern-dump/contracts";
import { componentUrl, overviewUrl, previewUrl } from "@pattern-dump/contracts";
import { dom } from "../core/dom.js";
import { behindHeard, claim, fetchDetail, generationOf, loadDocument } from "../core/generation.js";
import { extractHighlightedPre } from "../core/html-util.js";
import { routeFromPathname, routeHref } from "../core/runtime.js";
import { session } from "../core/session.js";
import { documentTitle } from "../core/title.js";
import { store } from "../core/store.js";
import { runRenderedA11yScan } from "../dock/a11y-scan.js";
import { refreshDiagnostics } from "../dock/diagnostics.js";
import { fetchAndShowData, fetchAndShowHtml, switchDockTab } from "../dock/tabs.js";
import { renderPanel } from "../inspector/panel.js";
import { setActiveTreeItem } from "../rail/tree.js";
import { crossfade, showDocument } from "../stage/frame-document.js";
import { applyViewport, isDiscoRunning, stopDisco } from "../stage/viewport.js";
import { applyLayout, hideLayoutToggle } from "../stage/layout-toggle.js";
import { buildVariantsGallery, renderOverview } from "./galleries.js";

// ---- Apply: render all regions for a loaded ComponentDetail ----
// Called by navigate() for both the click-path and popstate-path. The URL is
// the single source of truth: iframe src and rendered-HTML tab both derive from
// the current route + variant, not from local state.
//
// What it writes is in two layers (ViewClaim, below): the page (the component's view, everything its detail gives)
// and the variant (the preview, the variant's data, the select and the hash). A variant picked while the detail or
// the preview was on its way is newer: the page is still applied, the variant stays the pick's.

export async function applyComponent(detail: ComponentDetail, variant?: string, generation: string | null = null,
  claimed: ViewClaim = ALWAYS): Promise<void> {
  if (!claimed.page()) return;
  // A variant of this component picked since the navigation started (swapVariant): its preview, data and hash stand.
  const picked = !claimed.variant();
  // The diagnostics are the variant's the detail was asked with: after a pick, the ones shown stay (the pick's own
  // detail brings its variant's, swapVariant).
  session.current = picked && session.current?.id === detail.id ? { ...detail, diagnostics: session.current.diagnostics } : detail;
  if (!picked) {
    session.currentVariant = variant ?? null;
    session.renderedHtmlCache = null;
    session.rawRenderedHtml = null;
  }

  session.stageMode = "single";
  dom.panel.hidden = false;
  dom.singlePreview.hidden = false;
  dom.categoryOverview.hidden = true;
  dom.variantsGalleryEl.hidden = true;
  applyLayout();
  dom.previewCaption.textContent = detail.id;

  populateVariantSelect(detail.variants);

  // Reconcile rule 1 (mirrors store.reconcile): unknown variant → clear hash, fall back to default.
  const isKnownVariant = !variant || detail.variants.some(v => v.name === variant);
  if (!isKnownVariant && !picked) {
    session.currentVariant = null;
    variant = undefined;
    history.replaceState(null, "", window.location.pathname + (window.location.search || ""));
  }

  dom.variantSelect.value = picked ? session.currentVariant ?? "" : variant ?? "";
  dom.variantBar.hidden = detail.variants.length === 0;

  // If navigating to a private component, reveal the tree's private nodes so the
  // highlighted item is actually visible (regardless of current "Show private" state).
  if (session.componentRegistry.get(detail.id)?.visibility === "private" && !dom.showInternalsCheck.checked) {
    dom.showInternalsCheck.checked = true;
    dom.showInternalsCheck.dispatchEvent(new Event("change"));
  }
  // Likewise a deprecated or removed component opened while its filter hides it.
  const status = session.componentRegistry.get(detail.id)?.status;
  for (const [s, box] of [["deprecated", dom.showDeprecatedCheck], ["removed", dom.showRemovedCheck]] as const) {
    if (status === s && !box.checked) { box.checked = true; box.dispatchEvent(new Event("change")); }
  }
  // Likewise a package component opened while packages are hidden (a link, the URL, Relationships).
  if (session.componentRegistry.get(detail.id)?.source && !dom.showPackagesCheck.checked) {
    dom.showPackagesCheck.checked = true;
    dom.showPackagesCheck.dispatchEvent(new Event("change"));
  }

  // Default variant: use the document carried in the payload (no extra request).
  // Non-default variant: fetch the standalone preview document on demand with theme baked in.
  // A detail taken before a change the shell has heard of (sent while it was in flight, and ignored then:
  // this was not yet the current component) is fetched again, preview included (core/generation.ts).
  claim("detail", detail.id, generation);
  const key = `${detail.id}~${(variant && isKnownVariant) ? variant : ""}`;
  // The preview is this navigation's while no navigation and no variant pick has come since.
  const wanted = (): boolean => claimed.variant() && session.current?.id === detail.id;
  // The detail's document is built with the default theme. With another theme in effect, the preview is fetched with
  // it baked in, as a variant's is, so the frame never first paints the default and then switches.
  const theme = store.local.theme || undefined;
  const otherTheme = theme !== undefined && theme !== session.serverDefaultTheme;
  if (picked) {
    // A refresh, the pick made while its detail was on its way: the pick's preview was fetched before the detail
    // arrived, so it is fetched again, for the variant shown now (a pick since drops it).
    if (claimed.refresh) {
      const now = variantClaim();
      const shownNow = session.currentVariant ?? undefined;
      void loadDocument("preview", `${detail.id}~${shownNow ?? ""}`, previewUrl(detail.id, shownNow, theme),
        doc => { showDocument(dom.iframe, doc); }, () => now() && session.current?.id === detail.id);
    }
  } else if ((variant && isKnownVariant) || otherTheme) {
    await loadDocument("preview", key, previewUrl(detail.id, variant && isKnownVariant ? variant : undefined, theme),
      doc => { showDocument(dom.iframe, doc, crossfade()); }, wanted);
    // Another view was chosen while the preview loaded (a folder, another component): the rest is its to set (#189).
    if (!claimed.page()) return;
  } else {
    claim("preview", key, generation);
    const _html = detail.document ?? "";
    showDocument(dom.iframe, _html, crossfade());
    if (behindHeard(generation)) {
      // The default variant's document: not wanted once another variant is picked meanwhile (swapVariant).
      void loadDocument("preview", key, previewUrl(detail.id, undefined, store.local.theme || undefined),
        doc => { showDocument(dom.iframe, doc); }, wanted);
      // The detail again, for the variant shown: its diagnostics are that variant's, so a pick before it returns
      // drops it (the pick fetches its own).
      void fetchDetail(detail.id).then(d => { if (d && wanted()) { session.current = d; void renderPanel(); } }).catch(() => {});
    }
  }

  // Reset content-fit height so pd-height can set it fresh for the new component. Not after a pick with no new
  // document to come: the pick's preview has set it already, and the frame would shrink and grow again.
  if (!picked || claimed.refresh) dom.iframe.style.removeProperty("--vp-h");

  // Re-apply the current viewport to the new srcdoc without resetting the mode.
  if (isDiscoRunning()) stopDisco();
  applyViewport();

  delete dom.dockEl.dataset.mode;
  dom.hbsBody.innerHTML = extractHighlightedPre(detail.source.hbsHighlighted);
  dom.htmlBody.innerHTML = "";

  const hasData = detail.source.json !== undefined;
  dom.dockFacetDataBtn.hidden = !hasData;
  // The data is the variant layer's: after a pick, it stays as the pick left it (swapVariant fetches the picked
  // variant's when shown).
  if (claimed.variant()) {
    if (hasData) {
      session.dataCache = detail.source.jsonHighlighted ?? null;
      session.dataRaw   = detail.source.json ?? null;
      dom.dataBody.innerHTML = session.dataCache ? extractHighlightedPre(session.dataCache) : "";
    } else {
      session.dataCache = null;
      session.dataRaw   = null;
      dom.dataBody.innerHTML = "";
    }
  }

  const hasSchema = detail.source.schema !== undefined;
  dom.dockFacetSchemaBtn.hidden = !hasSchema;
  dom.schemaBody.innerHTML = hasSchema
    ? extractHighlightedPre(detail.source.schemaHighlighted ?? "")
    : "";

  // Clear rendered findings; always scanPending = false here because applyComponent
  // immediately resets to source tab — switchDockTab("diagnostics") arms the gate
  // and starts the scan when the user actually views the panel.
  session.renderedA11y = [];
  session.scanPending = false;
  refreshDiagnostics();

  switchDockTab("source", "hbs");

  setActiveTreeItem(detail.id);

  await renderPanel();
}

// ---- Cheap variant swap (same component, different variant) ----
// Used by variantSelect.change, hashchange, and routeFromCurrentLocation when only the
// variant (hash) changes. Fetches the preview doc only — no full component detail re-fetch.

export async function swapVariant(componentId: string, variant: string | null): Promise<void> {
  if (!session.current || session.current.id !== componentId) return;
  // Only while the URL still names this component: a hashchange that follows a popstate to another path is that
  // navigation's, and must not cancel it.
  if (routeOf() !== componentId) return;
  // A pick changes the variant layer only: a navigation or refresh of this component still on its way applies its page.
  // A navigation elsewhere still on its way (Back to this component, or a pick in its select before the other view
  // arrived) is older: the pick goes back to this component, as a navigation does (#264 review). The component's own
  // gallery is this component: it fetches nothing, so a refresh on its way still applies (#296).
  if (navTarget !== componentId && navTarget !== `${componentId}/variants`) {
    navigationClaim(componentId);
    // The cancelled navigation's tab title and Tokens link go back to the component shown (#297).
    document.title = documentTitle(session.brandTitle, session.current.title);
    dom.tokensLink.removeAttribute("aria-current");
  }
  const mine = variantClaim(true);
  session.currentVariant = variant;
  session.renderedHtmlCache = null;
  session.rawRenderedHtml = null;
  session.dataCache = null;
  session.dataRaw = null;
  dom.htmlBody.innerHTML = "";
  dom.dataBody.innerHTML = "";
  dom.variantSelect.value = variant ?? "";

  await loadDocument("preview", `${componentId}~${variant ?? ""}`, previewUrl(componentId, variant ?? undefined, store.local.theme || undefined),
    doc => { showDocument(dom.iframe, doc, crossfade()); },
    () => mine() && session.current?.id === componentId);
  if (!mine()) return;

  const dock = store.local.dock;
  if (dock.dockTab === "html") await fetchAndShowHtml();
  if (dock.dockTab === "source" && dock.sourceFacet === "data") await fetchAndShowData();

  // Re-fetch component detail so diagnostics + relationships stay fresh for the new variant.
  void fetchDetail(componentId, variant ?? undefined)
    .then(d => {
      if (!d || !mine()) return;
      session.current = d;
      session.renderedA11y = [];
      session.scanPending = store.local.dock.dockTab === "diagnostics";
      refreshDiagnostics();
      if (store.local.dock.dockTab === "diagnostics") {
        dom.iframe.addEventListener("load", () => void runRenderedA11yScan(), { once: true });
      }
    })
    .catch(() => { /* ignore — stale detail is better than a crash */ });
}

// ---- Which response may write which part of the view: a late one never overwrites a newer view (#189) ----
//
// Two layers, two sequence numbers. The page layer (the component or folder, and everything its detail gives) is
// claimed by every navigation; the variant layer (the preview, the variant's data, the select and the hash) by every
// navigation and every variant pick. A response writes a layer only while no newer claim on it has been taken, so a
// pick never cancels the page a navigation or refresh brings, and a navigation cancels both.

let pageSeq = 0;
let variantSeq = 0;
/** What the latest navigation went to: a component, a folder, a gallery ("<id>/variants"), the Tokens view. */
let navTarget: string | null = null;
/** The route the URL names now, as a tree path ("atoms/button"). */
const routeOf = (): string => routeFromPathname(window.location.pathname).slice(1);

/** A navigation's or a refresh's hold on the view: `page`, while no later navigation has started; `variant`, while
 *  no later navigation or variant pick has. `refresh`: it shows again what is shown, and took no claim of its own. */
export interface ViewClaim { page: () => boolean; variant: () => boolean; refresh: boolean }
const ALWAYS: ViewClaim = { page: () => true, variant: () => true, refresh: false };

/** A navigation to `target`: claims both layers. */
function navigationClaim(target: string): ViewClaim {
  navTarget = target;
  const page = ++pageSeq, variant = ++variantSeq;
  return { page: () => page === pageSeq, variant: () => page === pageSeq && variant === variantSeq, refresh: false };
}

/** The variant layer as it is now, without claiming it (`take`: a pick, which claims it). */
function variantClaim(take = false): () => boolean {
  const page = pageSeq, variant = take ? ++variantSeq : variantSeq;
  return () => page === pageSeq && variant === variantSeq;
}

/** A refresh of the component shown (a reload, a frame that left its document) claims nothing: it never cancels a
 *  navigation or a pick. It applies while it still refreshes what is shown and what the URL names. */
function refreshClaim(componentId: string): ViewClaim {
  const page = pageSeq, variant = variantSeq;
  const shown = (): boolean => session.current?.id === componentId && routeOf() === componentId;
  return { page: () => page === pageSeq && shown(), variant: () => page === pageSeq && variant === variantSeq && shown(), refresh: true };
}

// ---- Navigate: single component ----

/** `refresh`: show the component again as it is now, without claiming the view (refreshClaim). */
export async function navigate(componentId: string, variant?: string, o: { refresh?: boolean } = {}): Promise<void> {
  const claimed = o.refresh ? refreshClaim(componentId) : navigationClaim(componentId);
  try {
    const res = await fetch(componentUrl(componentId, variant));
    if (!claimed.page()) return;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const detail = await res.json() as ComponentDetail;
    await applyComponent(detail, variant, generationOf(res), claimed);
  } catch (e) {
    if (!claimed.page()) return;
    console.error("[pd] Navigate error:", e);
    showStageMessage(`Could not load “${componentId}”: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---- Navigate: a path the tree does not know ----

/**
 * A route that names no component or folder in the tree. A component quarantined by a handle
 * collision is left out of the tree but still has a detail route, so ask the server first; only
 * when it has nothing either is the route unknown.
 */
export async function navigateUnknown(path: string, variant?: string): Promise<void> {
  const claimed = navigationClaim(path);
  const res = await fetch(componentUrl(path, variant)).catch(() => null);
  if (!claimed.page()) return;
  if (res?.ok) {
    const detail = await res.json() as ComponentDetail;
    await applyComponent(detail, variant, generationOf(res), claimed);
    return;
  }
  showStageMessage(`No component or folder “${path}”.`, closestPaths(path));
}

/** Up to three tree paths that `path` probably meant: the same name elsewhere first, then small typos. */
function closestPaths(path: string): string[] {
  const all: string[] = [];
  const walk = (nodes: TreeNode[]) => { for (const n of nodes) { all.push(n.path); if (n.children) walk(n.children); } };
  walk(session.tree.roots);
  const name = path.split("/").pop() ?? path;
  const sameName = all.filter(p => p.split("/").pop() === name);
  const near = all
    .map(p => ({ p, d: editDistance(p, path) }))
    .filter(({ p, d }) => d <= Math.max(2, Math.floor(path.length / 5)) && !sameName.includes(p))
    .sort((a, b) => a.d - b.d)
    .map(({ p }) => p);
  return [...sameName, ...near].slice(0, 3);
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

// ---- The Stage without a component: folder pages and messages ----

/** Leave the component view: no current component, the folder area shown, source tabs hidden. */
function showFolderArea(activePath: string): void {
  session.current = null;
  session.currentVariant = null;
  session.renderedHtmlCache = null;
  session.rawRenderedHtml = null;
  session.dataCache = null;
  session.dataRaw = null;

  session.stageMode = "single";
  dom.variantBar.hidden = true;
  dom.panel.hidden = true;
  dom.singlePreview.hidden = true;
  dom.categoryOverview.hidden = false;
  dom.variantsGalleryEl.hidden = true;
  dom.stageView.removeAttribute("data-layout");
  hideLayoutToggle();

  // Overview: hide source tabs, switch to console.
  dom.dockEl.dataset.mode = "overview";
  switchDockTab("console");

  setActiveTreeItem(activePath);
}

/**
 * Say something in the Stage instead of showing a preview: an unknown route, or a view that failed
 * to load. Suggestions are component or folder paths, offered as links.
 */
export function showStageMessage(message: string, suggestions: string[] = []): void {
  showFolderArea("");
  dom.categoryOverview.innerHTML = "";
  const box = document.createElement("div");
  box.className = "stage-message";
  box.setAttribute("role", "status");
  const p = document.createElement("p");
  p.textContent = message;
  box.appendChild(p);
  if (suggestions.length > 0) {
    const intro = document.createElement("p");
    intro.textContent = "Did you mean:";
    const list = document.createElement("ul");
    for (const s of suggestions) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = routeHref(`/${s}`);
      a.textContent = s;
      li.appendChild(a);
      list.appendChild(li);
    }
    box.append(intro, list);
  }
  dom.categoryOverview.appendChild(box);
}

// ---- Navigate: folder overview ----

export async function navigateOverview(folderPath: string): Promise<void> {
  const claimed = navigationClaim(folderPath);
  try {
    const res = await fetch(overviewUrl(folderPath));
    if (!claimed.page()) return;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const overview = await res.json() as FolderOverview;
    if (!claimed.page()) return;
    showFolderArea(folderPath);
    renderOverview(overview);
    await renderPanel();
  } catch (e) {
    if (!claimed.page()) return;
    console.error("[pd] Overview error:", e);
    const what = folderPath ? `“${folderPath}”` : "the style guide’s overview";
    showStageMessage(`Could not load ${what}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---- Navigate: the Tokens view ----

/** Each read of the tokens, a navigation's or a refresh's: only the latest draws the view or its error, so an older
 *  answer never lands over a fresher one (#295). Apart from the page claim: a refresh still cancels no navigation. */
let tokensSeq = 0;

/** `refresh`: read the open Tokens view again (refreshTokens), without claiming the view: a navigation started
 *  meanwhile is newer, and one still on its way is never cancelled by it. */
export async function navigateTokens(o: { refresh?: boolean } = {}): Promise<void> {
  const onTokens = (): boolean => `/${routeOf()}` === WORKBENCH_ROUTES.tokens;
  if (o.refresh && !onTokens()) return;
  const read = ++tokensSeq;
  const latest = (): boolean => read === tokensSeq;
  const claimed: ViewClaim = o.refresh
    ? (() => { const page = pageSeq; const p = (): boolean => page === pageSeq; return { page: p, variant: p, refresh: true }; })()
    : navigationClaim(WORKBENCH_ROUTES.tokens);
  try {
    const answer = await fetchTokens();
    // A navigation while the tokens were read has moved on: the view isn't drawn over it.
    if (!claimed.page() || !onTokens() || !latest()) return;
    showFolderArea("");
    renderTokensView(dom.categoryOverview, answer);
    await renderPanel();
  } catch (e) {
    if (!claimed.page() || !latest()) return;
    console.error("[pd] Tokens error:", e);
    showStageMessage(`Could not load the tokens: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Read the open Tokens view again after a save: one read at a time, and one more after it when saves came during it
 *  (a save sends a message per changed component). */
let refreshing: Promise<void> | null = null;
let again = false;
export function refreshTokens(): void {
  if (refreshing) { again = true; return; }
  refreshing = navigateTokens({ refresh: true }).finally(() => {
    refreshing = null;
    if (again) { again = false; refreshTokens(); }
  });
}

// ---- Navigate: variants gallery ----

export async function navigateVariants(componentId: string): Promise<void> {
  const claimed = navigationClaim(`${componentId}/variants`);
  try {
    if (!session.current || session.current.id !== componentId) {
      const res = await fetch(componentUrl(componentId));
      if (!claimed.page()) return;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const detail = await res.json() as ComponentDetail;
      if (!claimed.page()) return;
      session.current = detail;
    }
    session.currentVariant = null;
    session.renderedHtmlCache = null;
    session.rawRenderedHtml = null;
    session.dataCache = null;
    session.dataRaw = null;
    session.stageMode = "variants";

    dom.panel.hidden = false;
    dom.singlePreview.hidden = true;
    dom.categoryOverview.hidden = true;
    dom.variantsGalleryEl.hidden = false;
    applyLayout();

    populateVariantSelect(session.current.variants);
    dom.variantSelect.value = "__all__";
    dom.variantBar.hidden = false;

    void buildVariantsGallery();

    delete dom.dockEl.dataset.mode;
    dom.hbsBody.innerHTML = extractHighlightedPre(session.current.source.hbsHighlighted);
    dom.htmlBody.innerHTML = "";

    const hasData = session.current.source.json !== undefined;
    dom.dockFacetDataBtn.hidden = !hasData;
    if (hasData) {
      session.dataCache = session.current.source.jsonHighlighted ?? null;
      session.dataRaw   = session.current.source.json ?? null;
      dom.dataBody.innerHTML = session.dataCache ? extractHighlightedPre(session.dataCache) : "";
    } else {
      session.dataCache = null;
      session.dataRaw   = null;
      dom.dataBody.innerHTML = "";
    }

    const hasSchema = session.current.source.schema !== undefined;
    dom.dockFacetSchemaBtn.hidden = !hasSchema;
    dom.schemaBody.innerHTML = hasSchema
      ? extractHighlightedPre(session.current.source.schemaHighlighted ?? "")
      : "";

    switchDockTab("source", "hbs");

    setActiveTreeItem(componentId);
    await renderPanel();
  } catch (e) {
    if (!claimed.page()) return;
    console.error("[pd] Variants navigate error:", e);
  }
}

export function populateVariantSelect(variants: ComponentDetail["variants"]): void {
  dom.variantSelect.innerHTML = '<option value="">default</option>';
  for (const v of variants) {
    const opt = document.createElement("option");
    opt.value = v.name;
    opt.textContent = v.name;
    dom.variantSelect.appendChild(opt);
  }
  if (variants.length > 0) {
    dom.variantSelect.appendChild(document.createElement("hr"));
    const allOpt = document.createElement("option");
    allOpt.value = "__all__";
    allOpt.textContent = "All variants";
    dom.variantSelect.appendChild(allOpt);
  }
}
