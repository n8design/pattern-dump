// What a copy button says after a press, for every copy button in the workbench (the Dock's and a Docs code block's).
// The button shows the word for a moment and keeps its name ("Copy Handlebars", "Copy source"); a visually hidden
// status region in the shell (.copy-status) says it too, since a name that doesn't change announces nothing (WCAG
// 4.1.3). Both are cleared after the moment, so the next copy is announced anew. A site page's own copy buttons do the
// same in their page script (dev-server storefront/page.ts copyScript).

import { dom } from "./dom.js";

const SHOWN_MS = 1500;
const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
let statusTimer: ReturnType<typeof setTimeout> | undefined;

/** Copies `text`, then says "Copied" (or "Not copied") on `button` and in the status region for a moment; the button
 *  then says "Copy" again, whatever it showed before (a second press within the moment restarts it). */
export async function copyWithFeedback(button: HTMLElement, text: string): Promise<void> {
  let word: string;
  try {
    await navigator.clipboard.writeText(text);
    word = "Copied";
  } catch {
    word = "Not copied";
  }
  clearTimeout(timers.get(button));
  button.textContent = word;
  timers.set(button, setTimeout(() => { button.textContent = "Copy"; }, SHOWN_MS));
  // Emptied first and spoken a frame later: a second "Copied" within the moment is a change a screen reader announces,
  // where the same text set again often is not.
  clearTimeout(statusTimer);
  dom.copyStatus.textContent = "";
  requestAnimationFrame(() => { dom.copyStatus.textContent = word; });
  statusTimer = setTimeout(() => { dom.copyStatus.textContent = ""; }, SHOWN_MS);
}
