// The layers a document is built from, shared by every document PD assembles.
//
// Two halves:
//   - stylesheetLayers(): layers 0–3 of a document's <head> — the document base, project asset CSS, the
//     theme set, and the component CSS closure — as link markup, in the order they must appear. The
//     preview document writes them in that order; any other document that shows components uses the
//     same layers rather than a copy.
//   - resolveDocumentAssets(): what a component's document needs, worked out from the server state: its
//     linkable CSS closure (the static closure plus the owners of classes the render actually used), its
//     behaviour scripts (the project's global ones first) and their versions, and its SVG symbol sets.
//
// `escapeAttr` is applied at every attribute bake site, as in the preview document: it is the injection
// defence for anything PD writes into a document.

import { baseCssUrl, componentCssUrl, themeCssUrl, type DiscoveryMap, type ThemeSwitch } from "@pattern-dump/contracts";
import type { CompositionRegistry } from "./composition.js";
import { computeCssClosure, linkableClosure, withRenderedClassOwners } from "./css-closure.js";
import { escapeAttr } from "./http-utils.js";
import { loadSvgAssets } from "./requires.js";
import type { ResolvedConfig, StyleRoot } from "./server-config.js";
import { buildAllStyleData, type AllStyleData } from "./style-index.js";
import { layoutIndex } from "./storefront/layout-index.js";
import type { ServerState } from "./server-state.js";
import { scriptStamps } from "./scripts.js";

/** What layers 0–3 are built from. */
export interface StylesheetLayerInput {
  /** Component ids whose CSS files to link, in dependency order (already filtered to the linkable ones). */
  closureIds: string[];
  themeNames: string[];
  defaultTheme?: string;
  assetsCss?: string[];
  /** Link the document-base layer, driven by config.documentBase: the style roots whose base layer to link ("" the
   *  project's, else a package's name; DocumentAssets.baseRoots), or `true` for the project's alone. */
  linkBase: boolean | readonly string[];
  themeSwitch: ThemeSwitch;
  /** Stamped as ?v= once the base layer has changed since boot. 0 keeps the bare URL. */
  baseCssVersion: number;
}

/** Layers 0–3 as link markup, one string per layer (empty when the layer has nothing). */
export interface StylesheetLayers {
  base: string;
  assets: string;
  themes: string;
  closure: string;
}

export function stylesheetLayers(input: StylesheetLayerInput): StylesheetLayers {
  const { closureIds, themeNames, defaultTheme, assetsCss, linkBase, themeSwitch, baseCssVersion } = input;

  // Layer 0: document-base — the shared, origin-unattributed layer (resets, :root, @font-face,
  // family-level classes with no single owning component). Linked FIRST so the component closure
  // (Layer 3) overrides it. Opt-in via config.documentBase (M5-CSS-EXTERNAL §2.2: closure + base +
  // active theme). The shell injects nothing — this link is part of the server-built document.
  // One link per style root the document's CSS comes from (baseCssUrl), packages first as the cascade has them.
  const baseRoots = linkBase === true ? [""] : linkBase === false ? [] : linkBase;
  const baseLink = baseRoots.map(source => {
    const href = baseCssUrl(source === "" ? undefined : source);
    return `<link rel="stylesheet" href="${escapeAttr(baseCssVersion > 0 ? `${href}?v=${baseCssVersion}` : href)}">`;
  }).join("\n");

  // Layer 1a: project asset CSS (htwoo.min.css, htwoo-themes.css, etc.) — linked before component CSS.
  // A full URL (a web-font stylesheet, a CDN) is linked as it is, the same rule as globalScripts;
  // anything else is a path in the assets folder.
  const assetCssLinks = (assetsCss ?? [])
    .map(p => `<link rel="stylesheet" href="${escapeAttr(p.includes("://") ? p : `/assets/${p}`)}">`)
    .join("\n");

  // Layer 2: theme sets.
  //  - 'attribute' (default): link ALL themes; the CSS uses [data-theme=] selectors, toggled on body.
  //  - 'stylesheet': link ONLY the active theme, anchored by data-pd-theme; the client swaps its href
  //    on change. Correct for bare-`:root` theme sets (hTWOo) that would collide if all were linked.
  const themeLinks = themeSwitch === "stylesheet"
    ? (defaultTheme
        ? `<link rel="stylesheet" href="${escapeAttr(themeCssUrl(defaultTheme))}" data-pd-theme="${escapeAttr(defaultTheme)}">`
        : "")
    : themeNames
        .map(n => `<link rel="stylesheet" href="${escapeAttr(themeCssUrl(n))}">`)
        .join("\n");

  // Layer 3: per-component own-origin CSS, in dependency order (deps before dependents).
  // data-pd-comp attribute is the HMR anchor — css-link-swap targets by this value.
  // Component ids use "/" as separators — do not encodeURIComponent (that would encode "/" to %2F).
  const closureLinks = closureIds
    .map(id => `<link rel="stylesheet" href="${escapeAttr(componentCssUrl(id))}" data-pd-comp="${escapeAttr(id)}">`)
    .join("\n");

  return { base: baseLink, assets: assetCssLinks, themes: themeLinks, closure: closureLinks };
}

