// A schema field named like a registered helper (`getId`) that the template writes bare is never shown: besides the
// component's diagnostic, pd dev warns in the terminal, once per field for the server, and pd audit re-audits a
// component when its schema changes (the schema is part of the hash its cached verdict is kept under).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { startDevServer, type DevServer } from "@pattern-dump/dev-server";
import { auditInputs, componentContentHash } from "../src/diagnostics.js";
import { buildCompositionRegistry } from "../src/composition.js";
import { save } from "../../../test-support/save.js";

let root = "";
let server: DevServer;
const SCHEMA = "src/patterns/atoms/badge/badge.schema.json";
const schema = (fields: string[]) => JSON.stringify({ properties: Object.fromEntries(fields.map(f => [f, { type: "string" }])) });

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-helper-names-"));
  await save(join(root, "src/patterns/atoms/badge/badge.hbs"), `<span class="badge {{getId}}">{{label}}</span>\n`);
  await save(join(root, SCHEMA), schema(["label", "getId"]));
});
afterAll(async () => {
  await server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});
afterEach(() => { vi.restoreAllMocks(); });

describe("a schema field named like a helper", () => {
  it("is a warning in pd dev's terminal, once per field however often the component renders", async () => {
    const errors = vi.spyOn(console, "warn").mockImplementation(() => {});
    server = await startDevServer(validateConfig(defineConfig({ outDir: "./dist" }), "test"), root, { port: 0, live: false });
    for (let i = 0; i < 3; i++) expect((await fetch(`http://127.0.0.1:${server.port}/api/component/atoms/badge`)).status).toBe(200);
    const said = errors.mock.calls.map(c => String(c[0])).filter(l => l.includes("registered helper"));
    expect(said).toEqual([`[components] warning: ${SCHEMA} (#/properties/getId): "getId" is the name of a registered helper, `
      + "so {{getId}} in the template calls the helper, not this field: write {{this.getId}}, or give the field another name"]);
  });

  it("changes the component's audit hash when only its schema changes", async () => {
    const hash = async () => {
      const patterns = join(root, "src/patterns");
      const d = await buildDiscoveryMap(patterns);
      return componentContentHash("atoms/badge", await auditInputs({
        discoveryMap: d.discoveryMap, handleMap: d.handleMap, composition: await buildCompositionRegistry(patterns, d.handleMap, d.discoveryMap), globalData: undefined,
      }));
    };
    const before = await hash();
    await save(join(root, SCHEMA), schema(["label"]));
    expect(await hash()).not.toBe(before);
  });
});
