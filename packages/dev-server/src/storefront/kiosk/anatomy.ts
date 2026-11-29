// A component's anatomy (FEAT-KIOSK decision 9): its template as a tree of elements with their classes, down to where
// another component is included, which is shown by its own root class. Dynamic classes (`{{modifier}}`, an `{{#if}}`
// in an attribute) are shown as written, never resolved. From the template (renderer's templateOutline), so it can't
// disagree with what the component writes.

import { parse, type HTMLElement, type Node as HtmlNode } from "node-html-parser";
import type { DiscoveryMap, HandleMap } from "@pattern-dump/contracts";
import { templateOutline } from "@pattern-dump/renderer";
import { designFiles } from "../design-files.js";

/** A class as the template writes it; `dynamic` when Handlebars writes part of it. */
export interface AnatomyClass { name: string; dynamic: boolean }

export type AnatomyNode =
  | { kind: "element"; tag: string; classes: AnatomyClass[]; children: AnatomyNode[] }
  | { kind: "block"; head: string; children: AnatomyNode[] }
  | { kind: "include"; handle: string; id: string | null; rootClass: AnatomyClass | null };

export interface Anatomy {
  /** The first class the template writes on an element: the component's root class. */
  rootClass: AnatomyClass | null;
  nodes: AnatomyNode[];
}

/** Split a class attribute into classes, keeping a marker (⟦…⟧) and what touches it together. */
function classesOf(value: string): AnatomyClass[] {
  const out: string[] = [];
  let cur = "", depth = 0;
  for (const ch of value) {
    if (ch === "⟦") depth++;
    if (ch === "⟧") depth--;
    if (/\s/.test(ch) && depth === 0) { if (cur) out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out.map(name => ({ name: name.replace(/⟦([^⟧]*)⟧/g, "{{$1}}"), dynamic: name.includes("⟦") }));
}

function nodesOf(el: HTMLElement, handleMap: HandleMap): AnatomyNode[] {
  const out: AnatomyNode[] = [];
  for (const child of el.childNodes as HtmlNode[]) {
    if (child.nodeType !== 1) continue;
    const e = child as HTMLElement;
    const tag = e.rawTagName?.toLowerCase() ?? "";
    if (tag === "pd-value") continue;
    if (tag === "pd-include") {
      const handle = e.getAttribute("data-handle") ?? "";
      out.push({ kind: "include", handle, id: handleMap.get(handle) ?? null, rootClass: null });
    } else if (tag === "pd-block") {
      out.push({ kind: "block", head: e.getAttribute("data-head") ?? "", children: nodesOf(e, handleMap) });
    } else {
      out.push({ kind: "element", tag, classes: classesOf(e.getAttribute("class") ?? ""), children: nodesOf(e, handleMap) });
    }
  }
  return out;
}

const firstClass = (nodes: readonly AnatomyNode[]): AnatomyClass | null => {
  for (const n of nodes) {
    if (n.kind === "element" && n.classes[0]) return n.classes[0];
    if (n.kind !== "include") { const c = firstClass(n.children); if (c) return c; }
  }
  return null;
};

async function outlineOf(id: string, discoveryMap: DiscoveryMap, handleMap: HandleMap): Promise<AnatomyNode[] | null> {
  const hbs = discoveryMap.get(id)?.hbsPath;
  if (!hbs) return null;
  const text = await designFiles(discoveryMap).text(hbs).catch(() => null);
  const outline = text === null ? null : templateOutline(text);
  return outline === null ? null : nodesOf(parse(outline, { comment: false }), handleMap);
}

/** The anatomy of component `id` (a variant with markup of its own reads its own template), or null without one. */
export async function anatomyOf(id: string, discoveryMap: DiscoveryMap, handleMap: HandleMap): Promise<Anatomy | null> {
  const nodes = await outlineOf(id, discoveryMap, handleMap);
  if (!nodes) return null;
  const roots = new Map<string, AnatomyClass | null>();
  const fill = async (list: AnatomyNode[]): Promise<void> => {
    for (const n of list) {
      if (n.kind === "include" && n.id) {
        if (!roots.has(n.id)) roots.set(n.id, firstClass(await outlineOf(n.id, discoveryMap, handleMap) ?? []));
        n.rootClass = roots.get(n.id) ?? null;
      } else if (n.kind !== "include") await fill(n.children);
    }
  };
  await fill(nodes);
  return { rootClass: firstClass(nodes), nodes };
}
