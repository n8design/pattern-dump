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
import { componentUrl, overviewUrl, previewUrl } from "@pattern-dump/contracts";
import { dom } from "../core/dom.js";
import { behindHeard, claim, fetchDetail, generationOf, loadDocument } from "../core/generation.js";
import { extractHighlightedPre } from "../core/html-util.js";
import { routeFromPathname, routeHref } from "../core/runtime.js";
import { session } from "../core/session.js";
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

export async function applyComponent(detail: ComponentDetail, variant?: string, generation: string | null = null,
  /** The navigation's claim (claimView): false once a later navigation, or a variant picked meanwhile, took the Stage. */
  claimed: Claim = Object.assign(() => true, { view: () => true })): Promise<void> {
  session.current = detail;
  session.currentVariant = variant ?? null;
  session.renderedHtmlCache = null;
  session.rawRenderedHtml = null;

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
  if (!isKnownVariant) {
    session.currentVariant = null;
    variant = undefined;
    history.replaceState(null, "", window.location.pathname + (window.location.search || ""));
  }

  dom.variantSelect.value = variant ?? "";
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
  // Still this preview: the claim holds, and the component and the variant shown are the ones this load is for (a
  // variant picked while a preview loaded is newer, #264 review).
  const shownVariant = variant && isKnownVariant ? variant : null;
  const wanted = (): boolean => claimed() && session.current?.id === detail.id && session.currentVariant === shownVariant;
  // Still this component's view: no navigation since, though a variant of it may have been picked. The dock, the
  // Inspector and the tree are the component's, whichever variant the Stage shows (#264 review).
  const ours = (): boolean => claimed.view() && session.current?.id === detail.id;
  // The detail's document is built with the default theme. With another theme in effect, the preview is fetched with
  // it baked in, as a variant's is, so the frame never first paints the default and then switches.
  const theme = store.local.theme || undefined;
  const otherTheme = theme !== undefined && theme !== session.serverDefaultTheme;
  if ((variant && isKnownVariant) || otherTheme) {
    await loadDocument("preview", key, previewUrl(detail.id, variant && isKnownVariant ? variant : undefined, theme),
      doc => { showDocument(dom.iframe, doc, crossfade()); }, wanted);
    // Another view was chosen while the preview loaded (a folder, another component): the rest is its to set (#189).
    if (!ours()) return;
  } else {
    claim("preview", key, generation);
    const _html = detail.document ?? "";
    showDocument(dom.iframe, _html, crossfade());
    if (behindHeard(generation)) {
      // The default variant's document: not wanted once another variant is picked meanwhile (swapVariant).
      void loadDocument("preview", key, previewUrl(detail.id, undefined, store.local.theme || undefined),
        doc => { showDocument(dom.iframe, doc); }, wanted);
      void fetchDetail(detail.id).then(d => { if (d) { session.current = d; void renderPanel(); } }).catch(() => {});
    }
  }

  // Reset content-fit height so pd-height can set it fresh for the new component.
  dom.iframe.style.removeProperty("--vp-h");

  // Re-apply the current viewport to the new srcdoc without resetting the mode.
  if (isDiscoRunning()) stopDisco();
  applyViewport();

  delete dom.dockEl.dataset.mode;
  dom.hbsBody.innerHTML = extractHighlightedPre(detail.source.hbsHighlighted);
  dom.htmlBody.innerHTML = "";

  const hasData = detail.source.json !== undefined;
  dom.dockFacetDataBtn.hidden = !hasData;
  // A variant picked while the preview loaded: the detail's data is the variant it was asked with, so the data stays
  // as the pick left it, fetched for its own variant when shown (swapVariant).
  const dataOurs = session.currentVariant === shownVariant;
  if (dataOurs && hasData) {
    session.dataCache = detail.source.jsonHighlighted ?? null;
    session.dataRaw   = detail.source.json ?? null;
    dom.dataBody.innerHTML = session.dataCache ? extractHighlightedPre(session.dataCache) : "";
  } else if (dataOurs) {
    session.dataCache = null;
    session.dataRaw   = null;
    dom.dataBody.innerHTML = "";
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
  // navigation's, and must not cancel it (#264 review).
  if (routeOf() !== componentId) return;
  // A navigation still on its way (to a folder, say) is older than this one. The component's own, still applying, keeps
  // its view: only its preview is this pick's now.
  claimView(false, true);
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
    () => session.current?.id === componentId && session.currentVariant === variant);

  const dock = store.local.dock;
  if (dock.dockTab === "html") await fetchAndShowHtml();
  if (dock.dockTab === "source" && dock.sourceFacet === "data") await fetchAndShowData();

  // Re-fetch component detail so diagnostics + relationships stay fresh for the new variant.
  void fetchDetail(componentId, variant ?? undefined)
    .then(d => {
      if (!d) return;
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

// ---- Which view the Stage is going to: a late response never overwrites a newer one (#189) ----

let viewSeq = 0;
/** Bumped by navigations only: a variant picked on the component shown leaves its view standing (Claim.view). */
let pageSeq = 0;
/** The route the URL names now, as a tree path ("atoms/button"). */
const routeOf = (): string => routeFromPathname(window.location.pathname).slice(1);
/**
 * A navigation the Stage is going to show. The answer stays true until a later navigation starts; a response that
 * arrives after that is dropped, so the Stage never shows a view the URL no longer names. A refresh of what is shown
 * (a reload, a frame that left its document) takes no claim of its own: it never cancels a navigation the user
 * started, a later one drops it, and so does one still on its way (stillShown).
 */
function claimView(refresh = false, variantPick = false): Claim {
  const mine = refresh ? viewSeq : ++viewSeq;
  const minePage = refresh || variantPick ? pageSeq : ++pageSeq;
  return Object.assign(() => mine === viewSeq, { view: () => minePage === pageSeq });
}

/** A navigation's claim: true while no later navigation or variant pick has started. `view`: true while no later
 *  navigation has started, a variant picked on the component meanwhile included. */
export type Claim = (() => boolean) & { view: () => boolean };

/** A refresh applies only while it still refreshes what is shown, and what the URL names: a navigation the user
 *  started before it, still on its way, has already moved the URL. */
const stillShown = (componentId: string): boolean => session.current?.id === componentId && routeOf() === componentId;

// ---- Navigate: single component ----

/** `refresh`: show the component again as it is now, without claiming the Stage (claimView). */
export async function navigate(componentId: string, variant?: string, o: { refresh?: boolean } = {}): Promise<void> {
  const claimed = claimView(o.refresh);
  const current: Claim = o.refresh
    ? Object.assign(() => claimed() && stillShown(componentId), { view: () => claimed.view() && stillShown(componentId) })
    : claimed;
  try {
    const res = await fetch(componentUrl(componentId, variant));
    if (!current()) return;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const detail = await res.json() as ComponentDetail;
    if (!current()) return;
    await applyComponent(detail, variant, generationOf(res), current);
  } catch (e) {
    if (!current()) return;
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
  const current = claimView();
  const res = await fetch(componentUrl(path, variant)).catch(() => null);
  if (!current()) return;
  if (res?.ok) {
    const detail = await res.json() as ComponentDetail;
    if (current()) await applyComponent(detail, variant, generationOf(res), current);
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
  const current = claimView();
  try {
    const res = await fetch(overviewUrl(folderPath));
    if (!current()) return;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const overview = await res.json() as FolderOverview;
    if (!current()) return;
    showFolderArea(folderPath);
    renderOverview(overview);
    await renderPanel();
  } catch (e) {
    if (!current()) return;
    console.error("[pd] Overview error:", e);
    const what = folderPath ? `“${folderPath}”` : "the style guide’s overview";
    showStageMessage(`Could not load ${what}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---- Navigate: variants gallery ----

export async function navigateVariants(componentId: string): Promise<void> {
  const current = claimView();
  try {
    if (!session.current || session.current.id !== componentId) {
      const res = await fetch(componentUrl(componentId));
      if (!current()) return;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const detail = await res.json() as ComponentDetail;
      if (!current()) return;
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
