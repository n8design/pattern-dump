// A project helper named like a built-in (#412): the project's replaces it, as before, and each built-in is also
// `pd-<name>`, which the project can't take.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUILT_IN_HELPERS, createRenderer, replacedBuiltInHelpers } from "../src/index.js";
import { save } from "../../../test-support/save.js";

type Hb = { registerHelper(name: string, fn: (...args: unknown[]) => unknown): void };
const project = (hb: unknown): void => {
  const h = hb as Hb;
  h.registerHelper("getId", (name: unknown) => `project-${String(name)}`);
  h.registerHelper("ifCond", function (this: unknown, a: unknown, op: unknown, b: unknown, options: unknown) {
    const o = options as { fn(c: unknown): string; inverse(c: unknown): string };
    return op === "==" && a == b ? o.fn(this) : o.inverse(this);
  });
  h.registerHelper("pd-getId", () => "taken");
};
const other = (hb: unknown): void => { (hb as Hb).registerHelper("shout", (s: unknown) => String(s).toUpperCase()); };

let tmp = "";
beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-helper-clash-"));
  const files: Record<string, string> = {
    short: `<p id="{{getId 'x'}}">{{#ifCond 1 "=>" 1}}then{{else}}else{{/ifCond}}</p>`,
    namespaced: `<p id="{{pd-getId 'x'}}">{{#pd-ifCond 1 "==" 1}}then{{else}}else{{/pd-ifCond}}</p>`,
    typo: `{{#pd-ifCond 1 "=>" 1}}then{{/pd-ifCond}}`,
  };
  for (const [id, src] of Object.entries(files)) {
    await mkdir(join(tmp, "atoms", id), { recursive: true });
    await save(join(tmp, "atoms", id, `${id}.hbs`), src);
  }
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("a project helper named like a built-in", () => {
  it("replaces the short name, as before", async () => {
    const out = await createRenderer({ patternsDir: tmp, helperRegistrars: [project] })({ component: "atoms/short" });
    expect(out.html).toBe(`<p id="project-x">else</p>`);
  });

  it("leaves pd-<name> calling Pattern Dump's, even when the project registers that name", async () => {
    const out = await createRenderer({ patternsDir: tmp, helperRegistrars: [project] })({ component: "atoms/namespaced" });
    expect(out.html).toBe(`<p id="pd-atoms-namespaced-x">then</p>`);
    await expect(createRenderer({ patternsDir: tmp, helperRegistrars: [project] })({ component: "atoms/typo" }))
      .rejects.toThrow(`ifCond: unknown operator "=>"`);
  });

  it("is listed with the registrar that replaced it last", () => {
    expect(replacedBuiltInHelpers([other, project])).toEqual([{ name: "getId", by: 1 }, { name: "ifCond", by: 1 }]);
    expect(replacedBuiltInHelpers([project, other, project])).toEqual([{ name: "getId", by: 2 }, { name: "ifCond", by: 2 }]);
    expect(replacedBuiltInHelpers([other])).toEqual([]);
    expect(replacedBuiltInHelpers([() => { throw new Error("broken"); }])).toEqual([]);
  });

  it("covers every built-in", () => {
    const all = (hb: unknown): void => { for (const name of BUILT_IN_HELPERS) (hb as Hb).registerHelper(name, () => ""); };
    expect(replacedBuiltInHelpers([all]).map(r => r.name)).toEqual([...BUILT_IN_HELPERS]);
  });
});

describe("a helper in the renderer's own map of project helpers (options.helpers)", () => {
  it("replaces the short name too, and leaves pd-<name> calling Pattern Dump's", async () => {
    const r = createRenderer({ patternsDir: tmp, helpers: {
      getId: (name: unknown) => `map-${String(name)}`,
      ifCond: (...args: unknown[]) => (args[args.length - 1] as { inverse(c: unknown): string }).inverse({}),
      "pd-getId": () => "taken",
    } });
    expect((await r({ component: "atoms/namespaced" })).html).toBe(`<p id="pd-atoms-namespaced-x">then</p>`);
    await expect(r({ component: "atoms/typo" })).rejects.toThrow(`ifCond: unknown operator "=>"`);
    expect((await r({ component: "atoms/short" })).html).toBe(`<p id="map-x">else</p>`);
  });
});
