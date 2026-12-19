// Pages from markdown files outside the pages folder (site.pages): a package's changelog published at the site's
// route for it, its title and layout from the config entry, its headings moved down so the layout's title is the one
// <h1>, its dates from the file's own git history (a submodule's included), and pd dev reloading it when the file
// changes. Against a copy of the storefront bench and two repositories the test builds with fixed dates: one holding
// the core changelog, and inside it, as a submodule, one holding the React changelog.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "@pattern-dump/contracts/path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { validateConfig, type PatternDumpConfig, type SitePage } from "@pattern-dump/config";
import { startDevServer, type DevServer } from "../src/index.js";
import { hostTransport } from "../src/storefront/crawl.js";
import { checkPageBasics } from "../src/storefront/page-basics.js";
import { freePort, startOnFreeWsPort } from "./free-ports.js";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { save } from "../../../test-support/save.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const HOST = "live.localhost";
let tmp = "";
let root = "";
const servers: DevServer[] = [];
const sockets: WebSocket[] = [];

/** git with no global or system config, no repository above `tmp`, and a fixed identity. */
const env = (): NodeJS.ProcessEnv => ({
  ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: tmp,
  GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@example.test",
});
const sh = (cwd: string, args: string[], extra: Record<string, string> = {}) =>
  execFileSync("git", args, { cwd, env: { ...env(), ...extra }, encoding: "utf8" });
const commit = (cwd: string, message: string, date: string) =>
  sh(cwd, ["commit", "-q", "-m", message], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });

// Shaped like htwoo-core's CHANGELOG.md: no title, every release a `#`, its sections `##`, a repeated heading.
const CORE = "# 2.9.2\n\n## Bug Fixes\n\n* One fix.\n\n# 2.9.1\n\n## Bug Fixes\n\n* Another fix.\n\n###### Deepest\n\nNote.\n";
// Shaped like REACT-CHANGELOG.md: it starts with its own `# Changelog`.
const REACT = "# Changelog\n\n## 1.0.0\n\n* First.\n";
const CORE_CREATED = "2025-03-04T10:00:00+01:00";
const REACT_CREATED = "2024-06-07T10:00:00+02:00";

const PAGES: SitePage[] = [
  { from: "../core/CHANGELOG.md", route: "/changelog/htwoo-core-cl/", title: "hTWOo Core changelog", layout: "doc", headingOffset: 1 },
  { from: "../core/vendor/react/REACT-CHANGELOG.md", route: "/changelog/htwoo-react-cl/", title: "hTWOo React changelog", layout: "doc", headingOffset: 1 },
];
const configWith = (pages: SitePage[]): PatternDumpConfig =>
  validateConfig({ ...benchConfig, site: { ...benchConfig.site!, pages } }, "site-pages");

