// Pattern Lab's addresses (build.patternLabAddresses): `?p=` names, the patterns/<id>/<id>.rendered.html and
// .markup-only.html pages and a folder's patterns/<id>/index.html, each forwarding to the workbench's page for the same
// pattern. Built from the project's own templates; on with compat, or set on its own.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { PD_ROUTES } from "@pattern-dump/contracts";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { buildStaticSite, startDevServer } from "@pattern-dump/dev-server";
import { patternLabAddresses, patternLabAddressesOn, patternLabId } from "../src/pattern-lab-addresses.js";
import { save } from "../../../test-support/save.js";

let root = "";
const patterns = () => join(root, "src/patterns");
const config = (o: Partial<PatternDumpConfig> = {}): PatternDumpConfig => defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" }, ...o,
});
const exists = (path: string) => stat(path).then(() => true, () => false);
const SHARED = `Pattern Lab's address "00-atoms-01-buttons-00-button-wide" is left out: `
  + `00-atoms/01-buttons/00-button-wide and 00-atoms/01-buttons/00-button~wide share it`;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-pattern-lab-addresses-"));
  for (const [rel, body] of Object.entries({
    // A component in a group folder, with order prefixes, and a variant.
    "src/patterns/00-atoms/01-buttons/00-button.hbs": `<button>{{label}}</button>\n`,
    "src/patterns/00-atoms/01-buttons/00-button~ghost.json": `{ "label": "Ghost" }\n`,
    // A component in its own folder (collapsed: atoms/avatar), as hTWOo writes them.
    "src/patterns/00-atoms/avatar/avatar.hbs": `<img alt="">\n`,
    // Deeper folders: Pattern Lab's id keeps the top two folders and the name.
    "src/patterns/02-molecules/cards/deep/card.hbs": `<div>card</div>\n`,
    // A component and a variant with one full id: button-wide, and button's variant wide.
    "src/patterns/00-atoms/01-buttons/00-button-wide.hbs": `<button class="wide">{{label}}</button>\n`,
    "src/patterns/00-atoms/01-buttons/00-button~wide.json": `{ "label": "Wide" }\n`,
  })) await save(join(root, rel), body);
});
afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

describe("Pattern Lab's names", () => {
  it("are the top folder, the one under it and the name", () => {
    expect(patternLabId("00-atoms/01-buttons/00-button")).toBe("00-atoms-01-buttons-00-button");
    expect(patternLabId("atoms/button")).toBe("atoms-button");
    expect(patternLabId("molecules/cards/deep/card")).toBe("molecules-cards-card");
  });

  it("forward each pattern, variant and folder, with and without order prefixes, and leave out a shared full id", async () => {
    const d = await buildDiscoveryMap(patterns());
    const { answer, pages, warnings } = patternLabAddresses(patterns(), d.discoveryMap, d.handleMap);
    expect(answer.names).toMatchObject({
      "00-atoms-01-buttons-00-button": "/00-atoms/01-buttons/00-button",
      "atoms-buttons-button": "/00-atoms/01-buttons/00-button",
      "atoms-button": "/00-atoms/01-buttons/00-button",
      "00-atoms-01-buttons-00-button-ghost": "/00-atoms/01-buttons/00-button#ghost",
      "atoms-button-ghost": "/00-atoms/01-buttons/00-button#ghost",
      "00-atoms-avatar-avatar": "/00-atoms/avatar",
      "atoms-avatar": "/00-atoms/avatar",
      "02-molecules-cards-card": "/02-molecules/cards/deep/card",
      "molecules-card": "/02-molecules/cards/deep/card",
      "viewall-00-atoms": "/00-atoms",
      "viewall-00-atoms-01-buttons": "/00-atoms/01-buttons",
      "viewall-00-atoms-avatar": "/00-atoms/avatar",
      "viewall-atoms": "/00-atoms",
      "viewall-atoms-buttons": "/00-atoms/01-buttons",
      "atoms-buttons": "/00-atoms/01-buttons",
      "all": "/",
    });
    // The shared full id is left out; each keeps its short name, which differ (atoms-button-wide, the component's,
    // wins the variant's dash form).
    expect(answer.names["00-atoms-01-buttons-00-button-wide"]).toBeUndefined();
    expect(pages.has("patterns/00-atoms-01-buttons-00-button-wide/00-atoms-01-buttons-00-button-wide.rendered.html")).toBe(false);
    expect(answer.names["atoms-button-wide"]).toBe("/00-atoms/01-buttons/00-button-wide");
    expect(warnings).toEqual([SHARED]);
    expect(pages.get("patterns/00-atoms-01-buttons-00-button/00-atoms-01-buttons-00-button.rendered.html"))
      .toEqual({ path: "patterns/00-atoms-01-buttons-00-button/00-atoms-01-buttons-00-button.rendered.html", href: "../../preview/00-atoms/01-buttons/00-button/", title: "00-button" });
    expect(pages.get("patterns/00-atoms-01-buttons-00-button-ghost/00-atoms-01-buttons-00-button-ghost.markup-only.html")?.href)
      .toBe("../../preview/00-atoms/01-buttons/00-button~ghost/");
    expect(pages.get("patterns/00-atoms-01-buttons/index.html")?.href).toBe("../../00-atoms/01-buttons/");
  });

  it("are on with compat, or when set, and off otherwise", () => {
    expect(patternLabAddressesOn({})).toBe(false);
    expect(patternLabAddressesOn({ compat: "pattern-lab-handlebars" })).toBe(true);
    expect(patternLabAddressesOn({ compat: "pattern-lab-handlebars", build: { patternLabAddresses: false } })).toBe(false);
    expect(patternLabAddressesOn({ build: { patternLabAddresses: true } })).toBe(true);
  });
});

