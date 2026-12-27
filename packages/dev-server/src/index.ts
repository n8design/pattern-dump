// @pattern-dump/dev-server
// HTTP server + targeted HMR for `pd dev`.
// Routes:
//   /_pd/main.js|css             — dev-ui SPA bundle
//   /_pd/shiki.css               : the workbench code-block frame
//   /_pd/code.css                : code token colours (--pd-code-<kind>), also on site pages with code
//   /_pd/base.css                — base-origin CSS only (reset + font-face; no component rules)
//   /_pd/components/<id>.css     — per-component own-origin CSS (origin-bucketed, no base/dep rules)
//   /_pd/themes/<name>.css       — per-theme custom-property value-sets (linked in previews)
//   /_pd/scripts/<id>.js         — ESbuild-compiled requireScript behaviour scripts
//   /assets/*                    — project asset serving (mirrors project assetsDir 1:1)
//   /api/tree                    — ComponentTree (grouped sidebar)
//   /api/component/:id           — ComponentDetail (source, doc, requireScripts, requireAssets)
//   /api/overview/:path          — FolderOverview
//   /api/themes                  — ThemeSummary[]
//   /api/config                  — ShellClientConfig (shell-facing config slice)
//   /preview/:id/                — standalone preview document, a variant at /preview/:id~:variant/ (previewUrl)
//   /source/:id/rendered         — Shiki-highlighted rendered HTML fragment
//   /source/:id/data             — Shiki-highlighted JSON data fragment
//   *                            — SPA shell
import { createSymbolService, type SymbolReport } from "./symbol-service.js";
import { ConfigError, suggest, type PatternDumpConfig } from "@pattern-dump/config";
import { PATTERN_LAB_COMPAT, PD_HOSTS, type Diagnostic, type DiscoveryResult, type HmrMessage, type Render } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
// Re-exported so the export/CLI orchestration (core) can key its report on the SAME handle derivation
// as discovery/export, without core depending on discovery directly.
export { deriveHandle } from "@pattern-dump/discovery";
import {
  createRenderer, isHelperNameProblem,
  initHighlighter, } from "@pattern-dump/renderer";
import { createSassDependencyTracker, compileSassFile } from "@pattern-dump/build";
import { createHotReloader, type HotReloader } from "@pattern-dump/hotreloader";
import { isOwnOrigin, ownHosts } from "./own-hosts.js";
import type { McpHandler } from "./mcp/server.js";
import { mcpAddressLine } from "./mcp/http.js";

/** Headless servers (pd build) push nowhere: no socket is opened and nothing is retained. */
const SILENT_RELOADER: HotReloader = {
  port: 0,
  address: "127.0.0.1",
  listening: Promise.resolve(),
  push() { /* no clients */ },
  pushChange() { /* no clients */ },
  retain() { /* no clients */ },
  generation: () => "",
  close: async () => { /* nothing opened */ },
};
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { basename, join, sep, fileURLToPath } from "@pattern-dump/contracts/path";

