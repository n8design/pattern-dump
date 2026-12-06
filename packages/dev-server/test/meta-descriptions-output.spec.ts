// FEAT-META-DESCRIPTIONS acceptance 6: no page a site build writes has an empty meta description, or one with Markdown
// or HTML left in it (`**`, a backslash, `<`) or `undefined`. Over the whole output of copies of the storefront bench
// and mounts-bench: the pages Pattern Dump writes (those with an og:title); a mounted file is as it was. A page may
// have none: a generated tag page on a site without site.globals.description.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfig } from "@pattern-dump/config";
import { buildStaticSite } from "../src/static-build.js";
import storefrontConfig from "../../../storefront-bench/pattern-dump.config.js";
import mountsConfig from "../../../mounts-bench/site/pattern-dump.config.js";
import { writeImages } from "../../../mounts-bench/make-images.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const NOW = new Date("2026-11-25T12:00:00.000Z");
let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-meta-output-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

/** The committed files of a bench folder, copied to `to`. */
async function copyBench(folder: string, to: string): Promise<void> {
  for (const file of execFileSync("git", ["ls-files", folder], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean)) {
    const dest = join(to, file.slice(folder.length + 1));
    await mkdir(dirname(dest), { recursive: true });
    await cp(join(repo, file), dest);
  }
}

const decode = (s: string): string => s.replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Each HTML file under `dir`: its path from it, its meta description and og:description (decoded, null when it has
 *  none), and whether Pattern Dump wrote its head (it has an og:title). */
async function pages(dir: string) {
  const out: Array<{ path: string; description: string | null; og: string | null; ours: boolean }> = [];
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith(".html")) continue;
    const html = await readFile(join(e.parentPath, e.name), "utf8");
    const head = html.slice(0, Math.max(0, html.indexOf("</head>")));
    const attr = (re: RegExp) => { const m = re.exec(head); return m ? decode(m[1]!) : null; };
    out.push({
      path: relative(dir, join(e.parentPath, e.name)).split(sep).join("/"),
      description: attr(/<meta name="description" content="([^"]*)">/),
      og: attr(/<meta property="og:description" content="([^"]*)">/),
      ours: /<meta property="og:title"/.test(head),
    });
  }
  return out;
}

/** What a description must never be or hold. */
function flaws(text: string): string[] {
  const out: string[] = [];
  if (text.trim() === "") out.push("empty");
  for (const bad of ["**", "\\", "<", "undefined"]) if (text.includes(bad)) out.push(`holds ${bad}`);
  return out;
}

function expectClean(list: Awaited<ReturnType<typeof pages>>) {
  const ours = list.filter(p => p.ours);
  expect(ours.length).toBeGreaterThan(0);
  const found: string[] = [];
  for (const p of ours) {
    for (const [name, text] of [["description", p.description], ["og:description", p.og]] as const) {
      if (text !== null) for (const f of flaws(text)) found.push(`${p.path}: ${name} ${f}: "${text}"`);
    }
  }
  expect(found).toEqual([]);
}

describe("every meta description a site build writes", () => {
  it("the storefront bench: none empty, no Markdown or HTML left", async () => {
    const root = join(tmp, "storefront");
    await copyBench("storefront-bench", root);
    await buildStaticSite(validateConfig(storefrontConfig, "storefront-bench"), root,
      { outDir: join(tmp, "storefront-workbench"), pdVersion: "0.0.0-test", audit: false, now: NOW });
    const list = await pages(join(root, ".out", "site"));
    expectClean(list);
    // Its one page without a description is described by its first paragraph, cut to 160 characters.
    const harbour = list.find(p => p.path === "articles/harbour/index.html");
    expect(harbour?.description).toMatch(/^This article has no description, so its listing shows this first paragraph instead: .{20,}…$/);
    expect(harbour!.description!.length).toBeLessThanOrEqual(160);
    expect(harbour?.og).toBe(harbour?.description);
  }, 180_000);

  it("mounts-bench: the same, its mounted files aside", async () => {
    const root = join(tmp, "mounts");
    await copyBench("mounts-bench", root);
    await writeImages(root);
    await buildStaticSite(validateConfig(mountsConfig, "mounts-bench"), join(root, "site"),
      { outDir: join(root, "site", "dist"), pdVersion: "0.0.0-test", audit: false, now: NOW });
    expectClean(await pages(join(root, "site", ".out", "site")));
  }, 180_000);
});
