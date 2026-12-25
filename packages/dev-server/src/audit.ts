// Headless `pd audit` — the CLI entry point into the diagnostics sweep.
//
// It deliberately re-does the same config -> renderer -> discovery bootstrap that startDevServer
// performs, because the whole point is that the CLI and the workbench panel run the IDENTICAL
// sweep over the IDENTICAL renderer setup (project helpers, global data, discovery). If this
// bootstrapped differently, `pd audit` and the Audit facet could disagree about the same corpus,
// and neither number would be trustworthy.
//
// `export-io.ts` does the same thing for `pd export`; that duplication is the price of having two
// entry points, and is preferable to routing the CLI through a running HTTP server.
//
// Public contract: packages/core imports `runDiagnosticsAudit`, so index.ts re-exports it.

import { readXrayChoices, xrayRootProblem } from "./storefront/xray.js";
import { buildComponentTree } from "./component-tree.js";
import { createImageService } from "./image-service.js";
import type { PatternDumpConfig } from "@pattern-dump/config";
import { PATTERN_LAB_COMPAT, type AuditStyle, type AuditTokens, type AuditUnreadKey, type AuditXraySkip, type DiagnosticsGraph, type PatternLabAudit } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "@pattern-dump/renderer";
import { assertInstalledAxe } from "@pattern-dump/a11y";
import { auditedComponentIds } from "./discovery-index.js";
import { loadProjectHelpers, loadGlobalData, mergesLists } from "./project-loaders.js";
import { buildCompositionRegistry } from "./composition.js";
import { surfaceFlattening } from "./surfacing.js";
import { auditInputs, refreshDiagnosticsGraph, graphArtifactPath, type CheckRenderer } from "./diagnostics.js";
import { resolveServerConfig } from "./server-config.js";
import { loadPatternPackages } from "./packages.js";
import { createDisplayPath } from "./display-path.js";
import { buildProjectGraphAndTokens } from "./graph/standalone.js";
import { auditStyleOf } from "./graph/queries.js";
import { patternLabBySource, patternLabReliance } from "./pattern-lab.js";
import { unreadKeyNotes } from "./md-problems.js";

/**
 * Headless `pd audit` — build (or hash-refresh) the diagnostics graph WITHOUT starting the HTTP server.
 * Reuses the exact renderer init the live server uses (discovery, project helpers, global data) so the
 * findings cannot diverge from the panel, then runs the same sweep. Returns the graph and where the
 * serialized JSON artifact landed (a PD-owned path outside the project root).
 */
