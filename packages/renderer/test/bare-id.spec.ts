// A bare `{{id}}` reads the context's `id` field (#398): Handlebars calls a helper before it reads a field of the same
// name, so without this a field called `id` could never show. `{{id "name"}}` still mints an id. A bare `{{id}}` whose
// context has no `id` field gives what it always gave ("…-object-object") and is reported as a BARE_ID warning. A field
// called `id` is then no longer reported as shadowed, by the schema check or the data check.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { createRenderer } from "../src/index";
import { save } from "../../../test-support/save.js";

let root = "";
const schema = JSON.stringify({ properties: { id: { type: "string" }, title: { type: "string" }, cards: { type: "array", items: { type: "object", properties: { id: { type: "string" } } } } } });
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-bare-id-"));
  for (const [rel, text] of Object.entries({
    "atoms/card/card.hbs": `<article id="{{id}}"><h2 id="{{id "heading"}}">{{title}}</h2></article>\n`,
    "atoms/card/card.schema.json": schema,
    "atoms/list/list.hbs": `<ul>{{#each cards}}<li id="{{id}}"></li>{{/each}}</ul>\n`,
    "atoms/list/list.schema.json": schema,
    "atoms/bare/bare.hbs": `<p>{{title}}</p>\n<p id="{{id}}"></p>\n`,
  })) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
});
afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

const render = async (component: string, data: Record<string, unknown>) => {
  const { discoveryMap, handleMap } = await buildDiscoveryMap(root);
  const r = await createRenderer({ patternsDir: root, discoveryMap, handleMap })({ component, data });
  return { html: r.html, diagnostics: r.meta?.diagnostics ?? [] };
};

describe("a bare {{id}}", () => {
  it("reads the data's id field, escaped; {{id \"heading\"}} still mints an id", async () => {
    const { html, diagnostics } = await render("atoms/card", { id: `c1"x`, title: "Card" });
    expect(html).toContain(`<article id="c1&quot;x">`);
    expect(html).toContain(`<h2 id="pd-atoms-card-heading">`);
    expect(diagnostics.filter(d => ["BARE_ID", "HELPER_SHADOW", "SCHEMA_INVALID"].includes(d.kind))).toEqual([]);
  });

  it("reads each item's id inside {{#each}}", async () => {
    const { html, diagnostics } = await render("atoms/list", { cards: [{ id: "a" }, { id: "b" }] });
    expect(html).toContain(`<li id="a"></li><li id="b"></li>`);
    expect(diagnostics.filter(d => ["BARE_ID", "HELPER_SHADOW", "SCHEMA_INVALID"].includes(d.kind))).toEqual([]);
  });

  it("without an id field: what it gave before, and a BARE_ID warning at its line", async () => {
    const { html, diagnostics } = await render("atoms/bare", { title: "T" });
    expect(html).toContain(`<p id="pd-atoms-bare--object-object-"></p>`);
    expect(diagnostics.filter(d => d.kind === "BARE_ID")).toEqual([{
      kind: "BARE_ID", severity: "warning", source: "render",
      message: `{{id}} has no name and its data has no "id" field, so it gives "…-object-object": write {{id "name"}} for an id of its own, or give the data an "id" field`,
      location: { file: "atoms/bare/bare.hbs", line: 2, column: 8 },
    }]);
  });
});
