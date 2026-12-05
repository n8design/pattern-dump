// When a Stage frame's document is ready to use, said by the shell itself (#274): data-pd-ready on the frame, with the
// number of the document (data-pd-doc, frame-document.ts) it is about. Set once that document has loaded, the shell
// has attached its listeners to it (app/frame-links.ts), and its first height report has been applied
// (content-height.ts). Removed when a new document is asked for, and again when it is written. Tests wait for it
// rather than infer readiness from the document's content, which is there before the load, before the listener and
// before the frame has its height.

/** The number of the newest document asked of each frame: only that one can be ready. */
const newest = new WeakMap<object, string>();
const loaded = new WeakMap<Element, string>();
const measured = new WeakMap<Element, string>();
/** Every document a frame held when a new one was written: a late load event of one of them is not the new
 *  document's. (A write made before the previous one committed cancels that one: it never loads.) */
const replaced = new WeakSet<Document>();

/** A frame `showDocument` writes, as far as readiness goes. */
export interface ReadyFrame {
  getAttribute?(name: string): string | null;
  setAttribute?(name: string, value: string): void;
  removeAttribute?(name: string): void;
  contentDocument?: Document | null;
}

function settle(frame: Element): void {
  const doc = frame.getAttribute("data-pd-doc");
  if (doc === null || (newest.has(frame) && newest.get(frame) !== doc)) return;
  if (loaded.get(frame) === doc && measured.get(frame) === doc) frame.setAttribute("data-pd-ready", doc);
}

/** A new document was asked of `frame`: the one it holds is no longer ready, though the new one is written later. */
export function frameAsked(frame: ReadyFrame, number: string): void {
  newest.set(frame, number);
  frame.removeAttribute?.("data-pd-ready");
}

/** A new document is about to be written into `frame`: it is not ready, and the one it holds now no longer counts. */
export function frameWritten(frame: ReadyFrame): void {
  frame.removeAttribute?.("data-pd-ready");
  if (frame.contentDocument) replaced.add(frame.contentDocument);
}

/** `frame` loaded `doc` and the shell has attached its listeners to it. A load of the document a newer write replaced
 *  is not this one's. */
export function frameLoaded(frame: HTMLIFrameElement, doc: Document): void {
  if (replaced.has(doc)) return;
  const number = frame.getAttribute("data-pd-doc");
  if (number === null) return;
  loaded.set(frame, number);
  settle(frame);
}

/** A height report from document `doc` (the number it read) of `frame` was applied. */
export function frameMeasured(frame: HTMLIFrameElement, doc: unknown): void {
  if (typeof doc !== "string") return;
  measured.set(frame, doc);
  settle(frame);
}
