// A schema field named like a registered helper that the template writes as a bare `{{id}}` (schema-helper-names.ts):
// that mustache calls the helper, never reads the field. Checked at any depth against every helper the render has,
// and reported by render() as a SCHEMA_INVALID warning on the component. A field read as an argument
// (`{{#if icon}}`, `{{icon icon}}`) or by a path (`{{this.id}}`) is read, and not reported.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { checkSchemaHelperNames, createRenderer, isHelperNameProblem } from "../src/index";
import { save } from "../../../test-support/save.js";

const said = (name: string) => `"${name}" is the name of a registered helper, so {{${name}}} in the template calls the helper, not this field: write {{this.${name}}}, or give the field another name`;
const check = (schema: unknown, helpers: string[], template: string) => checkSchemaHelperNames(schema, helpers, template).map(p => `${p.path}: ${p.message}`);

describe("checkSchemaHelperNames", () => {
  it("finds a field the template writes bare, at the top, inside an object, and inside a list's items", () => {
    expect(check({
      properties: {
        id: { type: "string" },
        meta: { type: "object", properties: { each: { type: "string" } } },
        rows: { type: "array", items: { type: "object", properties: { eq: { type: "boolean" }, label: { type: "string" } } } },
      },
    }, ["id", "each", "eq"], `<p id="{{id}}">{{#with meta}}{{each}}{{/with}}</p>{{#each rows}}{{eq}}{{/each}}`)).toEqual([
      `#/properties/id: ${said("id")}`,
      `#/properties/meta/properties/each: ${said("each")}`,
      `#/properties/rows/items/properties/eq: ${said("eq")}`,
    ]);
  });

  it("passes a field the template reads as an argument or by a path", () => {
    const schema = { properties: { icon: { type: "string" }, id: { type: "string" } } };
    expect(check(schema, ["icon", "id"], `{{#if icon}}{{icon icon}}{{/if}}<p id="{{this.id}}">{{../id}}</p>`)).toEqual([]);
  });

  it("passes fields no helper is named after, `anchor` among them", () => {
    expect(check({ properties: { anchor: { type: "string" }, title: { type: "string" } } }, ["id", "eq", "if"], `{{anchor}}{{title}}`)).toEqual([]);
  });

  it("passes a schema with no properties, what is not a schema, and a template that doesn't parse", () => {
    expect(check({ type: "object" }, ["id"], `{{id}}`)).toEqual([]);
    expect(check(null, ["id"], `{{id}}`)).toEqual([]);
    expect(check({ properties: { id: { type: "string" } } }, ["id"], `{{#if}}{{id}}`)).toEqual([]);
  });

  it("names its own problems, and no other message", () => {
    expect(isHelperNameProblem(said("id"))).toBe(true);
    expect(isHelperNameProblem(`"x-pd-thing" is not a schema extension Pattern Dump knows (x-pd-card, x-pd-component, x-pd-content, x-pd-example-height, x-pd-image)`)).toBe(false);
  });
});

describe("render() — every helper the render has", () => {
  let root = "";
  const schemaOf = (...names: string[]) => JSON.stringify({ properties: Object.fromEntries(names.map(n => [n, { type: "string" }])) });
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "pd-helper-names-"));
    for (const [rel, text] of Object.entries({
      // Pattern Dump's own (getId; eq, which the template doesn't write bare; id, which reads its field when bare,
      // #398), Handlebars' (log; lookup, not bare), a project helper (shout), a registrar's (stamp). Each bare call is
      // one that runs without arguments.
      "atoms/own/own.hbs": `<p id="{{id}}" class="{{getId}}">{{#if (eq title "T")}}{{title}}{{/if}}</p>\n`,
      "atoms/own/own.schema.json": schemaOf("id", "getId", "eq", "title"),
      "atoms/stock/stock.hbs": `<p>{{log}}{{lookup this "title"}}</p>\n`, "atoms/stock/stock.schema.json": schemaOf("log", "lookup", "title"),
      "atoms/project/project.hbs": `<p>{{shout}}{{stamp}}{{title}}</p>\n`, "atoms/project/project.schema.json": schemaOf("shout", "stamp", "title"),
      // The n8d case: `icon` only as an argument, `id` by a path.
      "atoms/args/args.hbs": `{{#if icon}}<i>{{icon icon}}</i>{{/if}}<p id="{{this.id}}">{{title}}</p>\n`,
      "atoms/args/args.schema.json": schemaOf("icon", "id", "title"),
    })) {
      await mkdir(dirname(join(root, rel)), { recursive: true });
      await save(join(root, rel), text);
    }
  });
  afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

  const problems = async (component: string) => {
    const { discoveryMap, handleMap } = await buildDiscoveryMap(root);
    const render = createRenderer({
      patternsDir: root, discoveryMap, handleMap,
      helpers: { shout: (s: unknown) => String(s).toUpperCase(), icon: (s: unknown) => `[${String(s)}]` },
      helperRegistrars: [(hb: unknown) => { (hb as { registerHelper(n: string, f: () => string): void }).registerHelper("stamp", () => "x"); }],
    });
    return (await render({ component, data: { title: "T" } })).meta?.diagnostics?.filter(d => d.kind === "SCHEMA_INVALID") ?? [];
  };

  it("reports Pattern Dump's helpers as a SCHEMA_INVALID warning, naming the schema file", async () => {
    expect(await problems("atoms/own")).toEqual([
      { kind: "SCHEMA_INVALID", severity: "warning", source: "schema", path: "#/properties/getId", message: said("getId"), location: { file: "atoms/own/own.schema.json" } },
    ]);
  });

  it("reports Handlebars' built-ins", async () => {
    expect((await problems("atoms/stock")).map(d => d.message)).toEqual([said("log")]);
  });

  it("reports the project's helpers, by option and by registrar", async () => {
    expect((await problems("atoms/project")).map(d => d.message)).toEqual([said("shout"), said("stamp")]);
  });

  it("reports nothing for fields read as arguments or by a path", async () => {
    expect(await problems("atoms/args")).toEqual([]);
  });
});
