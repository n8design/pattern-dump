// The dev server's mutable state, in one place.
//
// These fourteen cells were `let` bindings inside `startDevServer`'s closure. Sharing them by
// lexical scope worked while everything lived in one function, but it made the route handlers and
// the file watcher inseparable — neither could move without the other. Passing one object by
// reference gives the same sharing with an explicit, typed seam.
//
// WHY THIS IS A STATE BAG AND NOT A CLASS: every field is genuinely shared mutable state written
// from two directions — HTTP requests and filesystem events. Wrapping it in methods would imply an
// invariant the code does not have. The honest shape is a record whose hazards are documented.
//
// FIVE HAZARDS, each of which has a real failure mode:
//
//  1. `lastComponentId` is a request→watcher BACK-CHANNEL. A GET handler writes it; the watcher
//     reads it to decide which component a theme or script edit should refresh. It is why the
//     server is not safe to drive from two concurrent clients — the second client's navigation
//     silently redirects the first client's HMR. (This is also why the Playwright suite runs
//     workers:1; see apps/dev-ui/e2e/playwright.config.ts.)
//
//  2. `classOwnerIndex` is MUTATED IN PLACE by `patchClassOwnerIndex` on the per-save HMR path.
//     Copying it instead of sharing the reference would silently break class-borrowing freshness:
//     the patch would land on a copy and the served index would keep the stale attribution.
//
//  3. `perComponentCss` is REASSIGNED (not merely mutated) by the initial index build — it takes
//     the map that `buildAllStyleData` returns. Anything that captured the pre-build reference
//     would hold the wrong map forever. Every full re-index (boot, the lazy rebuild in the
//     component route, the watcher's full restyle) goes through `applyStyleData`, so nothing
//     else may hold on to the map.
//
//  4. `discovery` is INVALIDATED by the watcher while requests are using it. A request takes it once,
//     `const discovery = await currentDiscovery(state, roots)`, and from then on uses only its local
//     `discovery`, never the state again: across any later await the watcher may have cleared it. It is
//     a lazy cache (lazy.ts): a build that an invalidation overtook is never stored, and its callers wait
//     for the current one. Always go through currentDiscovery / cachedDiscovery / setDiscovery /
//     invalidateDiscovery / rebuildDiscovery below.
//
//  5. `style` is the full style build, installed into the state when it is stored. The watcher's
//     per-save patch writes `perComponentCss` and `classOwnerIndex` directly, and invalidates `style`
//     when its handler starts (so a build already in flight is never installed over the patch, nor
//     replaces the map the patch is writing) and again once the patch is written (so the next request's
//     full build starts after it and has the saved file in its module graph and provenance).
//
// `themeCss`, `themeTokens` and `scripts` are `readonly` because they are only ever mutated,
// never replaced — the type records that difference rather than leaving it to convention.

import type { DiscoveryResult } from "@pattern-dump/contracts";
import { buildDiscoveryMap, type PatternRoot } from "@pattern-dump/discovery";
import { createLazy, testHook, type Lazy } from "./lazy.js";
import { createGraphCache, type GraphCache } from "./graph/current.js";
import { buildCompositionRegistry, type CompositionRegistry } from "./composition.js";
import type { AuditedSlice } from "./diagnostics.js";
import type {
  AllStyleData, ScssModuleGraph, ClassOwnerIndex, BaseProvenanceIndex, LastGoodCompiles,
} from "./style-index.js";

export interface ServerState {
  /** Last component fetched over HTTP. Request→watcher back-channel — see hazard 1. */
  lastComponentId: string;

  scssModuleGraph: ScssModuleGraph | null;
  /** Mutated in place by patchClassOwnerIndex on the HMR path — see hazard 2. */
  classOwnerIndex: ClassOwnerIndex | null;
  /** Base-class provenance: className → shared module that authored it. Same lifecycle as the
   *  module graph — rebuilt on the next full pass (navigation-lag MVP). */
  baseProvenance: BaseProvenanceIndex | null;
  /** The full style build the fields above and `perComponentCss`/`baseCss` were installed from, as a lazy
   *  cache: a build is installed (applyStyleData) only when it is stored, so one that a save overtook is
   *  never installed over the save's patch. Nothing stored means the next request builds. See hazard 5. */
  readonly style: Lazy<AllStyleData>;

