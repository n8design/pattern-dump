// The SPA router — the sole entry from a URL to a rendered view.
//
// Every navigation path funnels through routeFromCurrentLocation: a link click (after pushState),
// Back/Forward (popstate), a hash change, and the initial load. A click only pushes the URL; THIS is
// the one place that decides what the URL means and dispatches to app/navigation to render it.
// Keeping it single is what makes deep links, Back/Forward and open-in-new-tab behave identically.
//
// Depends on ./navigation.js and not the reverse — navigation renders what it is told and never
// consults the URL itself.

import { routeFromPathname, routeHref } from "../core/runtime.js";
import type { TreeNode } from "@pattern-dump/contracts";
import { session } from "../core/session.js";
import { store, parseUrlState } from "../core/store.js";
import { applyCvd } from "../rail/a11y-control.js";
import { applyViewport } from "../stage/viewport.js";
import { documentTitle } from "../core/title.js";
import { navigate, navigateOverview, navigateTokens, navigateUnknown, navigateVariants, swapVariant } from "./navigation.js";
import { WORKBENCH_ROUTES } from "@pattern-dump/contracts";
import { dom } from "../core/dom.js";
import { patternLabRoute } from "./pattern-lab.js";


function findTreeNode(path: string): TreeNode | null {
  function findNode(nodes: TreeNode[]): TreeNode | null {
    for (const n of nodes) {
      if (n.path === path) return n;
      if (n.children) {
        const found = findNode(n.children);
        if (found) return found;
      }
    }
    return null;
  }
  return findNode(session.tree.roots);
}

export function resolvePathKind(path: string): "component" | "group" | null {
  return findTreeNode(path)?.kind ?? null;
}

// Read the current URL and route to the matching view. All navigation paths —
// link clicks (after pushState), popstate (Back/Forward), and initial load —
// call this function. A click only pushes the URL; this is the sole place that
// fetches data and renders regions.
export async function routeFromCurrentLocation(): Promise<void> {
  // Sync store.url.viewport + cvd from the actual URL (handles popstate after back/forward).
  const parsedUrl = parseUrlState(window.location);
  if (parsedUrl.viewport !== store.url.viewport) {
    store.setUrl({ viewport: parsedUrl.viewport });
    applyViewport();
  }
  // ?layout= is applied when the pattern is shown (navigation → applyLayout), against its stored mode.
  if (parsedUrl.layout !== store.url.layout) store.setUrl({ layout: parsedUrl.layout });
  const parsedCvd = parsedUrl.cvd;
  if (parsedCvd.type !== store.url.cvd.type || parsedCvd.severity !== store.url.cvd.severity) {
    store.setUrl({ cvd: parsedCvd });
    applyCvd();
  }

  const path = routeFromPathname(window.location.pathname).slice(1);
  // A Pattern Lab link to the start page (?p=atoms-button, ?p=viewall-atoms): the route it names, in place.
  if (!path && !window.location.hash) {
    const forward = await patternLabRoute(window.location.search);
    if (forward) {
      const [route, hash] = forward.route.split("#");
      history.replaceState(history.state, "", routeHref(route!) + forward.search + (hash ? `#${hash}` : ""));
      return routeFromCurrentLocation();
    }
  }
  // The root opens the configured start item (shell.start), in place: the URL names it, and Back leaves the workbench
  // rather than returning to an empty root.
  if (!path && !window.location.hash && session.startItem) {
    history.replaceState(history.state, "", routeHref(`/${session.startItem}`) + window.location.search);
    return routeFromCurrentLocation();
  }
  // A PatternLab-style link names the route in the hash (/#/pages/home). Move it into the path, which
  // is where routes live here; a variant hash (#ghost) never starts with a slash.
  if (!path && window.location.hash.startsWith("#/")) {
    history.replaceState(history.state, "", routeHref(window.location.hash.slice(1)) + window.location.search);
    return routeFromCurrentLocation();
  }
  // The Tokens view: the workbench's own route, never a component's (WORKBENCH_ROUTES).
  const onTokens = `/${path}` === WORKBENCH_ROUTES.tokens;
  if (onTokens) dom.tokensLink.setAttribute("aria-current", "page");
  else dom.tokensLink.removeAttribute("aria-current");
  if (onTokens) {
    document.title = documentTitle(session.brandTitle, "Tokens");
    await navigateTokens();
    return;
  }

  // Variant is now in the URL hash (#ghost), not ?v= query param.
  const variant = window.location.hash.slice(1) || undefined;
  // The tab names the component or folder the route shows (a component's gallery too), and only the workbench on
  // home and on a route the tree doesn't know.
  const shown = path.endsWith("/variants") && resolvePathKind(path.slice(0, -"/variants".length)) === "component"
    ? path.slice(0, -"/variants".length) : path;
  document.title = documentTitle(session.brandTitle, path ? findTreeNode(shown)?.title : undefined);
  // The root without a start item: the whole style guide's overview (patterns/index.md, then the top folders). With
  // one, a root that still has a hash (#intro) shows nothing, as before: pd build writes no style guide overview then.
  if (!path) {
    if (!session.startItem) await navigateOverview("");
    return;
  }

  if (path.endsWith("/variants")) {
    const componentId = path.slice(0, -"/variants".length);
    if (resolvePathKind(componentId) === "component") {
      await navigateVariants(componentId);
      return;
    }
  }

  const kind = resolvePathKind(path);
  if (kind === "component") {
    // Same component, different variant → use the cheap swap path (no full detail re-fetch).
    // Force full navigate when in gallery mode so it exits the gallery (stageMode reset).
    if (session.current && session.current.id === path && session.stageMode !== "variants") {
      await swapVariant(path, variant ?? null);
    } else {
      await navigate(path, variant);
    }
  } else if (kind === "group") {
    await navigateOverview(path);
  } else {
    await navigateUnknown(path, variant);
  }
}
