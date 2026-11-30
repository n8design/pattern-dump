// Putting a document in a preview frame. A swap with a View Transition crossfade writes later than it is asked
// for: the browser first captures the old frame's pixels, then runs the transition's update. Meanwhile a newer
// document can be put in the same frame directly, as a refetch does when the first one was behind a change the
// shell had heard of (core/generation.ts). The update then ran last and put the older document back, and nothing
// fetched it again (#171). So the newest document asked of a frame wins: a write of an older one, run late, is
// dropped.

/** Runs `update` as a View Transition's update: later, once the old pixels are captured. */
export type Transition = (update: () => void) => void;

const asked = new WeakMap<object, number>();
let asks = 0;

/** The View Transition crossfade, when the browser has it and motion is ok; null otherwise. It fades from the old
 *  component's pixels to the new one's, with no white flash between. */
export function crossfade(): Transition | null {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  return update => { document.startViewTransition(update); };
}

/**
 * Put `doc` in `frame`: at once, or through `transition` (crossfade()) when given. Unless a newer document has
 * been asked of the same frame by the time the write runs: then the newer one stays.
 */
export function showDocument(frame: { srcdoc: string }, doc: string, transition: Transition | null = null): void {
  const ask = ++asks;
  asked.set(frame, ask);
  const write = (): void => { if (asked.get(frame) === ask) frame.srcdoc = doc; };
  if (transition) transition(write); else write();
}