// HTTP/HTML leaf helpers. Kept in their own module because `escapeHtml` is shared by the Markdown
// renderer, the preview-document composer and the shell builder — a shared leaf, so extracting any
// of those later cannot create a cycle back through index.ts. Not re-exported: internal to the
// package, and nothing outside it consumes these.
// Preview layout resolution — shared by the tree, detail, overview and the /preview route.
// The composition graph (uses/usedBy) + its registry type, which css-closure, flattening
// surfacing and export planning all pass around.
// Theme discovery + swatch-token extraction.
import { discoverThemeFiles, extractThemeTokens, surfaceThemeScheme, unknownThemeNames } from "./themes.js";
// Read-only queries over the discovery index — no site reconstructs a component file path.
import { baseComponentIds } from "./discovery-index.js";
// Project helper/data loaders — one bad file is isolated and logged, never fatal.
import { loadProjectHelpers, loadGlobalData, mergesLists } from "./project-loaders.js";
// Set-level findings surfaced as generated side artifacts (collisions, flattening).
import { createStanding, surfaceAssetRoots, surfaceCollisions, surfaceDefaultTheme, surfaceDocumentBase, surfaceFlattening, surfaceThemeNotes } from "./surfacing.js";
// Headless `pd audit`. Re-exported: packages/core imports it.
export { runDiagnosticsAudit } from "./audit.js";
// The project graph and its answers, for pd graph, pd describe and pd affected (packages/core).
export { readProjectGraph, type ProjectGraphRead } from "./graph/project.js";
export { graphJson, type ProjectGraph } from "./graph/build.js";
export { affectedOf, blastRadiusOf, contractOf, describeOf, ownershipOf, usageOf, UnknownIdError } from "./graph/answers.js";
export { buildStaticSite } from "./static-build.js";
export { withBasePath } from "./snapshot-writer.js";
export { loadProjectPagefind, pagefindInstall } from "./storefront/search.js";
export type { StaticBuildOptions, StaticBuildReport } from "./static-build.js";
export type { SocialCard } from "./storefront/social-images.js";
export { renderSocialImages, type SocialImagesOptions, type SocialImagesReport } from "./social-command.js";
export { frontMatterFiles, writeFrontMatterConfig, FRONT_MATTER_DIRS, type FrontMatterInput } from "./storefront/front-matter-cms.js";
// What a loadPlaywright passed in throws for "not installed": a page then takes the site image (D1), never a stop.
export { BrowserUnavailableError } from "./storefront/browser-checks.js";
// Folder overview gallery — public leaves under a group node.
// Component detail. Widest fan-out in the package — nothing may import it back.
// Shared timing gate — one flag, so the startup-build and per-save halves cannot drift apart.
// All mutable server state in one typed object — the seam that lets routes and the watcher
// stop sharing lexical scope. Its header documents the three hazards.
import { reportUnresolvableScripts } from "./requires.js";
import { applyStyleData, cachedDiscovery, compositionFor, createServerState, currentDiscovery, invalidateDiscovery, nonPosixKeys, setDiscovery } from "./server-state.js";
// Resolved paths + flags, derived once from PatternDumpConfig against the ONE resolution base.
import { resolveServerConfig } from "./server-config.js";
import { createImageService } from "./image-service.js";
// HTTP route handling — takes an explicit RouteContext instead of closing over this scope.
import { handleRequest, mcpHandlerFor, readStorefrontPages, type RouteContext, type BootStamp } from "./routes.js";
import { createSiteValues } from "./storefront/site-values.js";
import { resolveDevUiDist, servedAxeVersion } from "./assets.js";
import { assertAxeVersion } from "@pattern-dump/a11y";
import { assertPortFree, describeBindError } from "./ports.js";
export { PortInUseError } from "./ports.js";
import { loadPatternPackages } from "./packages.js";
import { patternLabBySource } from "./pattern-lab.js";
import { createDisplayPath } from "./display-path.js";
import { unreadableSchemas } from "./storefront/declared-values.js";
import { patternMdProblems } from "./md-problems.js";
import { createRenderingHandle, type BuildRenderer } from "./rendering.js";
import { watchedRoots } from "./watch-roots.js";
// The watcher + HMR broadcast path — the sole consumer of hotreloader.
import { startWatching, type WatchHandle } from "./watch.js";
import { createGitDates } from "./storefront/git-dates.js";
import { readMounts } from "./storefront/mounts.js";
import type { SocialCard } from "./storefront/social-images.js";
import { createDevCardRenderer } from "./social-dev.js";
import type { PlaywrightModule } from "./storefront/browser-checks.js";
import type { PageModel } from "./storefront/pages.js";
import { projectPagefindEntry, type SearchRecord } from "./storefront/search.js";
// The style index — class ownership attributed from compiled CSS + source maps, and the SCSS
// module graph. Substrate for the style and style-modules graphs.
import { buildAllStyleData, sayRefusedStylesheet } from "./style-index.js";
// Per-component CSS recompile, preview link closure, and the styleUses (class-borrowing) edge.
// The diagnostics graph. `runDiagnosticsAudit` (the headless bootstrap) stays below — it wires
// config -> renderer -> discovery, which is orchestration, not graph shaping.
// Component requirement aggregation over the include tree + SVG symbol-set loading.
export { buildDiagnosticsGraph } from "./diagnostics.js";
export { ensureScratchDir, pdScratchDir } from "./scratch.js";
// `pd export` I/O half (the pure shaping lives in export.ts). planExport/writeExport/
// writeThreadedIncluders are part of the package contract — packages/core imports all three.
export {
  planExport, writeExport, writeThreadedIncluders,
} from "./export-io.js";
import { brand, say, terminal, type Theme } from "@pattern-dump/config/console";
export type { DeferredFamily, ThreadedFamily, SkippedFamily, ExportPlan } from "./export-io.js";
// The Nav Rail tree, rebuilt from the DiscoveryMap so tree and graphs share one identity.
// Preview-document composition — owns the honest-UA-page contract (CONTRIBUTING.md, "The preview is an honest page").
// `pd audit` formatters. Re-exported below: `formatAudit` + `AuditFormat` are part of the
// package contract (packages/core imports both); `formatAuditReport` is used by tests.
export { formatAudit, formatAuditReport, patternLabHeadline } from "./audit-format.js";
export type { AuditFormat } from "./audit-format.js";
// Pure flattening detector — re-exported for the calibration harness and potential reuse.
export { detectFlattening, deriveSkeleton, renderFlatteningReport, defaultMetric } from "./flattening.js";
export type { Skeleton, SimilarityMetric, FlatteningInput, FlatteningOpts, FlatteningCluster } from "./flattening.js";
// Pure export-collapse shaping + shape-(a) gate + rewrite-map + include rewriter — re-exported for
// reuse/tests. planExport/writeExport (the I/O orchestration) are exported from their definitions below.
export { collapseFamily, deriveFamilyNaming, buildRewriteMap, rewriteIncludes } from "./export.js";
export type { CollapsedFamily, CollapsedVariant, FamilyMember, CollapseResult, SkipReason, SiteRewrite } from "./export.js";
// Audit view model now lives in contracts (shared with the workbench facet); re-exported here so
// existing `@pattern-dump/dev-server` consumers (CLI, tests) keep importing it from this package.
export { buildAuditRollup, AUDIT_SCOPE } from "@pattern-dump/contracts";
export type { AuditRollup, AuditRuleRollup, AuditComponentRollup } from "@pattern-dump/contracts";

