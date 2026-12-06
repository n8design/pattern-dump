// A component's lifecycle and visibility from its `.md` frontmatter: the one reading of each, for the tree, the
// component's detail and everything built on them. Pattern Lab's own keys are read where PD's are absent, so a
// Pattern Lab project opens as it was marked.

import { COMPONENT_STATUSES, type ComponentStatus } from "@pattern-dump/contracts";
import { frontmatterString, type FrontmatterValue } from "./frontmatter.js";

/** Pattern Lab's `state:` values, as PD's statuses. */
const PATTERN_LAB_STATES: Readonly<Record<string, ComponentStatus>> = {
  inprogress: "draft",
  inreview: "draft",
  complete: "stable",
};

/** `status:` when it is one of PD's values; when it is absent, Pattern Lab's `state:` read into it; else "draft".
 *  A `status:` that is set but not a value PD knows stays "draft": `state:` never overrides it. */
export function statusOf(fm: Record<string, FrontmatterValue>): ComponentStatus {
  const status = frontmatterString(fm, "status");
  if (status !== undefined) return (COMPONENT_STATUSES as readonly string[]).includes(status) ? status as ComponentStatus : "draft";
  const state = frontmatterString(fm, "state");
  return (state !== undefined ? PATTERN_LAB_STATES[state] : undefined) ?? "draft";
}

/** The status the .md sets, through `status:` (one of the four) or Pattern Lab's `state:`; null when it sets none.
 *  What a site shows and filters by (#289): a component without one is not a draft there, and shows no status. */
export function explicitStatusOf(fm: Record<string, FrontmatterValue>): ComponentStatus | null {
  const status = frontmatterString(fm, "status");
  if (status !== undefined) return (COMPONENT_STATUSES as readonly string[]).includes(status) ? status as ComponentStatus : null;
  const state = frontmatterString(fm, "state");
  return (state !== undefined ? PATTERN_LAB_STATES[state] : undefined) ?? null;
}

/** `visibility:` from a file's frontmatter, when it is one of the two values. */
export function visibilityOf(fm: Record<string, FrontmatterValue>): "public" | "private" | undefined {
  const v = frontmatterString(fm, "visibility");
  return v === "public" || v === "private" ? v : undefined;
}

/** A component's visibility: `visibility:`, else Pattern Lab's `hidden: true` read as "private". `fromHidden` says
 *  the answer came from `hidden:`, so the caller can say once that `visibility: private` is PD's name for it. */
export function componentVisibilityOf(fm: Record<string, FrontmatterValue>):
  { visibility?: "public" | "private"; fromHidden: boolean } {
  const visibility = visibilityOf(fm);
  if (visibility) return { visibility, fromHidden: false };
  return frontmatterString(fm, "hidden") === "true" ? { visibility: "private", fromHidden: true } : { fromHidden: false };
}