  /** Per-component own-origin CSS: ComponentId → CSS text (origin-bucketed).
   *  Reassigned by the initial index build — see hazard 3. */
  perComponentCss: Map<string, string>;
  /** Base-origin CSS: reset + font-face rules, no component rules. */
  baseCss: string;
  /** The base layer by style root (AllStyleData.baseCssBySource): "" the project's, else a package's. */
  baseCssBySource: Map<string, string>;
  /** Each entry file's own base-layer rules, from the last full build and the saves since (watch.ts): a save
   *  whose recompile changes them changes the base layer, so it restyles everything. */
  entryBaseRules: Map<string, string>;
  /** Bumped each time `baseCss` changes after the first index build. Stamped on the preview's base
   *  `<link>` as `?v=`, so a reloaded preview never reuses a stale base sheet. 0 = never changed. */
  baseCssVersion: number;

  /** The current discovery, built on demand. See hazard 4. */
  readonly discovery: Lazy<DiscoveryResult>;

  /** In-memory per-component audit slices, each with the hash it was audited at, as a lazy cache.
   *  Seeded on the first /api/audit (hash-delta vs disk), then patched surgically by the watcher:
   *  a .hbs/.json edit re-audits exactly that component; a .scss edit re-audits NOTHING (the
   *  covered engines are CSS-invariant — there is a tripwire test on that asymmetry); an
   *  add/unlink invalidates it to re-seed. `_data` edits aren't watched, so a cold re-seed
   *  re-audits all. */
  readonly audit: Lazy<Map<string, AuditedSlice>>;
  /** While a seed runs: the components edited during it, re-audited before the seed is stored. */
  auditSeeding: Set<string> | null;
  /** Total components re-audited via the surgical HMR path. The incremental proof reads this:
   *  surgical means +1 per .hbs edit, +0 per .scss edit. */
  liveReauditCount: number;

  /** Moved at the start and at the end of every event the watcher handles (watch.ts): part of the key a value
   *  derived from the project's files is kept under (the graph), so one built before or during a save is not
   *  served after it. Only ever increased. */
  watchGeneration: number;
  /** The project graph, kept under the inputs it was built from (graph/current.ts; routes.ts `currentGraph`). */
  readonly graph: GraphCache;

  /** Each entry stylesheet's last compile that succeeded (style-index.ts): a full build keeps a broken entry's last
   *  good CSS. Mutated, never replaced. */
  readonly lastGoodStyles: LastGoodCompiles;
  /** The stylesheets that fail to compile now, by absolute path, with the first line of the error: retained as build
   *  errors (watch.ts), so a page opened or reloaded while one is broken still shows it. */
  readonly styleErrors: Map<string, string>;

  /** themeName → compiled CSS. Mutated, never replaced. */
  readonly themeCss: Map<string, string>;
  /** themeName → { "--slot": value | null }. Populated at startup and on HMR recompile. */
  readonly themeTokens: Map<string, Record<string, string | null>>;
  /** scriptId → its compiled JS, a lazy cache per script (lazy.ts): compiled on first request,
   *  invalidated by the watcher on a change. Through `scriptFor` only. */
  readonly scripts: Map<string, Lazy<string>>;
}