describe("Pattern Lab's addresses in pd build and pd dev", () => {
  it("pd build writes the forwarding pages and the ?p= map, under the base path", async () => {
    const out = join(root, "out");
    const report = await buildStaticSite(config({ compat: "pattern-lab-handlebars" }), root, { outDir: out, basePath: "/ui/", pdVersion: "0.0.0-test", audit: false });
    const page = await readFile(join(out, "patterns/00-atoms-avatar/index.html"), "utf8");
    expect(page).toContain(`<meta http-equiv="refresh" content="0; url=../../00-atoms/avatar/">`);
    expect(page).toContain(`<meta name="robots" content="noindex">`);
    const rendered = await readFile(join(out, "patterns/00-atoms-avatar-avatar/00-atoms-avatar-avatar.rendered.html"), "utf8");
    expect(rendered).toContain(`url=../../preview/00-atoms/avatar/`);
    expect(await exists(join(out, "preview/00-atoms/avatar/index.html"))).toBe(true);
    const map = JSON.parse(await readFile(join(out, "api/pattern-lab.json"), "utf8")) as { names: Record<string, string> };
    expect(map.names["atoms-avatar"]).toBe("/00-atoms/avatar");
    expect(report.warnings).toContain(SHARED);
  }, 120_000);

  it("pd build writes none of it without compat or the setting", async () => {
    const out = join(root, "out-off");
    await buildStaticSite(config(), root, { outDir: out, pdVersion: "0.0.0-test", audit: false });
    expect(await exists(join(out, "patterns"))).toBe(false);
    expect(await exists(join(out, "api/pattern-lab.json"))).toBe(false);
  }, 120_000);

  it("pd dev answers the map and the pages, and 404 without the setting", async () => {
    for (const [build, status] of [[{ patternLabAddresses: true }, 200], [{}, 404]] as const) {
      const server = await startDevServer(config({ build }), root, { port: 0, wsPort: 0 });
      try {
        const base = `http://127.0.0.1:${server.port}`;
        const map = await fetch(`${base}${PD_ROUTES.patternLab}`);
        expect(map.status).toBe(status);
        if (status === 200) {
          expect(((await map.json()) as { names: Record<string, string> }).names["atoms-button"]).toBe("/00-atoms/01-buttons/00-button");
          const page = await fetch(`${base}/patterns/00-atoms/`);
          expect(page.status).toBe(200);
          expect(await page.text()).toContain("url=../../00-atoms/");
        }
      } finally { await server.close(); }
    }
  }, 120_000);
});
