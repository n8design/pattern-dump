// Which pages the graph has. pd dev's graph reads the site as pd dev shows it, drafts and scheduled pages in. pd graph,
// pd describe and pd affected (readProjectGraph) read it as pd build does, so `pd graph --json` is the JSON of the
// build's api/graph.json, the one public file of the snapshot (#233): drafts and scheduled pages out, as the published
// site has them. On a copy of storefront-bench with a draft page that places a component and a scheduled page.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfig } from "@pattern-dump/config";
import { PD_ROUTES, staticPathFor, type ProjectGraphJson } from "@pattern-dump/contracts";
import { buildStaticSite, startDevServer } from "@pattern-dump/dev-server";
import { graphJson } from "../src/graph/build.js";
import { readProjectGraph } from "../src/graph/project.js";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const config = validateConfig(benchConfig, "storefront-bench");
let root = "";

beforeAll(async () => {
  root = join(await mkdtemp(join(tmpdir(), "pd-graph-drafts-")), "bench");
  for (const file of execFileSync("git", ["ls-files", "storefront-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const to = join(root, file.slice("storefront-bench/".length));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(repo, file), to);
  }
  await save(join(root, "pages/draft-note.md"),
    `---\ntitle: A draft\ndescription: Not published yet.\ndraft: true\n---\n\n<pd-components-icon-label label="Draft"></pd-components-icon-label>\n`);
  await save(join(root, "pages/later-note.md"), `---\ntitle: Later\ndescription: Published later.\ndate: 2999-01-01\n---\n\nLater.\n`);
}, 60_000);
afterAll(async () => { if (root) await rm(dirname(root), { recursive: true, force: true }); });

const hasDraft = (g: ProjectGraphJson): boolean => g.nodes.some(n => n.id === "page:/draft-note/");
const hasScheduled = (g: ProjectGraphJson): boolean => g.nodes.some(n => n.id === "page:/later-note/");

describe("drafts and scheduled pages in the project graph", () => {
  it("pd dev's graph has them", async () => {
    const server = await startDevServer(config, root, { port: 0, wsPort: 0 });
    try {
      const live = await (await fetch(`http://127.0.0.1:${server.port}${PD_ROUTES.graph}`)).json() as ProjectGraphJson;
      expect([hasDraft(live), hasScheduled(live)]).toEqual([true, true]);
      expect(live.edges).toContainEqual(expect.objectContaining({ kind: "places", from: "page:/draft-note/", to: "component:components/icon-label" }));
    } finally { await server.close(); }
  }, 60_000);

  it("pd graph (readProjectGraph) leaves them out, and is the JSON of pd build's api/graph.json", async () => {
    const read = graphJson((await readProjectGraph(config, root)).graph);
    expect([hasDraft(read), hasScheduled(read)]).toEqual([false, false]);
    const out = join(dirname(root), "out");
    await buildStaticSite(config, root, { outDir: out, pdVersion: "0.0.0-test", audit: false });
    const built = JSON.parse(await readFile(join(out, staticPathFor(PD_ROUTES.graph)), "utf8")) as ProjectGraphJson;
    expect([hasDraft(built), hasScheduled(built)]).toEqual([false, false]);
    expect(built.nodes.some(n => n.id === "page:/about/")).toBe(true);
    expect(JSON.stringify(read)).toBe(JSON.stringify(built));
  }, 180_000);
});