/** What a component's document needs besides its markup. */
export interface DocumentAssets {
  /** Linkable CSS closure: component ids, deps before dependents, only those with compiled CSS. */
  closureIds: string[];
  /** Behaviour scripts: the project's global scripts, then the component's own. */
  scripts: string[];
  /** Script stamps (?v=<content hash>), when there are scripts and a scripts folder. */
  scriptVersions: Map<string, string> | undefined;
  /** SVG symbol sets to inline. */
  svgContents: string[];
  /** The style roots whose base layer the document links ("" the project, else a package's name), in cascade order:
   *  each root the component and its CSS closure come from (closureBaseRoots). */
  baseRoots: string[];
}

export interface DocumentAssetsInput {
  componentId: string;
  /** The rendered markup: classes it uses pull in their owners' CSS. */
  html: string;
  requireScripts: string[] | undefined;
  requireAssets: string[] | undefined;
  compositionRegistry: CompositionRegistry;
  discoveryMap: DiscoveryMap;
  /** Which rule picks the base layers: a component's example (its preview) follows exampleBaseRoots, a regular site
   *  page pageBaseRoots; without one, closureBaseRoots (a component page, the overview). */
  bases?: "example" | "page";
  /** The components a page renders besides its layout (its pd- tags, its views): their roots' base layers too. */
  placed?: readonly string[];
}

export async function resolveDocumentAssets(
  cfg: ResolvedConfig,
  state: ServerState,
  input: DocumentAssetsInput,
): Promise<DocumentAssets> {
  const { componentId, html, requireScripts, requireAssets, compositionRegistry, discoveryMap } = input;
  const classOwners = state.classOwnerIndex ?? new Map();
  const svgContents = requireAssets && cfg.assetRoots.length
    ? await loadSvgAssets(requireAssets, cfg.assetRoots)
    : [];
  const closureIds = withRenderedClassOwners(await computeCssClosure(
    componentId, compositionRegistry, cfg.patternDirs, classOwners, discoveryMap
  ), html, classOwners);
  const scripts = cfg.withGlobalScripts(requireScripts);
  const scriptVersions = cfg.scriptsDirs.length && scripts.length
    ? await scriptStamps(state, cfg.scriptsDirs, scripts)
    : undefined;
  const ids = [componentId, ...closureIds, ...input.placed ?? []];
  const context = async (): Promise<{ tokens: TokenIndex; skin: string | undefined }> => ({
    // Built when a save has dropped it (a stylesheet's patch leaves it stale), never read as missing: the same document
    // links the same base layers whichever request came first.
    tokens: tokenIndex(await state.style.get(() => buildAllStyleData(cfg.styleRoots, new Set([...discoveryMap.keys()].filter(id => !id.includes("~"))), undefined, state.lastGoodStyles)), cfg.styleRoots),
    skin: cfg.storefront ? await skinSource(discoveryMap) : undefined,
  });
  const baseRoots = input.bases === "example" ? exampleBaseRoots(ids, discoveryMap, state.baseCssBySource, await context())
    : input.bases === "page" ? pageBaseRoots(ids, discoveryMap, state.baseCssBySource, await context())
    : closureBaseRoots(ids, discoveryMap, state.baseCssBySource);
  return { closureIds: linkableClosure(closureIds, state.perComponentCss), scripts, scriptVersions, svgContents, baseRoots };
}

/** The custom properties each style root's base layer declares, and those each component's own stylesheets read
 *  (style-index.ts, AllStyleData.stylesheets): a stylesheet of no component is base-layer CSS of its root. */
export interface TokenIndex {
  declaredIn: ReadonlyMap<string, ReadonlySet<string>>;
  readsOf: ReadonlyMap<string, ReadonlySet<string>>;
}

const tokenIndexes = new WeakMap<AllStyleData, TokenIndex>();

/** The token index of a style build, made once per build. */
export function tokenIndex(data: AllStyleData, styleRoots: readonly StyleRoot[]): TokenIndex {
  const known = tokenIndexes.get(data);
  if (known) return known;
  const sourceOf = new Map(styleRoots.map(r => [r.dir, r.source ?? ""]));
  const declaredIn = new Map<string, Set<string>>(), readsOf = new Map<string, Set<string>>();
  for (const sheet of data.stylesheets.values()) {
    if (sheet.component === null) {
      const source = sourceOf.get(sheet.root);
      if (source === undefined) continue;
      for (const name of sheet.properties.declares.keys()) {
        const set = declaredIn.get(name) ?? new Set<string>();
        set.add(source);
        declaredIn.set(name, set);
      }
    } else {
      const set = readsOf.get(sheet.component) ?? new Set<string>();
      for (const u of sheet.properties.uses) set.add(u.property);
      readsOf.set(sheet.component, set);
    }
  }
  const index = { declaredIn, readsOf };
  tokenIndexes.set(data, index);
  return index;
}

