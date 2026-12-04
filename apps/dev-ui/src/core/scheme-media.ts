// The media of a <picture>'s dark <source> under the Colours choice (rail/scheme.ts): a media query reads the system's
// setting, never the choice, so a dark source is pointed at the choice instead. The brand logo's and the Docs' images
// (markdown.ts writes a `<name>-dark` image as a `(prefers-color-scheme: dark)` source) are pointed here (#225).
// In core/ because the rail sets the choice and the Inspector renders the Docs, and neither imports the other.

import type { ColorSchemeChoice } from "./store.js";

/** Marks a <source> pointed at the choice, so a later change of the choice finds it again. */
const MARK = "data-pd-dark-source";
const SYSTEM_DARK = "(prefers-color-scheme: dark)";

const DARK_MEDIA: Record<ColorSchemeChoice, string> = {
  auto:  SYSTEM_DARK,
  light: "not all",
  dark:  "all",
};

/** The dark source's media under the choice in effect now: data-pd-scheme on the root, absent for Auto. */
export function darkMediaNow(): string {
  const set = document.documentElement.dataset["pdScheme"];
  return DARK_MEDIA[set === "light" || set === "dark" ? set : "auto"];
}

/** Point the dark sources under `root` (those still reading the system's setting) at the choice, and mark them. */
export function pointDarkSources(root: ParentNode): void {
  for (const source of root.querySelectorAll<HTMLSourceElement>(`source[media="${SYSTEM_DARK}"]:not([${MARK}])`)) {
    source.setAttribute(MARK, "");
    source.media = darkMediaNow();
  }
}

/** Every marked dark source in the shell, after the choice changed. */
export function repointDarkSources(choice: ColorSchemeChoice): void {
  for (const source of document.querySelectorAll<HTMLSourceElement>(`source[${MARK}]`)) source.media = DARK_MEDIA[choice];
}
