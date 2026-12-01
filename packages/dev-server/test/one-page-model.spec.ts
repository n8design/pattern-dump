// One page model: every reader of the site's pages reads them through one entry point with one set of options
// (storefront/site-pages.ts sitePagesRead), so for the same project and the same day they all have the same pages.
//
// The readers, and where each one takes its pages:
//  - the routes (/api/pages, every page): routes.ts readStorefrontPages
//  - pd build (its class check, llms.txt, the report): DevServer.pages(), the routes' model
//  - the watcher (what every page shows, every page changed): WatchContext.pages, the routes' model
//  - git dates (which files are pages): the routes' model
//  - the project graph without a server (pd graph, pd check): sitePagesRead
// The first four share one function in the server (index.ts sitePages), so DevServer.pages() stands for them; the
// watcher's half is also asserted on the socket in storefront-watch.spec.ts. This spec compares the server's model
// with the graph's reading and with what /api/pages lists, for pd dev and for pd build, on a bench copy that has a
// draft, a scheduled page, and tag and category pages.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfig } from "@pattern-dump/config";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { PD_ROUTES, type StorefrontPagesResponse } from "@pattern-dump/contracts";
import { startDevServer, type DevServer } from "../src/index.js";
import { resolveServerConfig } from "../src/server-config.js";
import { loadPatternPackages } from "../src/packages.js";
import { sitePagesRead } from "../src/storefront/site-pages.js";
import { todayOf, type PageModel } from "../src/storefront/pages.js";
import { buildProjectGraph } from "../src/graph/standalone.js";
import { hostTransport } from "../src/storefront/crawl.js";
import { freePort } from "./free-ports.js";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
// A fixed clock, after every date the bench's pages carry; later.md, added below, is dated after it, so it is scheduled.
const NOW = new Date("2027-01-02T03:04:05.000Z");
const today = todayOf(NOW);
const config = validateConfig(benchConfig, "one-page-model");
let tmp = "";
let root = "";
const servers: DevServer[] = [];

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-one-page-model-"));
  root = join(tmp, "bench");
  for (const file of execFileSync("git", ["ls-files", "storefront-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const to = join(root, file.slice("storefront-bench/".length));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(repo, file), to);
  }
  const edit = async (path: string, from: string, to: string) => {
    const file = join(root, "pages", path);
    const text = await readFile(file, "utf8");
    if (!text.includes(from)) throw new Error(`the bench's ${path} no longer has ${JSON.stringify(from)}`);
    await save(file, text.replace(from, to));
  };
  await edit("about.md", "title: About\n", "title: About\ndraft: true\n");
  await save(join(root, "pages", "articles", "later.md"), "---\ntitle: Later\ndate: 2027-03-01\n---\nNot yet.\n");
}, 60_000);
afterAll(async () => {
  await Promise.all(servers.map(s => s.close()));
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

/** A server as pd dev (live) or pd build (headless, the pages read once, the build's day) starts it. */
async function server(live: boolean): Promise<DevServer> {
  const s = await startDevServer(config, root, live
    ? { port: 0, wsPort: await freePort(), now: () => NOW }
    : { port: 0, live: false, now: () => NOW, today, pagesOnce: true });
  servers.push(s);
  return s;
}

/** The pages as the project graph reads them without a server (graph/standalone.ts). */
async function graphReading(live: boolean): Promise<PageModel> {
  const cfg = resolveServerConfig(config, root, {}, loadPatternPackages(config.packages, root));
  const discovery = await buildDiscoveryMap(cfg.patternRoots);
  return (await sitePagesRead(cfg.storefront!, { live, today, discoveryMap: discovery.discoveryMap })).read();
}

describe.each([
  { mode: "pd dev", live: true },
  { mode: "pd build", live: false },
])("$mode: every reader has the same pages", ({ live }) => {
  let s: DevServer;
  let model: PageModel;
  beforeAll(async () => {
    s = await server(live);
    model = (await s.pages())!;
  }, 60_000);

  it("reads a model with what tells the readers apart: tag pages, a draft and a scheduled page", () => {
    const routes = model.pages.map(p => p.route);
    expect(routes).toContain("/tags/design/");
    expect(routes).toContain("/categories/");
    expect(model.drafts).toEqual(["about.md"]);
    expect(model.scheduled.map(p => p.path)).toEqual(["articles/later.md"]);
    // pd dev shows them; pd build leaves them out.
    expect(routes.includes("/about/")).toBe(live);
    expect(routes.includes("/articles/later/")).toBe(live);
    expect(model.problems).toEqual([]);
  });

  it("the server's model (routes, watcher, git dates, pd build) is the graph's reading", async () => {
    expect(model).toEqual(await graphReading(live));
  }, 60_000);

  it("/api/pages lists the model's pages", async () => {
    const cfg = resolveServerConfig(config, root, {}, loadPatternPackages(config.packages, root));
    const res = await hostTransport(s.port, cfg.storefront!.host)(PD_ROUTES.pages);
    const { pages } = await res.json() as StorefrontPagesResponse;
    expect(pages.map(p => p.route)).toEqual(model.pages.map(p => p.route));
  });

  it("the project graph has the model's pages", async () => {
    const graph = await buildProjectGraph(resolveServerConfig(config, root, {}, loadPatternPackages(config.packages, root)), { live, today });
    const routes = [...graph.nodes.values()].flatMap(n => n.kind === "page" ? [n.route] : []);
    expect(routes.sort()).toEqual(model.pages.map(p => p.route).sort());
  }, 60_000);
});
