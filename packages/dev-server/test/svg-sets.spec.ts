// Symbol sets (`requireAssets: [id]` in a component's .md) are looked up in every asset folder, in order, the first
// that has the file winning: the project's folders come before a package's. A preview inlines what it finds, hidden
// with display:none as before; a set no folder has is left out of the preview, and reported to the caller.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@pattern-dump/config";
import { startDevServer, type DevServer } from "@pattern-dump/dev-server";
import { findSvgSets } from "../src/requires.js";
import { save } from "../../../test-support/save.js";
import { describeWithLinks as describe } from "../../../test-support/symlinks.js";

const set = (id: string) => `<svg xmlns="http://www.w3.org/2000/svg"><symbol id="${id}" viewBox="0 0 16 16"><path d="M0 0h16v16H0z"/></symbol></svg>`;
let root = "";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-svg-sets-"));
  for (const [rel, body] of Object.entries({
    "src/assets/images/shared.svg": set("project-shared"),
    "pkg/assets/images/shared.svg": set("package-shared"),
    "pkg/assets/icons.svg": set("package-icon"),
    "src/patterns/atoms/icon/icon.hbs": `<svg><use href="#package-icon"/></svg>\n`,
    "src/patterns/atoms/icon/icon.md": `---\nrequireAssets: [icons, shared]\n---\n`,
    "outside/secret.svg": set("outside"),
    "src/assets/cased.svg": `<svg xmlns="http://www.w3.org/2000/svg"><symbol id="c" viewBox="0 0 16 16">`
      + `<image HREF="https://example.com/x.png"/><a XLINK:HREF="https://example.com/"><path ONCLICK="c()" d="M0 0"/></a></symbol></svg>`,
    "src/assets/raw-text.svg": `<svg xmlns="http://www.w3.org/2000/svg"><style><img src=x onerror="a()"></style>`
      + `<noscript><script>b()</script></noscript><pre><p onclick="c()">x</p></pre><symbol id="r" viewBox="0 0 16 16"/></svg>`,
    "src/assets/active.svg": `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="a()">`
      + `<script>b()</script><symbol id="s" viewBox="0 0 16 16"><a href="https://example.com/"><path onclick="c()" d="M0 0h16v16H0z"/></a>`
      + `<use xlink:href="data:image/svg+xml,x"/><use href="#s"/><set attributeName="href" to="javascript:d()"/>`
      + `<foreignObject><iframe src="https://example.com/"></iframe></foreignObject><image href="#pic"/></symbol></svg>`,
  })) await save(join(root, rel), body);
  await mkdir(join(root, "src/assets/images"), { recursive: true });
  await symlink(join(root, "outside/secret.svg"), join(root, "src/assets/images/linked.svg"));
  // A package's set, installed as a `file:` dependency: its folder is outside the project, reached through node_modules.
  await save(join(root, "icons-pkg/sprite/fluent.svg"), set("fluent"));
  await mkdir(join(root, "site/node_modules/@acme"), { recursive: true });
  await symlink(join(root, "icons-pkg"), join(root, "site/node_modules/@acme/icons"));
  await mkdir(join(root, "site/assets"), { recursive: true });
  await symlink(join(root, "site/node_modules/@acme/icons/sprite/fluent.svg"), join(root, "site/assets/fluent.svg"));
});
afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

describe("findSvgSets", () => {
  it("looks in every folder in order: a set only in a later one is found, the first one's wins, a missing one is named", async () => {
    const r = await findSvgSets(["icons", "shared", "nowhere"], [join(root, "src/assets"), join(root, "pkg/assets")]);
    expect(r.sets.map(s => [s.id, s.file])).toEqual([
      ["icons", join(root, "pkg/assets/icons.svg")],
      ["shared", join(root, "src/assets/images/shared.svg")],
    ]);
    expect(r.missing).toEqual(["nowhere"]);
  });
});

describe("findSvgSets: what a set id can reach", () => {
  it("finds nothing for an id that leaves the asset folder, or for a link out of it", async () => {
    const ids = ["../outside/secret", "../../outside/secret", "/outside/secret", "images/../../outside/secret", "linked", "images/linked", ".hidden", "a\\b"];
    const r = await findSvgSets(ids, [join(root, "src/assets")]);
    expect(r.sets).toEqual([]);
    expect(r.missing).toEqual(ids);
  });
});