/** A ServerState with empty caches and nothing indexed yet. The initial index build fills it. */
export function createServerState(): ServerState {
  const state: ServerState = {
    lastComponentId: "",
    scssModuleGraph: null,
    classOwnerIndex: null,
    baseProvenance: null,

    perComponentCss: new Map<string, string>(),
    baseCss: "",
    baseCssBySource: new Map(),
    entryBaseRules: new Map(),
    baseCssVersion: 0,
    discovery: createLazy<DiscoveryResult>("discovery", { slow: { afterMs: DISCOVERY_SLOW_MS, what: "the component index" } }),
    audit: createLazy<Map<string, AuditedSlice>>("audit"),
    auditSeeding: null,
    liveReauditCount: 0,
    watchGeneration: 0,
    graph: createGraphCache(),
    lastGoodStyles: new Map(),
    styleErrors: new Map(),
    themeCss: new Map<string, string>(),
    themeTokens: new Map<string, Record<string, string | null>>(),
    scripts: new Map<string, Lazy<string>>(),
    style: createLazy<AllStyleData>("style", { onStore: data => { applyStyleData(state, data); } }),
  };
  return state;
}

/** What a full re-index changed, for the HMR path to broadcast. */
export interface StyleDataChanges {
  /** Components whose own-origin CSS differs from before (added, changed or emptied). */
  changedComponents: string[];
  /** True when the base layer's CSS differs from before. */
  baseChanged: boolean;
}

/** Install a full style build into the state and report what changed. The single place that
 *  reassigns `perComponentCss` (hazard 3). The first build is not a change: nothing is on screen yet. */
export function applyStyleData(state: ServerState, data: AllStyleData): StyleDataChanges {
  const firstBuild = state.classOwnerIndex === null;
  const before = state.perComponentCss;
  const changedComponents: string[] = [];
  if (!firstBuild) {
    for (const id of new Set([...before.keys(), ...data.componentCssMap.keys()])) {
      if ((before.get(id) ?? "") !== (data.componentCssMap.get(id) ?? "")) changedComponents.push(id);
    }
  }
  const bySource = (m: Map<string, string>): string => JSON.stringify([...m]);
  const baseChanged = !firstBuild && (state.baseCss !== data.baseCss || bySource(state.baseCssBySource) !== bySource(data.baseCssBySource));
  if (baseChanged) state.baseCssVersion += 1;

  state.scssModuleGraph = data.scssModuleGraph;
  state.classOwnerIndex = data.classOwnerIndex;
  state.baseProvenance = data.baseProvenance;
  state.perComponentCss = data.componentCssMap;
  state.baseCss = data.baseCss;
  state.baseCssBySource = data.baseCssBySource;
  state.entryBaseRules = new Map(data.baseRulesByEntry);
  return { changedComponents: changedComponents.sort(), baseChanged };
}

/** The compiled script `scriptId`, as a lazy cache: a compile that a save overtook is never stored. */
export function scriptFor(state: ServerState, scriptId: string): Lazy<string> {
  let script = state.scripts.get(scriptId);
  if (!script) {
    script = createLazy<string>(`script:${scriptId}`);
    state.scripts.set(scriptId, script);
  }
  return script;
}

/**
 * The keys of the state that aren't POSIX, each named by where it sits, sorted: empty when the rule holds. Every key
 * (component ids, stylesheet and script paths, style roots) and every value that is an id or a path (the discovery's
 * entries, the class owners, the module graph) uses `/` on every platform, because a path is converted where it is
 * read from disk (paths.ts in the contracts). A watcher event or a page that looks something up in the form the
 * platform gave it misses, so a `\` here is the first sign of a lookup that will miss. Text values (CSS, compiled
 * scripts, diagnostics) aren't looked at: a `\` is legitimate there.
 */
