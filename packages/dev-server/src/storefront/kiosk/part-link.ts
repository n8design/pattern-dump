// A part a component page names (what it is built from, what uses it, its replacement, a schema field's component):
// linked to its own component page, else to the style guide when the site publishes one, else named without a link
// (FEAT-KIOSK decision 4).

import type { Curation } from "./curate.js";

/** A part of the component, linked to its page, else to the style guide, else named. */
export interface PartLink { id: string; title: string; href: string | null; where: "page" | "workbench" | "none" }

export interface PartLinkDeps {
  curation: Curation;
  /** Where the style guide is published, ending with "/"; absent when the site publishes none. */
  workbenchUrl?: string;
  /** A component's title, by id. */
  titleOf(id: string): string;
}

/** A link to part `id`: its component page, else the style guide, else its name alone. */
export function partLink(id: string, deps: PartLinkDeps): PartLink {
  const base = id.split("~")[0]!;
  const page = deps.curation.byId.get(base);
  // A part with a page of its own is named as that page is (its label without a title: label.ts); else as the tree names it.
  const title = page ? page.title : deps.titleOf(base);
  if (page) return { id, title, href: page.route, where: "page" };
  // The style guide's route is the component's: a variant is shown there under its base. As a folder, as the build
  // writes the workbench's routes: no redirect on a host that adds the slash (#345).
  if (deps.workbenchUrl !== undefined) return { id, title, href: `${deps.workbenchUrl}${base}/`, where: "workbench" };
  return { id, title, href: null, where: "none" };
}