export interface DevServerOptions {
  port?: number;
  /** Pattern Dump's version, as the MCP server names itself in `initialize` and the start line says. Default: "0.0.0-dev". */
  version?: string;
  /** The terminal's background, for the start line's brand colour (backgroundTheme(), asked by pd dev at start). */
  theme?: Theme;
  /** true = pd dev's start line, `<pd> pattern-dump <version> · <address>`, in place of `Listening at`. Set by pd
   *  dev only: pd mcp, pd build and pd social say where their server listens. */
  startLine?: boolean;
  /** true = no start lines at all (`Listening at`, `Ready in`): pd build's own server, whose address is gone when the
   *  build ends; its `[pd build]` lines say what it does (#331). */
  quiet?: boolean;
  wsPort?: number;
  /** false = headless: no live-reload socket and no file watcher. Used by `pd build`, which only
   *  reads the routes once. Default true. */
  live?: boolean;
  /** The clock behind the server's time stamps: the boot `startedAt` (/api/version) and the audit's
   *  `generatedAt`. Default: real time. `pd build` passes a fixed one when asked for a reproducible
   *  snapshot. */
  now?: () => Date;
  /** `pd build` only: the day a storefront page's `date` is compared with (YYYY-MM-DD, UTC), fixed once for the whole
   *  build so a build that runs past midnight holds back the same pages throughout. Without it, each request takes the
   *  clock's day. */
  today?: string;
  /** `pd dev` only: where social images get Playwright from, to be rendered on request (social-dev.ts). Default: the
   *  project's own (loadProjectPlaywright). */
  loadPlaywright?: (root: string) => Promise<PlaywrightModule>;
  /** `pd social` only: "show" serves the site's scheduled pages as if their day had come; drafts stay left out. */
  scheduled?: "show";
  /** `pd build` only: the storefront's pages folder is read once and that reading serves every request, since the
   *  folder doesn't change while a build runs. Without it, the reading is kept only until the folder changes (a
   *  file's size or time stamp, a new or deleted file), checked on every request. */
  pagesOnce?: boolean;
  /** `pd build` only: the workbench's base path, where a Pattern Lab `link.<handle>` path points
   *  (RendererOptions.linkBase). Default "/". */
  linkBase?: string;
  /** `pd build --skip-checks=html` only: false renders without checking the markup against HTML's content model
   *  (RendererOptions.validateHtml), so no component has HTML diagnostics. Default true. */
  validateHtml?: boolean;
  /** `pd build` only: where storefront pages link into the workbench — the built workbench's address
   *  (storefront.workbenchUrl), or false for a site that has none (build.workbench: false and no workbenchUrl): its
   *  pages then link to no workbench. Without it, pages link to this process's own workbench on pd.localhost. */
  storefrontWorkbenchUrl?: string | false;
  /** `pd build` only: receives each note a storefront page gives (a suffixed heading anchor), for the build
   *  report. Without it, notes are printed to the terminal. */
  onStorefrontNote?: (note: string) => void;
  /** `pd build` only: receives what each storefront page gives the search index (search.ts), as it is served. */
  onSearchRecord?: (record: SearchRecord) => void;
  /** `pd dev` only: the config file, watched, and how to load it again (core owns config loading). A change
   *  to `site.globals` alone is taken live and every storefront page reloads; any other change asks for a
   *  restart. Without them the config is read once, at start. */
  configPath?: string;
  reloadConfig?: () => Promise<PatternDumpConfig>;
}
export interface DevServer {
  port: number;
  /** The MCP server's message handler, for pd mcp's stdio: the same tools, answering from this server. */
  mcp: McpHandler;
  close(): Promise<void>;
  /** For pd build's style checks (class-check.ts, property-check.ts), not part of the HTTP contract: every compiled
   *  stylesheet of the style guide (each component's, the base layer, each theme; project and packages) and every
   *  component template's source. */
  styleGuide(): Promise<StyleGuideSources>;
  /** For pd build, not part of the HTTP contract: every component schema that isn't valid JSON, as a problem naming
   *  its file, line and column (unreadableSchemas). */
  schemaProblems(): Promise<string[]>;
  /** For pd build, not part of the HTTP contract: every pattern .md's problems (front matter never closed, a
   *  workbench-only marker without its pair), each naming its file and line (md-problems.ts). */
  mdProblems(): Promise<string[]>;
  /** For pd build, not part of the HTTP contract: what a pattern .md sets that is read as something else, without
   *  stopping the build (a `status:` none of the four), each naming its file and line (md-problems.ts). */
  mdWarnings(): Promise<string[]>;
  /** For pd build, not part of the HTTP contract: every stylesheet and theme that didn't compile when the server
   *  started, each as its file and the compiler's first line. Said in the terminal as it happens; pd build stops on
   *  them (#422), since a build without them writes pages with no CSS of their own. */
  styleProblems(): string[];
  /** For pd build, not part of the HTTP contract: every symbol image, what can't be used, and what to say about it. */
  symbols(): Promise<SymbolReport>;
  /** For pd build, not part of the HTTP contract: the site's pages as this server reads them, the model its routes
   *  serve (routes.ts readStorefrontPages); null without a site. pd build's server reads the pages folder once
   *  (`pagesOnce`), so this is the very model the build crawled. */
  pages(): Promise<PageModel | null>;
  /** For pd build and pd social, not part of the HTTP contract: each site page's social image, by route, as its head
   *  last worked it out (social-images.ts). A page gets one in here when it is served. */
  socialCards(): SocialCard[];
  /** For tests, not part of the HTTP contract: the keys of the server's in-memory state that aren't POSIX (`\` in a
   *  component id or a path), each named by where it sits; empty when the rule holds (server-state.ts nonPosixKeys). */
  nonPosixKeys(): Promise<string[]>;
}

