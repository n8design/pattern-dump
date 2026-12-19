// An example's base layers (document-layers.ts, exampleBaseRoots) come from the style data: a root whose base declares
// a token the example reads is linked. A stylesheet's save patches that data and leaves it to be built again; the next
// preview builds it, and never reads it as missing, so it links the same base layers as before the save.
import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { Bench, closeAll } from "./watch-harness.js";
import { save } from "../../../test-support/save.js";
import { describeWithLinks as describe } from "../../../test-support/symlinks.js";

let tmp = "";
const PACKAGE: Record<string, string> = {
  "package.json": JSON.stringify({ name: "@acme/brand", version: "1.0.0", patternDump: { patterns: "patterns", styles: { dir: "styles", documentBase: ["base"] } } }),
  "styles/base/brand.scss": ":root { --brand: teal; }\n",
  "styles/atoms/logo.scss": ".logo { color: var(--brand); }\n",
  "patterns/atoms/logo/logo.hbs": `<b class="logo">logo</b>\n`,
};
const PROJECT: Record<string, string> = {
  "src/styles/atoms/tag.scss": ".tag { color: var(--brand); }\n",
  "src/patterns/atoms/tag/tag.hbs": `<span class="tag">tag</span>\n`,
};
const config = validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
  packages: ["@acme/brand"],
}), "example-base");

beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-example-base-")); });
afterAll(async () => { await closeAll(); await rm(tmp, { recursive: true, force: true }); });

describe("an example's base layers after a stylesheet is saved", () => {
  it("still link the package whose token the example reads", async () => {
    const root = join(tmp, "p");
    for (const [rel, text] of Object.entries(PROJECT)) { await mkdir(dirname(join(root, rel)), { recursive: true }); await save(join(root, rel), text); }
    for (const [rel, text] of Object.entries(PACKAGE)) { await mkdir(dirname(join(root, "vendor/brand", rel)), { recursive: true }); await save(join(root, "vendor/brand", rel), text); }
    await mkdir(join(root, "node_modules", "@acme"), { recursive: true });
    await symlink(join("..", "..", "vendor", "brand"), join(root, "node_modules", "@acme", "brand"));
    const b = new Bench(root, null);
    await b.start(config);
    const preview = async (): Promise<string> => (await fetch(`${b.origin}/preview/atoms/tag`)).text();
    expect(await preview()).toContain(`href="/_pd/base/@acme/brand.css`);
    await b.step(() => b.create("src/styles/atoms/tag.scss", ".tag { color: var(--brand); font-weight: 700; }\n"));
    expect(await preview()).toContain(`href="/_pd/base/@acme/brand.css`);
    await b.close();
  }, 60_000);
});