describe("findSvgSets: a package's set", () => {
  it("is found when its folder is named among the asset folders, through node_modules", async () => {
    const r = await findSvgSets(["fluent"], [join(root, "site/node_modules/@acme/icons/sprite")]);
    expect(r.missing).toEqual([]);
    expect(r.sets.map(s => [s.file, s.svg])).toEqual([[join(root, "site/node_modules/@acme/icons/sprite/fluent.svg"), set("fluent")]]);
  });

  it("is missing when linked into an asset folder from outside it, and the link is named with what to do instead", async () => {
    const said = vi.spyOn(console, "log").mockImplementation(() => {});
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const r = await findSvgSets(["fluent"], [join(root, "site/assets")]);
      expect(r.missing).toEqual(["fluent"]);
      expect([...said.mock.calls, ...warned.mock.calls].map(c => String(c.join(" "))).join("\n")).toContain(
        "symbol set assets/fluent.svg is a link to ../icons-pkg/sprite/fluent.svg, outside its asset folder: Pattern Dump reads only "
        + `files inside its asset folder, so it is left out; add the folder it leads into to assets.dir, such as `
        + `"./node_modules/<package>/<folder>" for a package's files, or remove the link`);
    } finally { said.mockRestore(); warned.mockRestore(); }
  });
});

describe("findSvgSets: what a set may hold", () => {
  it("removes scripts, event attributes, hrefs that leave the file and what sets them, foreignObject; keeps the rest", async () => {
    const said = vi.spyOn(console, "log").mockImplementation(() => {});
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const [s] = (await findSvgSets(["active"], [join(root, "src/assets")])).sets;
      expect(s!.svg).toBe(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">`
        + `<symbol id="s" viewBox="0 0 16 16"><a><path d="M0 0h16v16H0z"></path></a>`
        + `<use></use><use href="#s"></use><image href="#pic"></image></symbol></svg>`);
      expect([...said.mock.calls, ...warned.mock.calls].map(c => String(c.join(" "))).join("\n")).toContain(
        "symbol set active (assets/active.svg): removed <script>, <set> of href, <foreignObject>, onload attributes, "
        + "an href that leaves the file (https://example.com/), onclick attributes, an href that leaves the file (data:image/svg+xml,x)");
    } finally { said.mockRestore(); warned.mockRestore(); }
  });

  it("reads attribute names in any case, as a browser does", async () => {
    const quiet = [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
    try {
      const [s] = (await findSvgSets(["cased"], [join(root, "src/assets")])).sets;
      expect(s!.svg).not.toMatch(/example\.com|onclick/i);
    } finally { for (const q of quiet) q.mockRestore(); }
  });

  it("sees markup inside <style>, <noscript> and <pre>, as a browser does in an SVG, and removes HTML", async () => {
    const quiet = [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
    try {
      const [s] = (await findSvgSets(["raw-text"], [join(root, "src/assets")])).sets;
      expect(s!.svg).not.toMatch(/onerror|onclick|<script|<img|<pre|<p\b|a\(\)|b\(\)/i);
      expect(s!.svg).toContain(`<symbol id="r" viewBox="0 0 16 16">`);
    } finally { for (const q of quiet) q.mockRestore(); }
  });

  it("keeps a set with nothing to remove byte for byte", async () => {
    const [s] = (await findSvgSets(["icons"], [join(root, "pkg/assets")])).sets;
    expect(s!.svg).toBe(set("package-icon"));
  });
});

describe("a preview's symbol sets", () => {
  it("come from any asset folder, the project's first, hidden as before", async () => {
    const server: DevServer = await startDevServer(defineConfig({
      sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
      styles: { strategy: "parallel", dir: "./src/styles" }, assets: { dir: ["./src/assets", "./pkg/assets"] },
    }), root, { port: 0, live: false });
    try {
      const body = await new Promise<string>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: server.port, path: "/preview/atoms/icon" }, res => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        });
        req.on("error", reject);
        req.end();
      });
      expect(body).toContain(`<svg style="display:none;position:absolute" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><symbol id="package-icon"`);
      expect(body).toContain(`<symbol id="project-shared"`);
      expect(body).not.toContain(`package-shared`);
    } finally { await server.close(); }
  });
});