beforeAll(async () => {
  tmp = await realpath(await mkdtemp(join(tmpdir(), "pd-site-pages-")));
  root = join(tmp, "bench");
  for (const file of execFileSync("git", ["ls-files", "storefront-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const to = join(root, file.slice("storefront-bench/".length));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(repo, file), to);
  }
  // The changelog pages' folder needs its own page, as every folder of pages does.
  await save(join(root, "pages", "changelog", "index.md"), "---\ntitle: Changelogs\n---\n\nEvery package's changes.\n");

  // The React changelog's own repository, then the core repository with it as a submodule.
  const reactSrc = join(tmp, "react-src");
  await mkdir(reactSrc, { recursive: true });
  sh(reactSrc, ["init", "-q", "-b", "main"]);
  await save(join(reactSrc, "REACT-CHANGELOG.md"), REACT);
  sh(reactSrc, ["add", "-A"]); commit(reactSrc, "react", REACT_CREATED);
  const core = join(tmp, "core");
  await mkdir(core, { recursive: true });
  sh(core, ["init", "-q", "-b", "main"]);
  await save(join(core, "CHANGELOG.md"), CORE);
  sh(core, ["add", "-A"]); commit(core, "one", CORE_CREATED);
  await save(join(core, "CHANGELOG.md"), `${CORE}\n# 2.9.3\n\nLater.\n`);
  sh(core, ["add", "-A"]); commit(core, "two", "2025-09-10T10:00:00+02:00");
  sh(core, ["-c", "protocol.file.allow=always", "submodule", "add", "-q", `file://${reactSrc}`, "vendor/react"]);
  commit(core, "submodule", "2025-10-01T10:00:00+02:00");
}, 120_000);
afterAll(async () => {
  for (const ws of sockets) ws.close();
  await Promise.all(servers.map(s => s.close()));
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

async function server(config: PatternDumpConfig, live: boolean): Promise<DevServer> {
  const s = await startDevServer(config, root, live ? { port: 0, wsPort: await freePort() } : { port: 0, live: false, pagesOnce: true });
  servers.push(s);
  return s;
}
const get = async (s: DevServer, route: string): Promise<{ status: number; html: string }> => {
  const res = await hostTransport(s.port, HOST)(route);
  return { status: res.status, html: await res.text() };
};
/** The headings of the page's body, as tag#id: text. */
const headings = (html: string): string[] => {
  const body = /<div class="doc-body">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
  return [...body.matchAll(/<(h[1-6]) id="([^"]+)"[^>]*>(.*?)<\/h[1-6]>/g)].map(m => `${m[1]}#${m[2]}: ${m[3]}`);
};

describe.each([
  { mode: "pd dev", live: true },
  { mode: "pd build", live: false },
])("$mode: a changelog outside the pages folder", ({ live }) => {
  let s: DevServer;
  beforeAll(async () => { s = await server(configWith(PAGES), live); }, 60_000);

  it("is a page at its route, with the config's title, in the nav under its folder", async () => {
    const model = (await s.pages())!;
    expect(model.problems).toEqual([]);
    expect(model.pages.find(p => p.route === "/changelog/htwoo-core-cl/")).toEqual({ route: "/changelog/htwoo-core-cl/", title: "hTWOo Core changelog", layout: "doc" });
    expect(model.files.get("/changelog/htwoo-core-cl/")).toMatchObject({ path: "changelog/htwoo-core-cl.md", file: join(tmp, "core", "CHANGELOG.md") });
    expect(model.nav.find(n => n.route === "/changelog/")?.children?.map(c => c.route)).toEqual(["/changelog/htwoo-core-cl/", "/changelog/htwoo-react-cl/"]);
    const page = await get(s, "/changelog/htwoo-core-cl/");
    expect(page.status).toBe(200);
    expect(page.html).toContain(`<h1 class="doc-title">hTWOo Core changelog</h1>`);
  });

  it("moves every heading down by headingOffset before the anchors are set, h6 staying h6, so the layout's is the one <h1>", async () => {
    const { html } = await get(s, "/changelog/htwoo-core-cl/");
    expect(headings(html)).toEqual([
      "h2#292: 2.9.2", "h3#bug-fixes: Bug Fixes", "h2#291: 2.9.1", "h3#bug-fixes-1: Bug Fixes", "h6#deepest: Deepest", "h2#293: 2.9.3",
    ]);
    expect(checkPageBasics(html)).toEqual([]);
    // The React changelog's own "# Changelog" is an <h2> now.
    expect(headings((await get(s, "/changelog/htwoo-react-cl/")).html)).toEqual(["h2#changelog: Changelog", "h3#100: 1.0.0"]);
  });

  it("has the dates of its own file's history, a file in a submodule its submodule's", async () => {
    const core = (await get(s, "/changelog/htwoo-core-cl/")).html;
    expect(core).toContain(`<time class="doc-created" datetime="${CORE_CREATED}">`);
    const react = (await get(s, "/changelog/htwoo-react-cl/")).html;
    expect(react).toContain(`<time class="doc-created" datetime="${REACT_CREATED}">`);
  });
});

describe("without headingOffset", () => {
  it("keeps the file's headings, so its `#` lines are more <h1>s beside the layout's: the one-h1 check counts them", async () => {
    const { headingOffset: _, ...plain } = PAGES[0]!;
    const s = await server(configWith([plain]), false);
    const { html } = await get(s, "/changelog/htwoo-core-cl/");
    expect(headings(html).filter(h => h.startsWith("h1"))).toHaveLength(3);
    expect(checkPageBasics(html)).toEqual(["the page has 4 <h1> headings: one names the page, the others are <h2> or lower"]);
  });
});

describe("pd dev watches the file", () => {
  type Message = { type: string; route?: string | null };
  /** Do something, then wait until a page-changed arrives; the page-changed messages it brought. */
  async function after(messages: Message[], act: () => Promise<void>): Promise<Message[]> {
    const from = messages.length;
    await act();
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline && !messages.slice(from).some(m => m.type === "page-changed")) await new Promise(r => setTimeout(r, 50));
    return messages.slice(from).filter(m => m.type === "page-changed");
  }

  it("reloads the page when its file changes, and every page when the change is in its listing too", async () => {
    const { server: s, wsPort } = await startOnFreeWsPort(configWith(PAGES), root);
    servers.push(s);
    const ws = new WebSocket(`ws://127.0.0.1:${wsPort}`);
    sockets.push(ws);
    const messages: Message[] = [];
    // Without the live-reload generation, which differs on every run (its own specs check it).
    ws.on("message", (data: Buffer) => {
      const { generation: _generation, ...message } = JSON.parse(data.toString()) as Message & { generation?: string };
      messages.push(message);
    });
    await new Promise<void>((resolve, reject) => { ws.once("open", () => resolve()); ws.once("error", reject); });
    const file = join(tmp, "core", "CHANGELOG.md");
    expect((await get(s, "/changelog/htwoo-core-cl/")).html).not.toContain("2.9.4");

    // A release added at the end: the page's first paragraph, which the changelog folder's listing shows, stays.
    expect(await after(messages, async () => { await save(file, `${await readFile(file, "utf8")}\n# 2.9.4\n\nLatest.\n`); }))
      .toEqual([{ type: "page-changed", route: "/changelog/htwoo-core-cl/" }]);
    expect(headings((await get(s, "/changelog/htwoo-core-cl/")).html).at(-1)).toBe("h2#294: 2.9.4");

    // A release added at the top: its first item is the page's first paragraph now, so the listing changes too.
    expect(await after(messages, async () => { await save(file, `# Unreleased\n\n* Soon.\n\n${await readFile(file, "utf8")}`); }))
      .toEqual([{ type: "page-changed", route: null }]);
    expect(headings((await get(s, "/changelog/htwoo-core-cl/")).html)[0]).toBe("h2#unreleased: Unreleased");
  }, 60_000);

  it("reloads every page when the file is the page at two routes, so both open pages get the change", async () => {
    const twice: SitePage[] = [PAGES[0]!, { ...PAGES[0]!, route: "/changelog/core-again/", title: "Core again" }];
    const { server: s, wsPort } = await startOnFreeWsPort(configWith(twice), root);
    servers.push(s);
    const ws = new WebSocket(`ws://127.0.0.1:${wsPort}`);
    sockets.push(ws);
    const messages: Message[] = [];
    ws.on("message", (data: Buffer) => {
      const { generation: _generation, ...message } = JSON.parse(data.toString()) as Message & { generation?: string };
      messages.push(message);
    });
    await new Promise<void>((resolve, reject) => { ws.once("open", () => resolve()); ws.once("error", reject); });
    const file = join(tmp, "core", "CHANGELOG.md");
    await get(s, "/changelog/core-again/");

    // At the end, so what the listing shows stays: a file at one route would reload that page alone.
    expect(await after(messages, async () => { await save(file, `${await readFile(file, "utf8")}\n# 2.9.5\n\nAgain.\n`); }))
      .toEqual([{ type: "page-changed", route: null }]);
    for (const route of ["/changelog/htwoo-core-cl/", "/changelog/core-again/"]) {
      expect(headings((await get(s, route)).html).at(-1), route).toBe("h2#295: 2.9.5");
    }
  }, 60_000);
});
