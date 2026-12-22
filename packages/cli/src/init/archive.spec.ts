// A long archive on the website starter, paged: 160 episodes, 66 tags and 6 series (categories), the shape of a
// podcast's archive. The folder lists 20 a page, newest first; every tag and series page is paged the same way; a
// compact archive page in the folder (listed: false) lists them all, with no image. Each page has its own content and
// its own canonical URL, and the sitemap names each once.
//
// Scaffolded inside this package, as the starter spec does, so the config's import resolves.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "@pattern-dump/core";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { applyPlan, readTemplates } from "./files.js";
import { planInit } from "./plan.js";
import { save } from "../../../../test-support/save.js";

const cliDir = fileURLToPath(new URL("../../", import.meta.url));
const EPISODES = 160;
const PER_PAGE = 20;
const SERIES = ["basics", "interviews", "deep-dives", "news", "questions", "live"];
const URL_ = "https://archive.example/";
let project = "";

/** Episode n (1 the oldest): weekly from 2023-01-02, one of 65 topics, and every second one the 66th, "listeners". */
function episode(n: number): string {
  const day = new Date(Date.UTC(2023, 0, 2 + (n - 1) * 7)).toISOString().slice(0, 10);
  const tags = [`topic-${String(n % 65).padStart(2, "0")}`, ...(n % 2 === 0 ? ["listeners"] : [])];
  return `---\ntitle: Episode ${n}\ndescription: What episode ${n} is about.\ndate: ${day}\ntags: [${tags.join(", ")}]\n`
    + `categories: [${SERIES[n % SERIES.length]}]\n---\n\nThe notes of episode ${n}.\n`;
}
const route = (n: number) => `/episodes/episode-${String(n).padStart(3, "0")}/`;

async function build(o: { perPage: boolean }): Promise<string> {
  const config = await loadConfig(project);
  const site = config.site!;
  Object.assign(site, {
    url: URL_,
    // The series, and the starter's own articles' category.
    categories: Object.fromEntries([...SERIES, "notes"].map(s => [s, { label: s }])),
    ...(o.perPage ? { tagPages: { perPage: PER_PAGE }, categoryPages: { perPage: PER_PAGE } } : {}),
  });
  const out = join(project, o.perPage ? ".out-paged" : ".out-plain");
  await save(join(project, "pages/episodes/index.md"),
    `---\ntitle: Episodes\nlayout: listing\nview: list\nsort: date\n${o.perPage ? `perPage: ${PER_PAGE}\n` : ""}---\n\nEvery episode, newest first.\n`);
  site.outDir = join(out, "site");
  await buildStaticSite(config, project, { outDir: join(out, "workbench"), pdVersion: "0.0.0-test", audit: false });
  return join(out, "site");
}

const text = (dir: string, path: string) => readFile(join(dir, path), "utf8");
/** The episodes a listing page links to, in its order. */
const listed = (html: string) => [...html.matchAll(/href="(\/episodes\/episode-\d{3}\/)"/g)].map(m => m[1]!)
  .filter((r, i, all) => all.indexOf(r) === i);
const canonical = (html: string) => /<link rel="canonical" href="([^"]+)">/.exec(html)?.[1];

let paged = "";
let plain = "";

beforeAll(async () => {
  project = await mkdtemp(join(cliDir, ".test-scaffold-archive-"));
  const r = planInit(await readTemplates(join(cliDir, "templates")),
    { name: "archive-check", brand: "Archive Check", examples: false, storefront: true, search: false, systemTheme: true, dependency: "0.0.0" },
    { packageJson: null, exists: () => false }, "@pattern-dump/config");
  if (!r.ok) throw new Error(r.reason);
  await applyPlan(project, r.plan);
  for (let n = 1; n <= EPISODES; n++) await save(join(project, `pages${route(n)}`.replace(/\/$/, ".md")), episode(n));
  // The compact archive: a layout of the site's own with one query of every episode, in the compact view, no limit.
  await save(join(project, "src/patterns/layouts/archive/archive.hbs"),
    `{{#> partials-document }}\n{{> partials-term-listing content=page.all.listing }}\n{{/partials-document}}\n`);
  await save(join(project, "src/patterns/layouts/archive/archive.schema.json"), JSON.stringify({
    type: "object", required: ["title"], properties: { title: { type: "string" }, page: { type: "object", properties: {
      all: { "x-pd-query": { collections: ["episodes"], sort: "date", view: "compact" } } } } } }));
  await save(join(project, "src/patterns/layouts/archive/archive.json"), JSON.stringify({ title: "All episodes", page: { all: { entries: [], listing: "<p>Every episode.</p>" } } }));
  // In the folder it lists, out of its listing (listed: false).
  await save(join(project, "pages/episodes/all.md"), `---\ntitle: All episodes\nlayout: archive\nlisted: false\n---\n`);
  plain = await build({ perPage: false });
  paged = await build({ perPage: true });
}, 600_000);

