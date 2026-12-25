// X-ray markers (`site.xray: true`): a site page's parts carry `data-pd-xray="<component id>"` on their root
// element, so the X-ray overlay can frame and name each one. Marked by depth: the components a page places, and the
// layout's direct includes; nothing nested deeper, unless a component's .md says `xray: true`. `xray: false` keeps
// one out at every depth, and a private component is never marked. A part whose HTML has several root elements, or
// only text, has no one element to mark: it is skipped (pd audit lists them, xrayRootProblem). A marker written by
// hand on the root element stays as written. Without the setting nothing is marked, and every page is as before.

import { readFile } from "node:fs/promises";
import { parse, NodeType, type HTMLElement } from "node-html-parser";
import { privateComponentIds, type DiscoveryMap, type TreeNode, type XrayMarking } from "@pattern-dump/contracts";
import { readFrontmatter } from "../frontmatter.js";

export const XRAY_ATTRIBUTE = "data-pd-xray";

/** Why a part's HTML has no one root element to mark, or undefined when it has one. */
export function xrayRootProblem(html: string): "several-roots" | "text-only" | undefined {
  return rootOf(html).problem;
}

function rootOf(html: string): { root?: HTMLElement; problem?: "several-roots" | "text-only" } {
  const top = parse(html, { comment: true }).childNodes
    .filter(n => n.nodeType !== NodeType.COMMENT_NODE && !(n.nodeType === NodeType.TEXT_NODE && n.rawText.trim() === ""));
  const elements = top.filter(n => n.nodeType === NodeType.ELEMENT_NODE) as HTMLElement[];
  if (elements.length === 0) return top.length ? { problem: "text-only" } : {};
  if (top.length > 1) return { problem: "several-roots" };
  return { root: elements[0]! };
}

/** `html` with `data-pd-xray="<component>"` on its root element; unchanged without one root, or with a marker already
 *  on it (a hand-written one wins). The attribute goes right after the tag name, so the rest of the markup is as it was. */
export function markXrayRoot(html: string, component: string): string {
  const { root } = rootOf(html);
  if (!root || root.hasAttribute(XRAY_ATTRIBUTE)) return html;
  const start = root.range[0];
  if (html[start] !== "<") return html;
  const nameEnd = start + 1 + root.rawTagName.length;
  return `${html.slice(0, nameEnd)} ${XRAY_ATTRIBUTE}="${escapeAttr(component)}"${html.slice(nameEnd)}`;
}

const escapeAttr = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** What each component's .md says (`xray: true` or `xray: false`), and the private ones: never marked. */
export interface XrayChoices {
  /** `xray: true`: marked at any depth. */
  optIn: ReadonlySet<string>;
  /** `xray: false`, and every private component: never marked. */
  never: ReadonlySet<string>;
}

/** The base component of a variant id (`atoms/button~primary` → `atoms/button`): a variant follows its component. */
const baseOf = (id: string): string => id.split("~")[0]!;

/** The marking for a render: `self` marks the render's own component (a placed one), `includes` the template's direct
 *  includes (a layout's). Deeper includes only with `xray: true`. */
export function xrayMarking(choices: XrayChoices, at: { self: boolean; includes: boolean }): XrayMarking {
  return {
    wants(component, depth) {
      const id = baseOf(component);
      if (choices.never.has(id)) return false;
      if (choices.optIn.has(id)) return depth > 0 || at.self;
      return depth === 0 ? at.self : depth === 1 && at.includes;
    },
    mark: markXrayRoot,
  };
}

/** The choices of a discovery's components: each `xray:` from its .md, and the private ones (`roots`, the component
 *  tree's), which are never marked. Variants follow their component. */
export async function readXrayChoices(discoveryMap: DiscoveryMap, roots: readonly TreeNode[]): Promise<XrayChoices> {
  const never = new Set<string>(privateComponentIds(roots));
  const optIn = new Set<string>();
  await Promise.all([...discoveryMap].map(async ([id, entry]) => {
    if (id.includes("~") || !entry.mdPath) return;
    const choice = xrayChoiceOf(await readFile(entry.mdPath, "utf8").catch(() => ""));
    if (choice === true) optIn.add(id);
    else if (choice === false) never.add(id);
  }));
  return { optIn, never };
}

/** `xray:` from a component's .md: true, false, or undefined when unset or another value. */
export function xrayChoiceOf(md: string): boolean | undefined {
  const v = readFrontmatter(md)["xray"];
  return v === "true" ? true : v === "false" ? false : undefined;
}
