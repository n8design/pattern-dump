// The Nav Rail's colour choice (Stefan, 1.0): Auto, the default, follows the system; Light and Dark are an explicit
// opt-in for the frame (Nav Rail, Inspector, dock, Console). The previews keep their own scheme (--pd-preview-scheme).
//
// The choice is an attribute on the root, `data-pd-scheme="light" | "dark"`, absent for Auto; _root.scss turns it into
// `color-scheme`, which every light-dark() token follows. Two things read the system's setting themselves and are
// told here: the brand logo's dark <source> (a media query) and, in _root.scss, the code blocks' own color-scheme.

import { dom } from "../core/dom.js";
import { pointDarkSources, repointDarkSources } from "../core/scheme-media.js";
import { fromJSON, STORAGE_KEY, store, type ColorSchemeChoice } from "../core/store.js";


const systemDark = (): MediaQueryList => window.matchMedia("(prefers-color-scheme: dark)");

/** Auto names the scheme it follows now, "Auto (dark)" or "Auto (light)" (Stefan, 1.0), and keeps up with the system
 *  while the page is open. */
function labelAuto(): void {
  const label = document.querySelector<HTMLElement>('.rail-scheme-option[for="pd-scheme-auto"]');
  if (!label) return;
  const text = `Auto (${systemDark().matches ? "dark" : "light"})`;
  label.textContent = text;
}

/** Put the frame in the chosen scheme, and the radios and the brand logo with it. */
export function applyColorScheme(choice: ColorSchemeChoice): void {
  const root = document.documentElement;
  if (choice === "auto") delete root.dataset["pdScheme"];
  else root.dataset["pdScheme"] = choice;
  for (const radio of dom.schemeRadios) radio.checked = radio.value === choice;
  // A <picture>'s dark source is chosen by its media query, which reads the system: the logo's and the Docs' images
  // are pointed at the choice (core/scheme-media.ts, #225).
  pointDarkSources(dom.railBrandEl);
  repointDarkSources(choice);
}

/** Before the first fetch: the stored choice, read straight from localStorage, so the frame never paints in the
 *  system's scheme first and then switches. The store's hydrate reads the same value later (initColorScheme). */
export function applyStoredColorSchemeEarly(): void {
  labelAuto();
  let stored: string | null = null;
  try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* storage blocked: Auto */ }
  applyColorScheme(stored !== null ? (fromJSON(stored)?.colorScheme ?? "auto") : "auto");
}

/** Apply the stored choice and store every new one. */
export function initColorScheme(): void {
  applyColorScheme(store.local.colorScheme);
  labelAuto();
  systemDark().addEventListener("change", labelAuto);
  for (const radio of dom.schemeRadios) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      const choice = radio.value as ColorSchemeChoice;
      store.setLocal({ colorScheme: choice });
      applyColorScheme(choice);
    });
  }
}