export interface StyleGuideSources {
  stylesheets: string[];
  templates: string[];
}

const devUiDist = resolveDevUiDist(import.meta.url);



export async function startDevServer(
  config: PatternDumpConfig,
  cwd: string,
  opts: DevServerOptions = {}
): Promise<DevServer> {
  const startTime = performance.now();
  // The workbench's preview runs the axe-core served at /_pd/axe-core.js against the rule tiers: another release than
  // the one they were proven on stops pd dev and pd build here, naming both.
  assertAxeVersion(servedAxeVersion(import.meta.url));
  const cfg = resolveServerConfig(config, cwd, opts, loadPatternPackages(config.packages, cwd));
  // Destructured so the body below reads unchanged. `cfg` is what gets handed to the extracted
  // route and watcher modules; these locals are the same values under their original names.
  const {
    port, wsPort,
    patternsDir, stylesDir, patternRoots, styleRoots,
    themesDir, defaultTheme,
    swatchSlots,
  } = cfg;
  // pd dev's start line comes first, before what the start finds (packages, SCSS, collisions): with the port it asks
  // for, which it binds or stops on. A server asked for any free port (0) knows its address only once bound.
  const startLine = opts.live !== false && opts.startLine === true;
  const startLineNow = startLine && port !== 0;
  if (startLineNow) console.log(brand(opts.version ?? "0.0.0-dev", `http://127.0.0.1:${port}`, terminal(process.stdout), opts.theme));
  // Said from what the watcher will watch (watch-roots.ts), so the line cannot claim what it does not do.
  const watchedFolders = Object.values(watchedRoots(cfg)).flat().map(r => typeof r === "string" ? r : "dir" in r ? r.dir : r.scope);
  for (const p of cfg.packages) {
    const watched = watchedFolders.some(d => d === p.dir || d.startsWith(p.dir + sep));
    const note = watched || opts.live === false ? "" : p.linked ? ": linked, nothing in it to watch" : ": an installed copy, not watched";
    say("components", `pattern package ${p.name}@${p.version}${p.direct ? "" : " (peer)"}${note}`);
  }

  await initHighlighter();

  // Project Handlebars helpers: config.helpers names a dir (or file) of helper modules, resolved
  // against the root (the single resolution base). Loaded once at startup; the renderer invokes the
  // registrars per render against its env. Absent → core helpers only (test-bench unchanged).
  // Packages' helpers load first, so a project helper with the same name replaces a package's.
  const helperRegistrars = await loadProjectHelpers(cfg.helperPaths, createDisplayPath(cwd, cfg.packages));
  // Global data (config.dataDir, and each package's) merged beneath component data; packages
  // first, so the project's own data wins.
  const globalData = cfg.dataDirs.length ? await loadGlobalData(cfg.dataDirs, { mergeLists: mergesLists(config) }) : undefined;
  // One rendering for everything that renders: the renderer, the global data it was built with, and its
  // helpers, replaced together in one assignment when a helper or data file is reloaded (rendering.ts).
  // A request takes `rendering.current` once; `render` always calls the current renderer.
  const displayPath = createDisplayPath(cwd, cfg.packages);
  // The .md files the user can fix: the project's own and a linked package's; an installed package's are its author's.
  const editableMd = (source: string | undefined) => source === undefined || cfg.packages.some(p => p.name === source && p.linked);
  // The images in the assets, for {{pd-image}} (image-service.ts): indexed before every render, for the generation
  // the render runs in. pd build (not live) needs every image encoded and reads every file fresh.
  let generationNow = (): string => "";
  const images = createImageService({
    assetRoots: cfg.assetRoots, assetRootNames: cfg.assetRootNames, images: cfg.images,
    ...(cfg.storefront ? { siteImages: cfg.storefront.images, pagesDir: cfg.storefront.pagesDir } : {}),
    build: opts.live === false, warn: message => say("images", `${message}`, "warn"),
  });
  // The symbol images in the asset roots' symbols/ folders (symbol-service.ts), for storefront pages.
  const symbols = createSymbolService({ assetRoots: cfg.assetRoots, live: opts.live !== false, shown: displayPath });
  // A schema field named like a registered helper, that its template writes bare, so it never shows: a warning, said
  // in the terminal once per field for this server, the first time a render finds it (the workbench shows it on the
  // component, pd audit counts it).
  const helperNamesSaid = new Set<string>();
  const reportHelperNames = (diagnostics: readonly Diagnostic[] | undefined): void => {
    for (const d of diagnostics ?? []) {
      if (d.kind !== "SCHEMA_INVALID" || !isHelperNameProblem(d.message)) continue;
      const line = `${d.location?.file ?? "a schema"} (${d.path ?? "#"}): ${d.message}`;
      if (helperNamesSaid.has(line)) continue;
      helperNamesSaid.add(line);
      say("components", `warning: ${line}`, "warn");
    }
  };
  const buildRenderer: BuildRenderer = (registrars, data) => {
    // One renderer per discovery, given that discovery's maps, so a render never walks the pattern folders again.
    // An .hbs or .json edit anywhere in a pattern root drops the discovery (watch.ts), and the next render gets
    // a renderer made for the new one. A pd build has one discovery throughout.
    const renderers = new WeakMap<DiscoveryResult, Render>();
    const rendererFor = (discovery: DiscoveryResult): Render => {
      let renderWith = renderers.get(discovery);
      if (!renderWith) {
        renderWith = createRenderer({
          patternsDir, patternRoots, themesDir: themesDir ?? undefined, defaultTheme, displayPath, images: images.lookup,
          discoveryMap: discovery.discoveryMap, handleMap: discovery.handleMap,
          ...(opts.validateHtml === false ? { validateHtml: false } : {}),
          ...(registrars.length ? { helperRegistrars: [...registrars] } : {}),
          ...(data ? { globalData: data } : {}),
          ...(config.compat ? { patternLab: PATTERN_LAB_COMPAT[config.compat] } : {}),
          ...(opts.linkBase ? { linkBase: opts.linkBase } : {}),
          ...patternLabBySource(cfg.packages),
        });
        renderers.set(discovery, renderWith);
      }
      return renderWith;
    };
    return async input => {
      await images.ready(generationNow());
      const result = await rendererFor(await currentDiscovery(state, patternRoots))(input);
      reportHelperNames(result.meta?.diagnostics);
      return result;
    };
  };
  const rendering = createRenderingHandle(buildRenderer, helperRegistrars, globalData);
  const render: Render = input => rendering.current.render(input);
  const live = opts.live !== false;
  // A live-reload connection from a browser page is accepted only from a page pd dev served: one of its own
  // hosts, at its HTTP port (known once it listens; until then no page of it exists).
  let httpPort = -1;
  const hosts = ownHosts(cfg.storefront?.host, cfg.mcpHost);
  // Before binding anything: a port another server holds on IPv4 or IPv6 stops pd dev (ports.ts, assertPortFree).
  const wsPortChosen = opts.wsPort !== undefined || process.env["PD_WS_PORT"] !== undefined;
  if (live) await assertPortFree(wsPort, "live reload", { http: port, wsChosen: wsPortChosen });
  await assertPortFree(port, "workbench", { http: port, wsChosen: wsPortChosen });
  const hotreloader: HotReloader = live
    ? createHotReloader(wsPort, { acceptOrigin: origin => isOwnOrigin(origin, hosts, httpPort) })
    : SILENT_RELOADER;
  if (live) generationNow = () => hotreloader.generation();
  // Fail here, before compiling anything, if live reload's port is taken.
  await hotreloader.listening.catch((e: unknown) => {
    throw describeBindError(e, wsPort, "live reload", { http: port, wsChosen: wsPortChosen });
  });

  // Main tracker: component styles only (no themes — those are served as separate linked files).
  // Every watched style root: the project's, and each linked package's. A package root that compiles
  // only declared entries is tracked through those (as buildAllStyleData compiles it).
  const linkedStyleRoots = styleRoots.filter(r => r.source !== undefined && cfg.packages.some(p => p.linked && p.name === r.source));
  const tracker = await createSassDependencyTracker(
    [stylesDir, ...linkedStyleRoots.filter(r => !r.entries).map(r => r.dir)],
    linkedStyleRoots.flatMap(r => r.entries ?? []),
    { projectRoot: cwd, refused: sayRefusedStylesheet },
  );
  // A stylesheet that fails now is said in every mode, pd build's too; pd dev also keeps it on the Console (watch.ts).
  for (const { file, message } of tracker.startErrors) say("sass", `error: ${basename(file)}: ${message.split("\n")[0]}`, "error");
  say("sass", "SCSS compiled (dependency tracker ready)");

  // All mutable server state in one object, shared by reference with the route handlers and the
  // file watcher. See server-state.ts for the three hazards this makes explicit (the
  // lastComponentId back-channel, the in-place classOwnerIndex patch, the perComponentCss
  // reassignment).
  const state = createServerState();
  // What a page that connects later still gets: the components' collisions, and the stylesheets that fail now.
  const standing = createStanding(hotreloader);
  const surfaced = { push: (m: HmrMessage) => hotreloader.push(m), retain: (m: HmrMessage[]) => standing.retain("components", m) };



  // Pre-compile all known themes. One that doesn't compile is said here and kept for pd build (styleProblems).
  const themeProblems: string[] = [];
  if (cfg.themeDirs.length) {
    for (const { name, dir } of await discoverThemeFiles(cfg.themeDirs, cfg.themeOrder, cwd)) {
      try {
        const css = await compileSassFile(join(dir, `${name}.theme.scss`));
        state.themeCss.set(name, css);
        const slots = config.themes?.dir && dir === cfg.themeDirs[0] ? swatchSlots : cfg.packageSwatchSlots;
        state.themeTokens.set(name, await extractThemeTokens(name, css, slots, dir));
        surfaceThemeScheme(name, css);
      } catch (e) {
        say("sass", `Theme compile error (${name}):`, "warn", e);
        themeProblems.push(`${displayPath(join(dir, `${name}.theme.scss`))}: ${(e instanceof Error ? e.message : String(e)).split("\n")[0]}`);
        state.themeCss.set(name, "");
        state.themeTokens.set(name, Object.fromEntries(swatchSlots.map(s => [s, null])));
      }
    }
  }
  surfaceDefaultTheme(cfg.defaultTheme, [...state.themeCss.keys()]);
  surfaceThemeNotes(unknownThemeNames(cfg.themeOrder, state.themeCss.keys()), cfg.themeSwitchNotes,
    unknownThemeNames(Object.keys(config.themes?.titles ?? {}), state.themeCss.keys()));



  // Initial index build: one compile pass per SCSS file produces all style data.
  {
    const dr = await buildDiscoveryMap(patternRoots);
    // The workbench's start item names a component that exists, or pd dev (and pd build, which runs it) stops here.
    const start = config.shell?.start;
    if (start !== undefined && !dr.discoveryMap.has(start)) {
      await hotreloader.close().catch(() => {});
      const near = suggest(start, [...dr.discoveryMap.keys()]);
      throw new ConfigError(`"shell.start": there is no component "${start}"${near ? `: did you mean "${near}"?` : ""}`);
    }
    setDiscovery(state, dr);
    await surfaceCollisions(dr.collisions, cwd, surfaced, dr.orphanVariants, dr.refusedLinks);
    for (const o of dr.overrides) {
      say("components", `${o.id} overrides ${o.shadowedSource}'s component of the same handle ("${o.handle}")`);
    }
    await surfaceFlattening(dr.discoveryMap, await compositionFor(state, dr, cfg.patternDirs), cwd);
    // A folder index.md's problem: pd build stops on it, and a folder's overview has no Diagnostics tab, so pd dev says
    // it here, and again when the file changes (watch.ts) (#305).
    if (live) for (const line of await patternMdProblems(dr.discoveryMap, editableMd, displayPath, { folders: true })) say("components", line, "warn");
    const allComponentIds = baseComponentIds(dr);
    const styleData = await buildAllStyleData(styleRoots, allComponentIds, undefined, state.lastGoodStyles);
    applyStyleData(state, styleData);
    state.style.set(styleData);
    await surfaceDocumentBase(styleRoots, styleData.baseOutsideList, cwd);
    surfaceAssetRoots(cfg.assetRoots, cwd);
    await reportUnresolvableScripts(dr.discoveryMap, cfg.scriptsDirs, cfg.globalScripts, cwd);
  }

  // ---- HTTP server ----

  // Build identity, captured once at boot and served from /api/version.
  //
  // `import.meta.url` IS this bundle at runtime — every @pattern-dump/* import resolves through
  // package exports to dist/index.js (esbuild --packages=external, no watch, no runtime path
  // aliases), so the file this module lives in is exactly the artifact a rebuild replaces. Reading
  // its mtime HERE, at startup, is what makes staleness detectable: compare it against the file on
  // disk later and a newer disk copy proves this process is running code that no longer exists.
  // Node has already cached the old module, so nothing short of a restart can fix that.
  //
  // Degrades to null rather than failing startup — a missing stamp must never stop the server.
  const now = opts.now ?? (() => new Date());
  const boot: BootStamp = {
    startedAt: now().toISOString(),
    serverBundleMtime: await stat(fileURLToPath(import.meta.url))
      .then(st => st.mtimeMs)
      .catch(() => null),
  };

  // storefront.site as the server holds it: replaced live by the watcher (site-values.ts).
  const site = createSiteValues(cfg.storefront?.site);
  // The site's pages as this server reads them (routes.ts readStorefrontPages), for the current discovery: the one
  // model every reader in this server takes besides the routes, so none can disagree with what the routes serve.
  const sitePages = async (): Promise<PageModel | null> => cfg.storefront
    ? readStorefrontPages(routeCtx, cfg.storefront, (await currentDiscovery(state, patternRoots)).discoveryMap)
    : null;
  // The storefront pages' dates from git: read once, the first time a page's layout asks for them.
  const pagesDir = cfg.storefront?.pagesDir;
  const dates = pagesDir
    ? createGitDates(pagesDir, async () => [...(await sitePages())!.files.values()].map(f => f.source ? { path: f.path, file: f.file } : f.path))
    : undefined;
  // TEST ONLY: with PD_TEST_HOOKS=1, a live server serves POST /_pd/__test/settle (routes.ts), through the
  // watcher once it runs.
  let settleWatcher: (() => Promise<void>) | null = null;
  const testHooks = live && process.env["PD_TEST_HOOKS"] === "1";
  const routeCtx: RouteContext = {
    cfg, state, rendering, tracker, devUiDist, boot, now, live, site, socialCards: new Map(), version: opts.version ?? "0.0.0-dev", ...(dates ? { dates } : {}), ...(opts.today !== undefined ? { today: opts.today } : {}),
    ...(opts.pagesOnce ? { pagesOnce: true } : {}),
    ...(opts.scheduled ? { scheduled: opts.scheduled } : {}),
    images: async () => { await images.ready(generationNow()); return images.lookup; },
    symbols,
    ...(testHooks ? { settle: () => settleWatcher ? settleWatcher() : Promise.reject(new Error("settle: the watcher is not running yet")) } : {}),
    ...(live ? { generation: () => hotreloader.generation() } : {}),
    ...(opts.storefrontWorkbenchUrl || opts.storefrontWorkbenchUrl === false ? { storefrontWorkbenchUrl: opts.storefrontWorkbenchUrl } : {}),
    ...(opts.onStorefrontNote ? { onStorefrontNote: opts.onStorefrontNote } : {}),
    ...(opts.onSearchRecord ? { onSearchRecord: opts.onSearchRecord } : {}),
    // pd dev renders a site's social images on request (social-dev.ts); pd build renders them before its crawl.
    ...(live && cfg.storefront?.socialImages ? { cardRenderer: createDevCardRenderer(cfg, () => httpPort, opts.loadPlaywright) } : {}),
  };
  const httpServer = createServer((req, res) => {
    // handleRequest answers every error itself (routes.ts); should that answer fail too, the connection is closed,
    // never left as a rejection that would end the process.
    handleRequest(req, res, routeCtx).catch(() => res.destroy());
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, "127.0.0.1", () => { httpServer.off("error", reject); resolve(); });
  }).catch(async (e: unknown) => {
    await hotreloader.close().catch(() => {});
    throw describeBindError(e, port, "workbench", { http: port, wsChosen: wsPortChosen });
  });
  const actualPort = (httpServer.address() as import("node:net").AddressInfo).port;
  httpPort = actualPort;
  // pd dev's start line names PD, its version and the address, `<pd>` in the brand colour on a terminal (above, or
  // here for port 0); pd mcp, pd build and pd social run this server too, and say where it listens.
  if (startLine && !startLineNow) console.log(brand(opts.version ?? "0.0.0-dev", `http://127.0.0.1:${actualPort}`, terminal(process.stdout), opts.theme));
  else if (!startLine && !opts.quiet) say("pd", `Listening at http://127.0.0.1:${actualPort}`);
  // Where to open it, for a person reading the terminal (pd dev only; pd build runs this server too). The
  // storefront and the workbench are told apart by host name, so these are the addresses to use, not 127.0.0.1.
  if (live) {
    if (cfg.storefront) say("site", `Website:   http://${cfg.storefront.host}:${actualPort}${cfg.storefront.basePath}`);
    say("pd", `Workbench: http://${cfg.storefront ? PD_HOSTS.workbench : "localhost"}:${actualPort}/`);
    // A mount whose folder isn't there yet (site.mounts): said once. Its route is the 404 page until the other tool
    // builds it; the folder is read on every request, so the next one after that serves it.
    if (cfg.storefront?.mounts.length) {
      const read = await readMounts(cfg.storefront.mounts, cwd);
      for (const m of read.missing) {
        say("site", `site.mounts: ${m.name}, published at ${m.to}, doesn't exist: its addresses are the 404 page `
          + `until it does; build it, and the next request serves it (pd build stops without it)`, "warn");
      }
      for (const p of read.problems) say("site", `${p}`, "warn");
    }
    say("mcp", `MCP:       ${mcpAddressLine(cfg.mcpHost, actualPort)}`);
    // Search is built by pd build only: an index on every save would slow it down.
    if (cfg.storefront && cfg.storefront.search !== false && (cfg.storefront.search === true || projectPagefindEntry(cfg.cwd) !== undefined)) {
      say("site", `Search: the index is built by pd build, so the site's search finds nothing in pd dev`);
    }
  }
  const startupDiscovery = await cachedDiscovery(state);
  const componentCount = startupDiscovery ? [...startupDiscovery.discoveryMap.keys()].filter(id => !id.includes("~")).length : 0;

  // ---- File watcher ----

  // Resolves once chokidar has finished its initial scan (an edit made before that would be missed). A
  // watcher that cannot start fails startup, named, after closing what is already listening.
  let watcher: WatchHandle | null = null;
  if (live) {
    try {
      watcher = await startWatching({
        cfg, state, render, rendering, tracker, hotreloader, standing, site, config, pages: sitePages, ...(dates ? { dates } : {}),
        ...(opts.configPath && opts.reloadConfig ? { configFile: { path: opts.configPath, reload: opts.reloadConfig } } : {}),
      });
      settleWatcher = watcher.settle;
      // What was read before the watcher could see an edit is not kept: the discovery, and with it every renderer
      // and file store made for it (design-files.ts), is made again on the next request.
      invalidateDiscovery(state);
    } catch (e) {
      await hotreloader.close().catch(() => {});
      await new Promise<void>(res => httpServer.close(() => res()));
      throw e;
    }
  }
  // Ready only once the watcher has taken in the files: a save made right after this line is seen. Scripts wait
  // for it, so it stays the last start line.
  if (!opts.quiet) say("pd", `Ready in ${Math.round(performance.now() - startTime)}ms, ${componentCount} components`);

  return {
    port: actualPort,
    mcp: mcpHandlerFor(routeCtx),
    async styleGuide() {
      const discovery = await currentDiscovery(state, patternRoots);
      await state.style.get(() => buildAllStyleData(styleRoots, baseComponentIds(discovery), undefined, state.lastGoodStyles));
      const templates = await Promise.all([...discovery.discoveryMap.values()].filter(e => e.hbsPath !== "")
        .map(e => readFile(e.hbsPath, "utf8").catch(() => "")));
      return { stylesheets: [...state.perComponentCss.values(), state.baseCss, ...state.themeCss.values()], templates };
    },
    symbols: () => symbols.report(),
    pages: sitePages,
    socialCards: () => [...routeCtx.socialCards.values()],
    nonPosixKeys: () => nonPosixKeys(state),
    async schemaProblems() {
      return unreadableSchemas((await currentDiscovery(state, patternRoots)).discoveryMap, displayPath);
    },
    async mdProblems() {
      return patternMdProblems((await currentDiscovery(state, patternRoots)).discoveryMap, editableMd, displayPath);
    },
    styleProblems() {
      return [
        ...tracker.startErrors.map(({ file, message }) => `${displayPath(file)}: ${message.split("\n")[0]}`),
        ...themeProblems,
      ];
    },
    async mdWarnings() {
      return patternMdProblems((await currentDiscovery(state, patternRoots)).discoveryMap, editableMd, displayPath, { severity: "warning" });
    },
    async close() {
      await watcher?.close();
      await hotreloader.close();
      await routeCtx.cardRenderer?.close();
      await new Promise<void>((res, rej) =>
        httpServer.close((err) => (err ? rej(err) : res()))
      );
    },
  };
}