/** The root of the site's skin: the one its `page` layout comes from ("" the project's); undefined without one. */
export async function skinSource(discoveryMap: DiscoveryMap): Promise<string | undefined> {
  const id = (await layoutIndex(discoveryMap)).idOf("page");
  return id === undefined ? undefined : discoveryMap.get(id)?.source ?? "";
}

/**
 * The style roots whose base layer an example links (Stefan, 2026-11-30): the page follows the site's skin, the
 * examples show only the design system. Each root closureBaseRoots gives (the component's own, those of its CSS
 * closure, and roots with no components), plus every root whose base layer declares a custom property the closure's
 * stylesheets read; never the skin's root (the one the site's `page` layout comes from), unless the component itself
 * comes from the skin. So a project with one root that is skin and design system at once keeps its own base.
 */
export function exampleBaseRoots(
  ids: readonly string[], discoveryMap: DiscoveryMap, bySource: ReadonlyMap<string, string>,
  context: { tokens: TokenIndex; skin: string | undefined },
): string[] {
  const own = discoveryMap.get(ids[0]!)?.source ?? "";
  return renderedBaseRoots(ids, discoveryMap, bySource, context.tokens).filter(source => source !== context.skin || source === own);
}

/**
 * The style roots whose base layer a regular site page links (FEAT-KIOSK decision 19, second amendment, Stefan
 * 2026-11-30): the same rule as an example's, over what the page renders (its layout, the layout's CSS closure and
 * the owners of the classes its markup uses, and the components it places), with the skin's base always and last.
 * So a design system's base, whose element rules (p, h1, blockquote) beat what the skin sets by inheritance in any
 * order, reaches only a page that renders one of its components.
 */
export function pageBaseRoots(
  ids: readonly string[], discoveryMap: DiscoveryMap, bySource: ReadonlyMap<string, string>,
  context: { tokens: TokenIndex; skin: string | undefined },
): string[] {
  // A token the skin's base declares is the skin's on a page (its base is always linked): it brings no other root's
  // base, as a token name the skin shares never brings the skin's base to an example (review finding 1).
  const roots = renderedBaseRoots(ids, discoveryMap, bySource, context.tokens, context.skin);
  const skin = context.skin;
  // The skin's base when it has rules, the project's too (#328): an empty one is never linked.
  if (skin === undefined || (bySource.get(skin) ?? "") === "") return roots;
  return [...roots.filter(source => source !== skin), skin];
}

/**
 * The base roots of what a document renders (`ids`): each closureBaseRoots gives (the roots the components come from,
 * and roots with no components), plus every root whose base layer declares a custom property their stylesheets read,
 * unless `provider`'s base (one the document links anyway) declares it. In the cascade order of `bySource`, each only
 * when it has base rules.
 */
function renderedBaseRoots(
  ids: readonly string[], discoveryMap: DiscoveryMap, bySource: ReadonlyMap<string, string>, tokens: TokenIndex, provider?: string,
): string[] {
  const fromTokens = new Set<string>();
  for (const id of ids) {
    for (const name of tokens.readsOf.get(id.split("~")[0]!) ?? []) {
      const declaring = tokens.declaredIn.get(name) ?? new Set<string>();
      if (provider !== undefined && declaring.has(provider)) continue;
      for (const source of declaring) fromTokens.add(source);
    }
  }
  const roots = new Set(closureBaseRoots(ids, discoveryMap, bySource));
  const order = [...bySource.keys()];
  if (!order.includes("")) order.push("");
  return order.filter(source => roots.has(source) || (fromTokens.has(source) && (bySource.get(source) ?? "") !== ""));
}

/**
 * The style roots whose base layer a document links, in the cascade order of `bySource` (packages first, the project
 * last): each root that one of `ids` (a component and its CSS closure) comes from, and every root that brings no
 * components at all (a package of tokens and resets, a project that only styles), which is shared by every document as
 * the one base layer was. Each only when it has base rules, the project's too: a project whose base comes from a skin
 * package links no empty /_pd/base.css (#328). So a site page whose layout is a skin package's links the skin's base and no design system's,
 * and an example of the design system's links its own and no skin's.
 */
export function closureBaseRoots(ids: readonly string[], discoveryMap: DiscoveryMap, bySource: ReadonlyMap<string, string>): string[] {
  const from = new Set(ids.map(id => discoveryMap.get(id)?.source ?? ""));
  const withComponents = new Set([...discoveryMap.values()].map(e => e.source ?? ""));
  const order = [...bySource.keys()];
  if (!order.includes("")) order.push("");
  return order.filter(source => (from.has(source) || !withComponents.has(source)) && (bySource.get(source) ?? "") !== "");
}
