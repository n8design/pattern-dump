// The project graph without a server: for pd audit, pd graph, pd describe and pd mcp, which read a project once (or
// keep their own watcher) instead of asking a running pd dev, with its themes compiled here. Built by the same
// gatherer and builder as pd dev's (inputs.ts, build.ts) from the same kind of inputs, read here instead of taken
// from a server's caches. A caller that has built discovery or the include graph already passes them, so it is the
// graph of the same reading.

import type { DiscoveryResult } from "@pattern-dump/contracts";
import { compileSassFile } from "@pattern-dump/build";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { buildCompositionRegistry, type CompositionRegistry } from "../composition.js";
import { baseComponentIds } from "../discovery-index.js";
import { createDisplayPath } from "../display-path.js";
import type { ResolvedConfig } from "../server-config.js";
import { todayOf } from "../storefront/pages.js";
import { sitePagesRead } from "../storefront/site-pages.js";
import { buildAllStyleData } from "../style-index.js";
import { buildGraph, type ProjectGraph } from "./build.js";
import { gatherGraphInputs, graphThemes } from "./inputs.js";
import { projectTokens, type ProjectTokens } from "../tokens.js";

export interface StandaloneGraphOptions {
  /** As pd dev reads the site (drafts and scheduled pages in), or as pd build does (left out). */
  live: boolean;
  discovery?: DiscoveryResult;
  composition?: CompositionRegistry;
  /** The day scheduled pages are measured against; default: today's. */
  today?: string;
}

export async function buildProjectGraph(cfg: ResolvedConfig, o: StandaloneGraphOptions): Promise<ProjectGraph> {
  return (await buildStandalone(cfg, o)).graph;
}

/** The project graph and the design tokens (tokens.ts) of one reading: pd audit's token section. */
export async function buildProjectGraphAndTokens(cfg: ResolvedConfig, o: StandaloneGraphOptions): Promise<{ graph: ProjectGraph; tokens: ProjectTokens }> {
  const { graph, style, themes } = await buildStandalone(cfg, o);
  const tokens = await projectTokens({
    style, styleRoots: cfg.styleRoots, themes, graph, display: createDisplayPath(cfg.cwd, cfg.packages), defaultTheme: cfg.defaultTheme, themeSwitch: cfg.themeSwitch, themeTitles: cfg.themeTitles,
  });
  return { graph, tokens };
}

async function buildStandalone(cfg: ResolvedConfig, o: StandaloneGraphOptions) {
  const discovery = o.discovery ?? await buildDiscoveryMap(cfg.patternRoots);
  const composition = o.composition ?? await buildCompositionRegistry(cfg.patternDirs, discovery.handleMap, discovery.discoveryMap);
  const style = await buildAllStyleData(cfg.styleRoots, baseComponentIds(discovery));
  const pages = cfg.storefront
    ? await (await sitePagesRead(cfg.storefront, { project: cfg.cwd, live: o.live, today: o.today ?? todayOf(new Date()), discoveryMap: discovery.discoveryMap })).read()
    : null;
  // The themes compiled here, as pd dev compiles them at boot; one that fails to compile declares nothing.
  const themes = await graphThemes(cfg, (_name, file) => compileSassFile(file).catch(() => ""));
  const graph = buildGraph(await gatherGraphInputs({
    discovery, composition, style, pages, pagesDir: cfg.storefront?.pagesDir, root: cfg.cwd,
    assetsCss: cfg.assetsCss, assetRoots: cfg.assetRoots, assetRootNames: cfg.assetRootNames,
    display: createDisplayPath(cfg.cwd, cfg.packages),
    themes,
  }));
  return { graph, style, themes };
}
