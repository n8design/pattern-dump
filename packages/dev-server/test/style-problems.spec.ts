// A stylesheet or theme that doesn't compile stops pd build before anything is written, naming each file and the
// compiler's first line (#422). Before, the build said one "[sass] error" line at its start, wrote the pages without
// that CSS, and exited 0, so a broken sass (or a broken file) looked like a finished site.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { save } from "../../../test-support/save.js";

let tmp = "";

async function write(root: string, rel: string, text: string): Promise<void> {
  await mkdir(dirname(join(root, rel)), { recursive: true });
  await save(join(root, rel), text);
}

const config = validateConfig(defineConfig({
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel" as const, dir: "./src/styles" },
  themes: { dir: "./src/themes", default: "light" },
}), "styles");

/** A project with one button; `broken` names what doesn't compile. */
async function project(name: string, broken: { card?: boolean; theme?: boolean }): Promise<string> {
  const root = join(tmp, name);
  await write(root, "src/patterns/atoms/button/button.hbs", `<button class="button">{{label}}</button>\n`);
  await write(root, "src/patterns/atoms/button/button.json", `{ "label": "Go" }\n`);
  await write(root, "src/styles/atoms/button.scss", `.button { color: red; }\n`);
  await write(root, "src/styles/atoms/card.scss", broken.card ? `.card { color: ; }\n` : `.card { color: blue; }\n`);
  await write(root, "src/themes/light.theme.scss", broken.theme ? `:root { color: $missing; }\n` : `:root { --color-text: black; }\n`);
  return root;
}

const lines = (e: Error | null): string[] => (e?.message ?? "").split("\n");
const build = (root: string, out: string): Promise<Error | null> =>
  buildStaticSite(config, root, { outDir: out, pdVersion: "0.0.0-test" }).then(() => null, (e: unknown) => e as Error);

beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-style-problems-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("pd build and a stylesheet that doesn't compile", () => {
  it("a component stylesheet: stops, names the file and the error, writes nothing", async () => {
    const root = await project("card", { card: true });
    const out = join(tmp, "card-out");
    const error = await build(root, out);
    expect(lines(error)).toEqual([
      "pd build: a stylesheet doesn't compile, so nothing was written:",
      expect.stringMatching(/^ {2}- src\/styles\/atoms\/card\.scss: Expected expression\.$/),
    ]);
    expect(existsSync(out)).toBe(false);
  });

  it("a theme too: both are listed", async () => {
    const root = await project("both", { card: true, theme: true });
    const out = join(tmp, "both-out");
    const error = await build(root, out);
    expect(lines(error)).toEqual([
      "pd build: 2 stylesheets don't compile, so nothing was written:",
      expect.stringMatching(/^ {2}- src\/styles\/atoms\/card\.scss: /),
      expect.stringMatching(/^ {2}- src\/themes\/light\.theme\.scss: Undefined variable\.$/),
    ]);
    expect(existsSync(out)).toBe(false);
  });

  it("every stylesheet compiles: the build writes the component's CSS", async () => {
    const root = await project("good", {});
    const out = join(tmp, "good-out");
    expect(await build(root, out)).toBeNull();
    expect(existsSync(join(out, "_pd/components/atoms/button.css"))).toBe(true);
  });
});
