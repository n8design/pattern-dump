// The script of a component page and the overview, written by Pattern Dump after the layout (never the skin's):
//
//   - The examples' theme: the control (a radio group) is shown, set to the theme kept in sessionStorage (so the next
//     component opens in the same theme, and a new visit starts with the default), and every example follows it
//     (theme-sync.ts, with the control as the theme's source). An example whose theme isn't the control's yet stays
//     hidden until it is. Without script the control stays hidden and the examples show the default theme.
//   - A checkbox with `data-remember="<key>"` (the navigation's filters, which the layout writes) keeps its state in
//     localStorage, like the workbench's "Show private": it survives a browser
//     restart. Its effect is the skin's CSS (`:has()`), so it works without script.
//   - A wide example (a `full` layout, decision B) is drawn at 80em and scaled to its column; its stage takes the
//     scaled height. Without script it is drawn at the column's width.
//
// Every storage access is guarded: a blocked or full storage leaves the defaults. Each key ends in the project's name
// (`pd-component-theme:<project>`), so two projects served from one address keep their own; a value under the key
// without it, from before 1.0.2, is read once, when the project has none of its own, and dropped.

import type { ThemeSwitch } from "@pattern-dump/contracts";
import { syncPreviewThemes } from "../theme-sync.js";

/** The examples on a component page. */
export const COMPONENT_FRAMES = "figure.component-example iframe";

/** Runs in the page, from its own source: it must not reference anything outside itself. */
function componentPage(doc: Document, sync: ((names: string[]) => void) | null, project: string | null): void {
  const storeIn = (which: "sessionStorage" | "localStorage") => ({
    get(k: string): string | null {
      try {
        const s = window[which];
        if (project === null) return s.getItem(k);
        const own = s.getItem(`${k}:${project}`);
        const old = s.getItem(k);
        if (old !== null) {
          s.removeItem(k);
          if (own === null) { s.setItem(`${k}:${project}`, old); return old; }
        }
        return own;
      } catch { return null; }
    },
    set(k: string, v: string): void {
      try { window[which].setItem(project === null ? k : `${k}:${project}`, v); } catch { /* storage blocked */ }
    },
  });
  const store = storeIn("sessionStorage");
  const remembered = storeIn("localStorage");
  const control = doc.querySelector<HTMLElement>("#component-theme");
  if (control && sync) {
    const radios = [...control.querySelectorAll<HTMLInputElement>("input[type=radio]")];
    const names = radios.map(r => r.value);
    const kept = store.get("pd-component-theme");
    if (kept !== null && names.includes(kept)) radios.forEach(r => { r.checked = r.value === kept; });
    control.addEventListener("change", () => {
      const chosen = radios.find(r => r.checked);
      if (chosen) store.set("pd-component-theme", chosen.value);
    });
    const wrap = control.closest("[hidden]");
    if (wrap) wrap.removeAttribute("hidden");
    sync(names);
  }
  doc.querySelectorAll<HTMLInputElement>("input[type=checkbox][data-remember]").forEach(box => {
    const key = `pd-filter-${box.getAttribute("data-remember")}`;
    const value = remembered.get(key);
    if (value !== null) box.checked = value === "1";
    box.addEventListener("change", () => remembered.set(key, box.checked ? "1" : "0"));
  });
  doc.querySelectorAll<HTMLElement>(".component-example-wide .component-example-stage").forEach(stage => {
    const frame = stage.querySelector("iframe");
    if (!frame) return;
    frame.style.width = "80em";
    frame.style.maxWidth = "none";
    frame.style.transformOrigin = "0 0";
    const fit = (): void => {
      const scale = Math.min(1, stage.clientWidth / frame.offsetWidth);
      frame.style.transform = `scale(${scale})`;
      stage.style.height = `${frame.offsetHeight * scale}px`;
    };
    new ResizeObserver(fit).observe(stage);
    new ResizeObserver(fit).observe(frame);
    fit();
  });
}

/** The script for a page whose markup is `html`, with the design system's themes. */
export function componentPageScript(html: string, themes: { names: readonly string[]; switch: ThemeSwitch } | undefined,
  project?: string): string {
  if (!html.includes(`class="component-`)) return "";
  const json = (v: unknown): string => JSON.stringify(v).replace(/</g, "\\u003c");
  const sync = themes && themes.names.length > 1
    ? `function(names){(${syncPreviewThemes.toString()})(document,names,${json(themes.switch)},${json(COMPONENT_FRAMES)},"#component-theme");}`
    : "null";
  return `<script>(${componentPage.toString()})(document,${sync},${json(project ?? null)});</script>`;
}
