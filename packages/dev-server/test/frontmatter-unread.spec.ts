// A component's .md front-matter key Pattern Dump doesn't read is dropped without a word today (#359). It is a note
// (info) at its line: on the component's Diagnostics tab in pd dev, and in pd audit's report outside the defect count;
// never a problem of pd build. A near miss names the likely key, a Pattern Lab key says where its information goes in
// Pattern Dump, and any other names the keys Pattern Dump reads. Only the project's own and a linked package's files,
// as with every .md problem.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { formatAudit } from "../src/audit-format.js";
import { runDiagnosticsAudit } from "../src/audit.js";
import { COMPONENT_MD_KEYS, mdProblems } from "../src/md-problems.js";
import { buildStaticSite, startDevServer } from "../src/index.js";
import { pdScratchDir } from "../src/scratch.js";
import type { ComponentDetailResponse } from "@pattern-dump/contracts";
import { save } from "../../../test-support/save.js";

let tmp = "";
let n = 0;
const roots: string[] = [];
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-fm-unread-")); });
afterAll(async () => {
  for (const r of roots) await rm(pdScratchDir(r), { recursive: true, force: true });
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

const config = (more: { packages?: string[] } = {}) => validateConfig(defineConfig({ sourceDir: "./src",
  patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./.out/workbench", ...more }), "test");

async function project(files: Record<string, string>): Promise<string> {
  const root = join(tmp, `p${n++}`);
  roots.push(root);
  for (const [rel, text] of Object.entries({ "src/styles/.keep": "", ...files })) await save(join(root, rel), text);
  return root;
}

const READS = COMPONENT_MD_KEYS.join(", ");
const MEDIA = "---\ntitle: Media\nstauts: stable\nmodifiers: --small\nmaintainer: design team\n---\n\nA media block.\n";

describe("mdProblems: a key Pattern Dump doesn't read", () => {
  it("is a note at its line: the likely key, Pattern Lab's, or the keys Pattern Dump reads", () => {
    expect(mdProblems(MEDIA, true).map(p => [p.kind, p.severity, p.line, p.message])).toEqual([
      ["FRONTMATTER_UNREAD", "info", 3, `"stauts" is not a key Pattern Dump reads: did you mean "status"?`],
      ["FRONTMATTER_UNREAD", "info", 4, `"modifiers" is Pattern Lab's, and Pattern Dump reads no such key: a modifier is a variant of `
        + "its own in Pattern Dump (<name>~<variant>.hbs), with its own .md"],
      ["FRONTMATTER_UNREAD", "info", 5, `"maintainer" is not a key Pattern Dump reads, so nothing shows it (it reads ${READS})`],
    ]);
  });

  it("says nothing of the keys Pattern Dump reads, Pattern Lab's state: and hidden: among them, nor of a folder's index.md", () => {
    const read = "---\ntitle: T\ndescription: D\nstatus: stable\ndeprecated-use: x\nvisibility: public\norder: 2\nkiosk: true\n"
      + "kiosk-section: S\nslug: t\nindex: false\npreview: full\nrequireScript: [a]\nrequireAssets: b\nseo:\n  title: T\n---\n";
    expect(mdProblems(read, true)).toEqual([]);
    expect(mdProblems("---\nstate: complete\nhidden: true\n---\n", true)).toEqual([]);
    expect(mdProblems("---\ntitle: Atoms\nowner: x\n---\n", false)).toEqual([]);
  });
});

describe("where the notes show", () => {
  it("pd dev: on the component's Diagnostics tab, as info, at the file and line", async () => {
    const root = await project({ "src/patterns/molecules/media/media.hbs": "<div>m</div>\n", "src/patterns/molecules/media/media.md": MEDIA });
    const server = await startDevServer(config(), root, { port: 0, live: false });
    try {
      const d = await (await fetch(`http://127.0.0.1:${server.port}/api/component/molecules/media`)).json() as ComponentDetailResponse;
      expect((d.diagnostics ?? []).filter(x => x.kind === "FRONTMATTER_UNREAD").map(x => [x.severity, x.location])).toEqual([
        ["info", { file: "src/patterns/molecules/media/media.md", line: 3 }],
        ["info", { file: "src/patterns/molecules/media/media.md", line: 4 }],
        ["info", { file: "src/patterns/molecules/media/media.md", line: 5 }],
      ]);
    } finally { await server.close(); }
  }, 60_000);

  it("pd audit: listed outside the defect count, in every format; pd build says nothing of them", async () => {
    const root = await project({ "src/patterns/molecules/media/media.hbs": "<div>m</div>\n", "src/patterns/molecules/media/media.md": MEDIA });
    const audit = await runDiagnosticsAudit(config(), root);
    expect(audit.unreadKeys.map(k => [k.file, k.line, k.key])).toEqual([
      ["src/patterns/molecules/media/media.md", 3, "stauts"],
      ["src/patterns/molecules/media/media.md", 4, "modifiers"],
      ["src/patterns/molecules/media/media.md", 5, "maintainer"],
    ]);
    expect(audit.graph.occurrences).toEqual([]);
    const md = formatAudit(audit.graph, "md", { unreadKeys: audit.unreadKeys });
    expect(md).toContain("## Front-matter keys Pattern Dump doesn't read (notes, not defects)");
    expect(md).toContain(`- \`src/patterns/molecules/media/media.md:3\` "stauts" is not a key Pattern Dump reads: did you mean "status"?`);
    const text = formatAudit(audit.graph, "text", { unreadKeys: audit.unreadKeys });
    expect(text).toContain(`  src/patterns/molecules/media/media.md:5: "maintainer" is not a key Pattern Dump reads`);
    const json = JSON.parse(formatAudit(audit.graph, "json", { unreadKeys: audit.unreadKeys })) as { totals: { defects: number }; unreadKeys: unknown[] };
    expect([json.totals.defects, json.unreadKeys.length]).toEqual([0, 3]);
    // Without any, no section at all.
    expect(formatAudit(audit.graph, "md", { unreadKeys: [] })).not.toContain("Front-matter keys");

    const report = await buildStaticSite(config(), root, { outDir: join(root, ".out", "workbench"), pdVersion: "0.0.0-test", audit: false });
    expect([...report.warnings, ...report.notes].filter(l => l.includes("stauts") || l.includes("modifiers"))).toEqual([]);
  }, 120_000);

  it("not for an installed package's .md: its author's to fix", async () => {
    const ui = "node_modules/@acme/ui";
    const root = await project({
      [`${ui}/package.json`]: JSON.stringify({ name: "@acme/ui", version: "1.0.0", patternDump: { patterns: "patterns" } }),
      [`${ui}/patterns/atoms/tag/tag.hbs`]: "<span>t</span>\n",
      [`${ui}/patterns/atoms/tag/tag.md`]: "---\ntitle: Tag\nmodifiers: --big\n---\n",
      "src/patterns/atoms/own/own.hbs": "<b>o</b>\n",
    });
    const audit = await runDiagnosticsAudit(config({ packages: ["@acme/ui"] }), root);
    expect(audit.unreadKeys).toEqual([]);
  }, 120_000);
});
