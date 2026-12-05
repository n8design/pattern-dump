// Putting a document in a preview frame. A swap with a View Transition crossfade writes later than it is asked
// for: the browser first captures the old frame's pixels, then runs the transition's update. Meanwhile a newer
// document can be put in the same frame directly, as a refetch does when the first one was behind a change the
// shell had heard of (core/generation.ts). The update then ran last and put the older document back, and nothing
// fetched it again (#171). So the newest document asked of a frame wins: a write of an older one, run late, is
// dropped.
//
// Each document put in a frame here has a number, the frame's data-pd-doc while it is shown. Its measurement script
// reads it when it starts and sends it with each report (pd-height, pd-width). The frame's window stays the same object
// across srcdoc writes, so a report sent by the document before can arrive once the next is asked for or shown, and
// only this number tells the two apart: a report counts only from the newest document asked of the frame (#265).

import { frameAsked, frameWritten, type ReadyFrame } from "./frame-ready.js";

/** Runs `update` as a View Transition's update: later, once the old pixels are captured. */
export type Transition = (update: () => void) => void;

const asked = new WeakMap<object, number>();
/** The document each frame was last asked to show: still to be written while a crossfade waits. */
const askedDoc = new WeakMap<object, string>();
let asks = 0;

/** How long a crossfade may hold a document back. The browser runs the transition's update once it has captured the
 *  old pixels, normally within a frame or two; one that hasn't by then is not waited for (#146). */
export const CROSSFADE_WAIT_MS = 300;

/** The View Transition crossfade, when the browser has it and motion is ok; null otherwise. It fades from the old
 *  component's pixels to the new one's, with no white flash between.
 *  In a hidden tab there is nothing to fade, and the browser aborts the transition ("Document hidden"), so the update
 *  runs at once. A transition aborted anyway (the tab hidden meanwhile, or a newer transition) still runs its update;
 *  only its promises reject, and nothing waits on them, so they are caught here rather than reach the console.
 *  The content never waits on the fade: an update the transition hasn't run within CROSSFADE_WAIT_MS runs then,
 *  without it, and the transition's own call later does nothing. */
export function crossfade(): Transition | null {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  return update => {
    if (document.hidden) { update(); return; }
    let done = false;
    const once = (): void => {
      if (done) return;
      done = true;
      clearTimeout(fallback);
      update();
    };
    const fallback = setTimeout(once, CROSSFADE_WAIT_MS);
    const transition = document.startViewTransition(once);
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
  };
}

/** A frame `showDocument` writes: its srcdoc, data-pd-doc set before each write, and its readiness (frame-ready.ts)
 *  withdrawn. */
export interface DocumentFrame extends ReadyFrame { srcdoc: string }

/**
 * Whether a report naming document `doc` (the data-pd-doc it read) is from the newest document asked of `frame`.
 * A frame `showDocument` has never written takes any report: nothing tells its documents apart.
 */
export function fromShownDocument(frame: object, doc: unknown): boolean {
  const ask = asked.get(frame);
  return ask === undefined || doc === String(ask);
}

/**
 * Put `doc` in `frame`: at once, or through `transition` (crossfade()) when given. Unless a newer document has
 * been asked of the same frame by the time the write runs: then the newer one stays.
 */
export function showDocument(frame: DocumentFrame, doc: string, transition: Transition | null = null): void {
  const ask = ++asks;
  asked.set(frame, ask);
  askedDoc.set(frame, doc);
  // The document the frame holds is no longer the one it is to show: not ready from now, though a crossfade writes
  // the new one later (#276 review).
  frameAsked(frame, String(ask));
  const write = (): void => {
    if (asked.get(frame) !== ask) return;
    frameWritten(frame);
    frame.setAttribute?.("data-pd-doc", String(ask));
    frame.srcdoc = doc;
  };
  if (transition) transition(write); else write();
}

/**
 * Load `frame`'s document again, as a new one: the one last asked of it, which a crossfade may not have written yet,
 * not its srcdoc as it stands (#275 review). A frame `showDocument` has never written reloads what it holds.
 */
export function showAgain(frame: DocumentFrame): void {
  showDocument(frame, askedDoc.get(frame) ?? frame.srcdoc);
}
