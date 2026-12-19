// A project whose own files have CRLF line endings, as Git gives them on Windows with core.autocrlf: pages with their
// frontmatter, templates, data, schemas, stylesheets and scripts. pd build writes the same files as from the same project
// with LF, apart from the line endings copied into them and the hashes of their content; and pd dev serves a CRLF save.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath, join, relative } from "@pattern-dump/contracts/path";
import { validateConfig } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import benchConfig from "../../../storefront-bench/pattern-dump.config.js";
import { save } from "../../../test-support/save.js";
import { Bench, closeAll } from "./watch-harness.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const NOW = new Date("2027-01-02T03:04:05.000Z");
const config = validateConfig(benchConfig, "storefront-bench");
let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-crlf-")); });
afterAll(async () => {
  await closeAll();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

const isText = (bytes: Buffer): boolean => !bytes.includes(0);
async function bench(name: string, eol: "\n" | "\r\n"): Promise<string> {
  const root = join(tmp, name);
  for (const file of execFileSync("git", ["ls-files", "storefront-bench"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const bytes = await readFile(join(repo, file));
    await save(join(root, file.slice("storefront-bench/".length)), isText(bytes) ? bytes.toString("utf8").replace(/\r?\n/g, eol) : bytes);
  }
  return root;
}

/** Every text file of a build by its path, without what line endings change: the endings themselves, escaped ones in
 *  JSON, and the hashes of a file's content. */
async function output(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const file = join(e.parentPath, e.name);
    const bytes = await readFile(file);
    out[relative(dir, file)] = isText(bytes)
      ? bytes.toString("utf8").replace(/\r\n/g, "\n").replace(/\\r\\n/g, "\\n").replace(/\?v=[0-9a-z]+/g, "?v=")
      : "";
  }
  return out;
}

/** A page of the site, asked for with the site's Host header (fetch may not set Host). */
function sitePage(b: Bench, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const port = Number(new URL(b.origin).port);
    const req = request({ host: "127.0.0.1", port, path, headers: { host: `live.localhost:${port}` } }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", c => { body += c; });
      res.on("end", () => resolve(body));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("a project with CRLF line endings", () => {
  it("builds to what it builds to with LF", async () => {
    const site: Record<string, string>[] = [];
    for (const [name, eol] of [["lf", "\n"], ["crlf", "\r\n"]] as const) {
      const root = await bench(name, eol);
      await buildStaticSite(config, root, { outDir: join(tmp, `wb-${name}`), pdVersion: "0.0.0-test", now: NOW });
      site.push(await output(join(root, ".out", "site")));
    }
    expect(Object.keys(site[1]!).sort()).toEqual(Object.keys(site[0]!).sort());
    expect(Object.keys(site[0]!).length).toBeGreaterThan(20);
    for (const [file, text] of Object.entries(site[0]!)) expect(site[1]![file], file).toBe(text);
  }, 180_000);

  it("is served by pd dev, which sends a page saved with CRLF", async () => {
    const b = new Bench(await bench("dev", "\r\n"), null);
    await b.start(config);
    const { events } = await b.step(() => b.edit("pages/about.md", "\r\nSaved with CRLF.\r\n"));
    expect(events).toContainEqual(["change", "pages/about.md"]);
    expect(await sitePage(b, "/about/")).toContain("Saved with CRLF.");
  }, 60_000);
});