export async function nonPosixKeys(state: ServerState): Promise<string[]> {
  const bad: string[] = [];
  const check = (where: string, s: string): void => { if (s.includes("\\")) bad.push(`${where}: ${s}`); };
  const keys = (where: string, m: ReadonlyMap<string, unknown> | ReadonlySet<string> | null | undefined): void => {
    for (const k of m?.keys() ?? []) check(where, k);
  };
  const entries = (where: string, m: ReadonlyMap<string, string> | null | undefined): void => {
    for (const [k, v] of m ?? []) { check(where, k); check(where, v); }
  };

  check("lastComponentId", state.lastComponentId);
  keys("perComponentCss", state.perComponentCss);
  keys("baseCssBySource", state.baseCssBySource);
  keys("entryBaseRules", state.entryBaseRules);
  keys("lastGoodStyles", state.lastGoodStyles);
  keys("styleErrors", state.styleErrors);
  keys("themeCss", state.themeCss);
  keys("themeTokens", state.themeTokens);
  keys("scripts", state.scripts);
  keys("auditSeeding", state.auditSeeding);
  keys("audit", await state.audit.peek());
  entries("classOwnerIndex", state.classOwnerIndex);
  entries("baseProvenance", state.baseProvenance);
  for (const [k, uses] of state.scssModuleGraph?.styleUsesModules ?? []) {
    check("scssModuleGraph", k);
    for (const u of uses) check("scssModuleGraph", u);
  }

  const dr = await state.discovery.peek();
  if (dr) {
    for (const [id, e] of dr.discoveryMap) {
      check("discovery.discoveryMap", id);
      for (const p of [e.hbsPath, e.jsonPath, e.mdPath, e.schemaPath, e.scssPath]) if (p) check(`discovery.discoveryMap[${id}]`, p);
    }
    entries("discovery.handleMap", dr.handleMap);
    entries("discovery.hbsPathToId", dr.hbsPathToId);
    keys("discovery.quarantineMap", dr.quarantineMap);
    for (const c of dr.collisions) for (const s of [c.incumbentId, c.incumbentPath, c.quarantinedId, c.quarantinedPath]) check("discovery.collisions", s);
    for (const o of dr.overrides) for (const s of [o.id, o.path, o.shadowedPath]) check("discovery.overrides", s);
    for (const o of dr.orphanVariants) for (const s of [o.variantPath, o.basePath]) check("discovery.orphanVariants", s);
  }
  return bad.sort();
}

/** How long a request waits for discovery before the terminal says why. */
export const DISCOVERY_SLOW_MS = 5_000;

/** Drop the discovery (and with it the composition registry derived from it): the next caller builds anew. */
export function invalidateDiscovery(state: ServerState): void {
  state.discovery.invalidate();
}

// Each discovery's composition registry, built once for it. The registry is derived from a discovery's
// templates, so it is keyed by the discovery object: a request's registry always matches the discovery it
// took, and an .hbs or .json edit, which invalidates the discovery, gets a new one with the next discovery.
// Nothing stores a registry in the state, so none can outlive its discovery.
const registries = new WeakMap<DiscoveryResult, Promise<CompositionRegistry>>();

/** The composition registry of `discovery`, built on first use. A build that fails is dropped. */
export function compositionFor(
  state: ServerState, discovery: DiscoveryResult, patternDirs: string | readonly string[],
): Promise<CompositionRegistry> {
  let registry = registries.get(discovery);
  if (!registry) {
    const built = buildCompositionRegistry(patternDirs, discovery.handleMap, discovery.discoveryMap).then(async r => {
      await testHook()?.("composition", "built", () => invalidateDiscovery(state));
      return r;
    });
    registry = built;
    registries.set(discovery, built);
    built.catch(() => { if (registries.get(discovery) === built) registries.delete(discovery); });
  }
  return registry;
}

/** Make `dr` the current discovery (startup, a full rebuild that has its result already). */
export function setDiscovery(state: ServerState, dr: DiscoveryResult): void {
  state.discovery.set(dr);
}

/** Drop the discovery and take a new one, built after this call: a structural change (a file added or
 *  removed) needs one that has seen it. */
export function rebuildDiscovery(state: ServerState, roots: string | PatternRoot[]): Promise<DiscoveryResult> {
  invalidateDiscovery(state);
  return currentDiscovery(state, roots);
}

/** The current discovery, building it when there is none. Take it once and use the result. */
export function currentDiscovery(state: ServerState, roots: string | PatternRoot[]): Promise<DiscoveryResult> {
  return state.discovery.get(() => buildDiscoveryMap(roots));
}

/** The current discovery if there is one (built or building), never starting a build; null otherwise,
 *  or when that build failed. */
export function cachedDiscovery(state: ServerState): Promise<DiscoveryResult | null> {
  return state.discovery.peek();
}