afterAll(async () => { if (project) await rm(project, { recursive: true, force: true }); });

describe("a long archive, paged", () => {
  it("lists 20 episodes a page, newest first, each episode on exactly one page", async () => {
    const pages = [await text(paged, "episodes/index.html")];
    for (let n = 2; n <= EPISODES / PER_PAGE; n++) pages.push(await text(paged, `episodes/page/${n}/index.html`));
    const lists = pages.map(listed);
    expect(lists.map(l => l.length)).toEqual(Array(EPISODES / PER_PAGE).fill(PER_PAGE));
    expect(lists[0]![0]).toBe(route(EPISODES));
    expect(lists.at(-1)!.at(-1)).toBe(route(1));
    expect(new Set(lists.flat()).size).toBe(EPISODES);
    expect(await readdir(join(paged, "episodes/page"))).not.toContain(String(EPISODES / PER_PAGE + 1));
    // Each its own canonical URL and title, and the links between them.
    expect(pages.map(canonical)).toEqual(pages.map((_, i) => `${URL_}episodes/${i ? `page/${i + 1}/` : ""}`));
    expect(pages[1]).toContain("<title>Episodes (2/8) · Archive Check</title>");
    expect(pages[1]).toContain(`<a rel="prev" href="/episodes/">`);
    expect(pages[1]).toContain(`<a href="/episodes/page/2/" aria-current="page">2</a>`);
    expect(await text(paged, "episodes/page/1/index.html")).toContain(`url=/episodes/`);
  });

  it("weighs a fraction of the unpaged listing", async () => {
    const one = (await text(paged, "episodes/index.html")).length;
    const all = (await text(plain, "episodes/index.html")).length;
    expect(listed(await text(plain, "episodes/index.html"))).toHaveLength(EPISODES);
    expect(one).toBeLessThan(all / 4);
  });

  it("pages every tag and series page with more than 20 episodes the same way", async () => {
    // "listeners": every second episode, 80, so 4 pages; a series: 26 or 27, so 2.
    const listeners = [await text(paged, "tags/listeners/index.html")];
    for (let n = 2; n <= 4; n++) listeners.push(await text(paged, `tags/listeners/page/${n}/index.html`));
    expect(listeners.map(listed).map(l => l.length)).toEqual([20, 20, 20, 20]);
    expect(new Set(listeners.flatMap(listed)).size).toBe(80);
    expect(await readdir(join(paged, "tags/listeners/page"))).not.toContain("5");
    const series = [await text(paged, "categories/basics/index.html"), await text(paged, "categories/basics/page/2/index.html")];
    expect(series.map(listed).map(l => l.length)).toEqual([20, 6]);
    expect(listed(await text(paged, "tags/topic-01/index.html"))).toHaveLength(3);
    // One page: only the forward from /page/1/.
    expect(await readdir(join(paged, "tags/topic-01/page"))).toEqual(["1"]);
    // 66 tags and 6 series, each with its page (beside the starter's own articles' tags).
    expect((await readdir(join(paged, "tags"))).filter(d => /^(topic-\d\d|listeners)$/.test(d))).toHaveLength(66);
    expect((await readdir(join(paged, "categories"))).filter(d => !d.includes(".") && d !== "notes")).toHaveLength(6);
  });

  it("names each page once in the sitemap, with no duplicate content", async () => {
    const sitemap = await text(paged, "sitemap.xml");
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]!);
    expect(new Set(locs).size).toBe(locs.length);
    for (let n = 2; n <= 8; n++) expect(locs).toContain(`${URL_}episodes/page/${n}/`);
    expect(locs).toContain(`${URL_}tags/listeners/page/4/`);
    expect(locs.filter(l => l.includes("/page/1/"))).toEqual([]);
  });

  it("has a compact archive of every episode, with no image", async () => {
    const all = await text(paged, "episodes/all/index.html");
    expect(listed(all)).toHaveLength(EPISODES);
    expect(all).not.toContain("<img");
    // In no page of the folder's listing, and not counted: 160 episodes are still 8 pages of 20.
    expect(await text(paged, "episodes/index.html")).not.toContain(`href="/episodes/all/"`);
    expect(await readdir(join(paged, "episodes/page"))).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
  });
});
