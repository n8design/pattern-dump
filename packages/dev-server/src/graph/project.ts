// The project graph and its answers for a command that reads a project once (pd graph, pd describe, pd affected):
// the config resolved as pd dev resolves it, the graph built without a server (standalone.ts), and the site read as
// pd build reads it (drafts and scheduled pages out), so `pd graph --json` is the JSON of a build's api/graph.json
// (#233). And what the answers need besides it.

import type { PatternDumpConfig } from "@pattern-dump/config";
import type { DiscoveryMap } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createDisplayPath, graphPathOf } from "../display-path.js";
import { loadPatternPackages } from "../packages.js";
import { resolveServerConfig } from "../server-config.js";
import type { ProjectGraph } from "./build.js";
import { buildProjectGraph } from "./standalone.js";

export interface ProjectGraphRead {
  graph: ProjectGraph;
  discoveryMap: DiscoveryMap;
  /** How a file is named in the graph (display-path.ts): what `pd affected` turns a path it is given into. */
  display: (absPath: string) => string;
}

export async function readProjectGraph(config: PatternDumpConfig, root: string): Promise<ProjectGraphRead> {
  const cfg = resolveServerConfig(config, root, {}, loadPatternPackages(config.packages, root));
  const discovery = await buildDiscoveryMap(cfg.patternRoots);
  const graph = await buildProjectGraph(cfg, { live: false, discovery });
  return {
    graph, discoveryMap: discovery.discoveryMap,
    display: graphPathOf(createDisplayPath(cfg.cwd, cfg.packages), cfg.cwd),
  };
}
