// An example that shows nothing because its markup is closed dialogs (FIX-KIOSK-REAL 6, Stefan 2026-11-30): a
// `<dialog>` without `open` is not rendered, so its preview is an empty frame. Pattern Dump never opens it (the preview
// is an honest page, and the open state is the component's data's to give); it says so instead: under the frame on a
// component page (kiosk/markup.ts), and as CLOSED_DIALOG on the component's Diagnostics tab.

import { parse, type HTMLElement, type Node } from "node-html-parser";

/** Elements that are never shown, wherever they are. */
const UNSHOWN = new Set(["script", "style", "template", "link", "meta", "noscript"]);
/** Elements that show something with no text inside: replaced and form elements (a button whose icon is CSS), rules. */
const SHOWN_EMPTY = new Set(["img", "svg", "video", "audio", "canvas", "iframe", "object", "embed", "input", "select", "textarea", "button", "progress", "meter", "hr", "picture"]);

/** Whether `html` shows nothing but closed dialogs: at least one `<dialog>` without `open`, and outside them only
 *  wrappers with nothing of their own to show (no text, no image or control). */
export function closedDialogOnly(html: string): boolean {
  let dialogs = 0;
  const visit = (node: Node): boolean => {
    if (node.nodeType === 3) return !/\S/.test(node.rawText);
    if (node.nodeType !== 1) return true;
    const el = node as HTMLElement;
    const tag = el.rawTagName?.toLowerCase() ?? "";
    if (UNSHOWN.has(tag)) return true;
    if (tag === "dialog") {
      if (el.hasAttribute("open")) return false;
      dialogs++;
      return true;
    }
    if (SHOWN_EMPTY.has(tag)) return false;
    return el.childNodes.every(visit);
  };
  const root = parse(html, { comment: false });
  return root.childNodes.every(visit) && dialogs > 0;
}
