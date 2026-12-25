// Pattern Lab's style modifier in an include, `{{> atoms-logo:c-logo-link__img }}` (#505), isn't read yet: a template
// that has one stops with a message naming its file and line, and the include written as Pattern Dump reads it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRenderer } from "../src/index.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
const file = async (path: string, text: string): Promise<void> => {
  await mkdir(join(tmp, path, ".."), { recursive: true });
  await save(join(tmp, path), text);
};

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-pl-modifier-"));
  await file("atoms/logo/logo.hbs", `<img class="logo {{ styleModifier }}" src="/logo.svg" alt="Logo">`);
  await file("molecules/logo-link/logo-link.hbs", `<a href="/">\n  {{> atoms-logo:c-logo-link__img }}\n</a>`);
  await file("molecules/buttons/buttons.hbs", `{{> atoms-logo:primary|large }}`);
  // The modifier is in the include, not in the page that includes it: the include's file is named.
  await file("organisms/header/header.hbs", `<header>{{> molecules-logo-link }}</header>`);
  await file("molecules/plain/plain.hbs", `{{> atoms-logo styleModifier="c-logo-link__img" }}`);
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

const render = (input: { component: string }) => createRenderer({ patternsDir: tmp })(input);

describe("Pattern Lab's style modifier", () => {
  it("stops, naming the file and line, with the include written for Pattern Dump", async () => {
    await expect(render({ component: "molecules/logo-link" })).rejects.toThrow(
      `molecules/logo-link/logo-link.hbs:2:3: {{> atoms-logo:c-logo-link__img }} is Pattern Lab's style modifier, which `
      + `Pattern Dump doesn't read: write {{> atoms-logo styleModifier="c-logo-link__img" }}, and the included template `
      + "prints it with {{ styleModifier }}");
  });

  it("several modifiers become one styleModifier", async () => {
    await expect(render({ component: "molecules/buttons" })).rejects.toThrow(`write {{> atoms-logo styleModifier="primary large" }}`);
  });

  it("in an include, the include's file is named", async () => {
    await expect(render({ component: "organisms/header" })).rejects.toThrow("molecules/logo-link/logo-link.hbs:2:3: ");
  });

  it("the styleModifier argument renders", async () => {
    expect((await render({ component: "molecules/plain" })).html).toBe(`<img class="logo c-logo-link__img" src="/logo.svg" alt="Logo">`);
  });
});
