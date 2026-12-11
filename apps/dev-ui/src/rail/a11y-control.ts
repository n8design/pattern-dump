// The CVD (colour-vision-deficiency) simulation control — the rail's a11y picker.
//
// Rail chrome: the type radiogroup, the severity slider, and the collapsed-rail signal badge. The
// simulation MATH lives in core/cvd-math.ts and the filter it drives paints on every preview frame, so
// the feature spans two regions by nature. This module owns the CONTROL half only; nothing here
// reaches into the stage beyond the filter's values and the root's data-cvd, and the matrix itself
// is imported from core rather than recomputed.
//
// CVD state is URL-only, never localStorage — an accessibility simulation is a thing you share in a
// link, not a preference that silently persists into someone else's next session.

import { computeCvdMatrix, cvdMatrixToValues } from "../core/cvd-math.js";
import { dom } from "../core/dom.js";
import { setupRadiogroupKeyboard } from "../core/radiogroup.js";
import { store } from "../core/store.js";

// ─── CVD overlay ─────────────────────────────────────────────────────────

// Safari draws an SVG reference filter (`filter: url(#…)`) only over what is painted with the element itself: a part
// of the preview drawn as its own layer keeps its colours. A frame whose document scrolls is one (even by part of a
// pixel), and so are `position: fixed`, 3D transforms and `will-change`; then the whole frame stays unfiltered. CSS
// filter functions are drawn with the layers and work there. No feature test can see this (the filter is applied as
// far as any API reports), so it is told by the engine: WebKit, which is every browser on iOS too. Playwright's WebKit
// draws the filter everywhere; only Safari itself shows the gap.
const DROPS_LAYERED_SVG_FILTERS = /AppleWebKit\//.test(navigator.userAgent)
  && !/(Chrome|Chromium|Edg)\//.test(navigator.userAgent);

// The filter reaches every preview through one rule keyed on the root's data-cvd (_stage.scss): the stage's frame,
// the tiles of a gallery (made later than this runs) and the full-page frame. The rule's value is --pd-cvd-filter.
export function applyCvd(): void {
  const { type, severity } = store.url.cvd;
  const root = document.documentElement;
  // Severity 0 changes no colour: no filter at all, rather than an identity matrix on every preview (#210).
  if (type === "none" || severity <= 0 || !dom.cvdFeMatrix) {
    delete root.dataset.cvd;
    root.style.removeProperty("--pd-cvd-filter");
    return;
  }
  dom.cvdFeMatrix.setAttribute("values", cvdMatrixToValues(computeCvdMatrix(type, severity)));
  // Achromatopsia's ramp is grayscale()'s own (identity to Rec. 709 luminance), so in Safari it takes the CSS
  // function, which every layer gets. The three Machado matrices have no CSS function: the note says so.
  if (DROPS_LAYERED_SVG_FILTERS && type === "achromatopsia") root.style.setProperty("--pd-cvd-filter", `grayscale(${severity})`);
  else root.style.removeProperty("--pd-cvd-filter");
  root.dataset.cvd = type;
}

// Mirror of applyViewport()'s roving-tabindex block — keeps CVD type radiogroup conformant.
export function applyType(): void {
  const type = store.url.cvd.type;
  dom.cvdTypeGroup.querySelectorAll<HTMLButtonElement>("[role='radio']").forEach(btn => {
    const active = btn.dataset.cvdType === type;
    btn.setAttribute("aria-checked", String(active));
    btn.tabIndex = active ? 0 : -1;
  });
  dom.cvdSeveritySlider.disabled = type === "none";
  updateSeverityFill();
  updateSignal();
}

// Drive the slider's fill stop (--fill, a %) from its value, and show the severity as a percentage beside it and to
// screen readers ("47%"; the URL keeps 0 to 1). The CSS gradient paints the ink up to --fill; the
// :disabled state ignores it (no fill when type=None).
export function updateSeverityFill(): void {
  const min = parseFloat(dom.cvdSeveritySlider.min || "0");
  const max = parseFloat(dom.cvdSeveritySlider.max || "1");
  const v = parseFloat(dom.cvdSeveritySlider.value);
  const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
  dom.cvdSeveritySlider.style.setProperty("--fill", `${pct}%`);
  const shown = severityPercent(v);
  dom.cvdSeveritySlider.setAttribute("aria-valuetext", shown);
  const out = dom.cvdSeveritySlider.parentElement?.querySelector(".cvd-severity-value");
  if (out) out.textContent = shown;
}

/** A severity of 0 to 1 as a whole percentage, "47%". */
export function severityPercent(severity: number): string {
  return `${Math.round(severity * 100)}%`;
}

// Inject or remove the active-CVD signal badge in the collapsed summary.
// Active = type !== "none" AND severity > 0 — same definition as applyCvd().
// Signal is ABSENT from the DOM when inactive; never merely styled-off.
export function updateSignal(): void {
  const { type, severity } = store.url.cvd;
  const active = type !== "none" && severity > 0;
  const summary = dom.a11yDetails.querySelector<HTMLElement>(".a11y-picker-summary")!;
  const existing = summary.querySelector<HTMLElement>(".a11y-signal");
  if (!active) { existing?.remove(); return; }
  const el = existing ?? (() => {
    const s = document.createElement("span");
    s.className = "a11y-signal";
    s.setAttribute("aria-hidden", "true");
    summary.appendChild(s);
    return s;
  })();
  const LABELS: Record<string, string> = {
    protanopia: "Protanopia", deuteranopia: "Deuteranopia",
    tritanopia: "Tritanopia",  achromatopsia: "Achrom.",
  };
  el.textContent = `${LABELS[type] ?? type} · ${severityPercent(severity)}`;
}

export function initA11yControl(): void {
  dom.cvdSafariNote.hidden = !DROPS_LAYERED_SVG_FILTERS;
  // Sync slider to URL-hydrated severity (only when a non-none type is active).
  if (store.url.cvd.type !== "none") {
    dom.cvdSeveritySlider.value = String(store.url.cvd.severity);
  }
  applyType();

  setupRadiogroupKeyboard(dom.cvdTypeGroup);

  dom.cvdTypeGroup.querySelectorAll<HTMLButtonElement>("[role='radio']").forEach(btn => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.cvdType as import("../core/store.js").CvdType;
      // When switching to a non-none type, read severity from the slider (not from store,
      // which holds 0 at first activation) so the user gets the slider's current position.
      const severity = type === "none" ? 0 : parseFloat(dom.cvdSeveritySlider.value);
      store.setUrl({ cvd: { type, severity } });
      const u = new URL(window.location.href);
      if (type === "none") u.searchParams.delete("cvd");
      else u.searchParams.set("cvd", `${type}:${severity}`);
      history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
      applyType();
      applyCvd();
    });
  });

  dom.cvdSeveritySlider.addEventListener("input", () => {
    const type = store.url.cvd.type;
    if (type === "none") return;
    const severityStr = dom.cvdSeveritySlider.value;
    const severity = parseFloat(severityStr);
    store.setUrl({ cvd: { type, severity } });
    const u = new URL(window.location.href);
    u.searchParams.set("cvd", `${type}:${severityStr}`);
    history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
    updateSeverityFill();
    applyCvd();
    updateSignal();
  });
}