export async function runDiagnosticsAudit(
  config: PatternDumpConfig, cwd: string,
): Promise<{
  graph: DiagnosticsGraph; style: AuditStyle; tokens: AuditTokens; reaudited: string[]; reused: number; artifactPath: string;
  imageWarning?: string; patternLab?: PatternLabAudit; unreadKeys: AuditUnreadKey[]; xraySkipped?: AuditXraySkip[];
}> {
  // Once for the whole audit, before any component: the producer would otherwise report the same mismatch as a
  // defect of every component.
  assertInstalledAxe();
  const cfg = resolveServerConfig(config, cwd, {}, loadPatternPackages(config.packages, cwd));
  const { patternsDir, patternRoots, patternDirs, themesDir, defaultTheme } = cfg;
  const helperRegistrars = await loadProjectHelpers(cfg.helperPaths, createDisplayPath(cwd, cfg.packages));
  const globalData = cfg.dataDirs.length ? await loadGlobalData(cfg.dataDirs, { mergeLists: mergesLists(config) }) : undefined;
  // Images as pd dev shows them (image-service.ts): when sharp can't be loaded, originals at their size, and the
  // warning said once, in the audit's summary, not per component.
  let imageWarning: string | undefined;
  const images = createImageService({
    assetRoots: cfg.assetRoots, assetRootNames: cfg.assetRootNames, images: cfg.images, build: false,
    warn: message => { imageWarning ??= message; },
  });
  await images.ready("audit");
  const renderer = createRenderer({
    patternsDir, patternRoots, themesDir: themesDir ?? undefined, defaultTheme,
    displayPath: createDisplayPath(cwd, cfg.packages), images: images.lookup,
    ...(helperRegistrars.length ? { helperRegistrars } : {}),
    ...(globalData ? { globalData } : {}),
    ...(config.compat ? { patternLab: PATTERN_LAB_COMPAT[config.compat] } : {}),
    ...patternLabBySource(cfg.packages),
  });
  const render = renderer as CheckRenderer;

  const discovery = await buildDiscoveryMap(patternRoots);
  // The composition registry: what each component includes, for the audit's cache keys, and the flattening pass.
  const registry = await buildCompositionRegistry(patternDirs, discovery.handleMap, discovery.discoveryMap);
  const inputs = await auditInputs({
    discoveryMap: discovery.discoveryMap, handleMap: discovery.handleMap, composition: registry, globalData, helperPaths: cfg.helperPaths,
    quarantine: discovery.quarantineMap,
  });
  const { graph, reaudited, reused } = await refreshDiagnosticsGraph(cwd, auditedComponentIds(discovery), render, discovery.quarantineMap, inputs);
  // Headless one-shot also emits the flattening side artifact.
  await surfaceFlattening(discovery.discoveryMap, registry, cwd);
  // The style couplings beside the findings, from the project graph of the same discovery (graph/standalone.ts), as
  // the workbench's /api/audit has them: never findings, never counted. The design tokens likewise (tokens.ts).
  const project = await buildProjectGraphAndTokens(cfg, { live: true, discovery, composition: registry });
  const style = auditStyleOf(project.graph, auditedComponentIds(discovery), cfg.allowProperties);
  // With Pattern Lab compatibility: what relies on it (pattern-lab.ts), every time, since a cached finding can't say.
  // Only what the project's `compat` covers: a package that declares its own keeps it, and the project can't change it.
  const ownCompat = new Set(cfg.packages.filter(p => p.manifest.compat).map(p => p.name));
  const coveredByProject = (id: string): boolean => {
    const source = discovery.discoveryMap.get(id.split("~")[0]!)?.source;
    return source === undefined || !ownCompat.has(source);
  };
  const patternLab = config.compat
    ? await patternLabReliance(renderer, config.compat,
      [...auditedComponentIds(discovery)].filter(id => !discovery.quarantineMap.has(id) && coveredByProject(id)).sort(),
      discovery.discoveryMap, createDisplayPath(cwd, cfg.packages), cfg.dataDirs)
    : undefined;
  // The keys of the project's component .md files that Pattern Dump doesn't read (#359): notes, never findings.
  const editable = (source: string | undefined) => source === undefined || cfg.packages.some(p => p.name === source && p.linked);
  const unreadKeys = await unreadKeyNotes(discovery.discoveryMap, editable, createDisplayPath(cwd, cfg.packages));
  // With site.xray: the project's components X-ray can't mark, as their root isn't one element (storefront/xray.ts).
  // Rendered with their sample data, as the audit renders them; never the private ones or those with `xray: false`.
  let xraySkipped: AuditXraySkip[] | undefined;
  if (config.site?.xray === true) {
    const tree = await buildComponentTree(cfg.patternDirs, cfg.overviewsEnabled, discovery.discoveryMap);
    const choices = await readXrayChoices(discovery.discoveryMap, tree.roots);
    const display = createDisplayPath(cwd, cfg.packages);
    xraySkipped = [];
    for (const id of [...auditedComponentIds(discovery)].filter(i => !i.includes("~") && !discovery.quarantineMap.has(i)).sort()) {
      const entry = discovery.discoveryMap.get(id);
      if (!entry?.hbsPath || choices.never.has(id) || !editable(entry.source)) continue;
      let html: string;
      try { html = (await renderer({ component: id })).html; } catch { continue; }
      const problem = xrayRootProblem(html);
      if (problem) xraySkipped.push({ component: id, file: display(entry.hbsPath), problem });
    }
  }
  return {
    graph, style, tokens: project.tokens.audit, reaudited, reused, artifactPath: graphArtifactPath(cwd), unreadKeys,
    ...(imageWarning ? { imageWarning } : {}), ...(patternLab ? { patternLab } : {}), ...(xraySkipped ? { xraySkipped } : {}),
  };
}
