// Component pages when the site's skin and the design system are different roots, htwoo.io's shape: the design
// system is the project (its own base layer, two themes switched by stylesheet), the skin a pattern package with
// its own base layer and theme. pd build, read off the written files.
import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { validateConfig } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { save } from "../../../test-support/save.js";
import { describeWithLinks as describe } from "../../../test-support/symlinks.js";

let root = "";
const md = (fm: Record<string, string>, body = ""): string =>
  `---\n${Object.entries(fm).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n${body}`;
const LAYOUT_SCHEMA = (page: string[] = []): string => JSON.stringify({
  type: "object", required: ["title"],
  properties: { title: { type: "string" }, description: { type: "string" }, ...(page.length ? { page: { type: "object", properties: Object.fromEntries(page.map(k => [k, {}])) } } : {}) },
});

/** The design system: the project. Its ground follows its themes. */
const PROJECT: Record<string, string> = {
  // A regular page that places a component of the design system's in itself.
  "pages/index.md": md({ title: "Home" }, "The home page.\n\n<pd-atoms-button label=\"Go\"></pd-atoms-button>\n"),
  // A regular page with prose only: no component of any design system's.
  "pages/about.md": md({ title: "About" }, "Prose only.\n"),
  // A regular page that places a component whose stylesheet reads a token of another package's base.
  "pages/tags.md": md({ title: "Tags" }, "<pd-atoms-tag></pd-atoms-tag>\n"),
  // Bare elements too, unlayered, as hTWOo's base sets them (p, with a size): on a regular page the skin's own `p` must
  // still win, and where the page has no component of the design system's, its base never reaches the page at all.
  // It declares a token whose name the skin's base declares too (--shared), which the skin's layout reads.
  "src/styles/base/ground.scss": `:root { --shared: navy; } body { background: var(--ds-ground); color: var(--ds-text); } p { margin: 0.5em 0; font-size: 0.75rem; }`,
  // It reads a token whose name the skin's base declares too: the skin's base still never reaches its example.
  "src/styles/atoms/button.scss": `.button { color: var(--ds-text); border-color: var(--site-ink); }`,
  // A component of the project's that reads a token another package's base declares, and includes nothing of it.
  "src/styles/atoms/tag.scss": `.tag { color: var(--brand); }`,
  "src/patterns/atoms/tag/tag.hbs": `<span class="tag">tag</span>`,
  "src/patterns/atoms/tag/tag.schema.json": JSON.stringify({ type: "object", properties: {} }),
  "themes/blue.theme.scss": `:root { --ds-ground: white; --ds-text: navy; }`,
  "themes/night.theme.scss": `:root { --ds-ground: black; --ds-text: white; color-scheme: dark; }`,
  "src/patterns/atoms/button/button.hbs": `<button class="button" type="button">{{label}}</button>`,
  "src/patterns/atoms/button/button.json": `{ "label": "Save" }`,
  "src/patterns/atoms/button/button.schema.json": JSON.stringify({ type: "object", properties: { label: { type: "string" } } }),
  "src/patterns/atoms/button/button.md": md({ title: "Button", kiosk: "true" }, "Triggers an action.\n"),
};

/** The site's skin: a pattern package with the layouts, its own base layer and its own theme. */
const SKIN: Record<string, string> = {
  "package.json": JSON.stringify({ name: "@acme/skin", version: "1.0.0", patternDump: {
    patterns: "patterns", styles: { dir: "styles", documentBase: ["document"] },
    themes: { dir: "themes", default: "site", switch: "attribute" },
  } }),
  // The skin sets the text's size on body alone, by inheritance, as htwoo.io's skin does.
  "styles/document/site.scss": `:root { --site-ink: #222; --shared: #222; } body { font-family: SkinFont, sans-serif; font-size: 1.125rem; background: radial-gradient(white, silver); } p { margin: 1.5em 0; }`,
  // A component of the skin's own, which reads the skin's token.
  "styles/components/note.scss": `.note { color: var(--site-ink); }`,
  "patterns/components/note/note.hbs": `<p class="note">note</p>`,
  // The skin's layout reads a token its own base declares, and so does the design system's base (review finding 1).
  "styles/layouts/page.scss": `.site-main { margin: 0 auto; color: var(--shared); }`,
  "themes/site.theme.scss": `:root { color-scheme: light; }`,
  "patterns/layouts/page/page.hbs": `<main class="site-main"><h1>{{title}}</h1>{{{body}}}</main>`,
  "patterns/layouts/page/page.schema.json": LAYOUT_SCHEMA(),
  "patterns/layouts/component/component.hbs": `<main class="site-main">{{{body}}}</main>`,
  "patterns/layouts/component/component.schema.json": LAYOUT_SCHEMA(["components"]),
  "patterns/layouts/components/components.hbs": `<main class="site-main">{{{body}}}</main>`,
  "patterns/layouts/components/components.schema.json": LAYOUT_SCHEMA(),
};

/** Another design-system package, with a component and a base layer that declares a token. */
const BRAND: Record<string, string> = {
  "package.json": JSON.stringify({ name: "@acme/brand", version: "1.0.0", patternDump: { patterns: "patterns", styles: { dir: "styles", documentBase: ["base"] } } }),
  "styles/base/brand.scss": `:root { --brand: teal; }`,
  "styles/atoms/logo.scss": `.logo { color: var(--brand); }`,
  "patterns/atoms/logo/logo.hbs": `<b class="logo">logo</b>`,
};

/** A package of base styles only (resets), with no components: its base reaches every document. */
const RESET: Record<string, string> = {
  "package.json": JSON.stringify({ name: "@acme/reset", version: "1.0.0", patternDump: { styles: { dir: "styles", documentBase: ["base"] } } }),
  "styles/base/reset.scss": `body { margin: 0; }`,
};

const CONFIG = {
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
  documentBase: ["base"],
  packages: ["@acme/skin", "@acme/brand", "@acme/reset"],
  themes: { dir: "./themes", default: "blue", switch: "stylesheet" },
  site: { pagesDir: "./pages", outDir: "./site", workbenchUrl: "https://workbench.example.test/", kiosk: { path: "/components/" } },
};

const site = (rel: string): string => join(root, "site", rel);
const exists = (path: string): Promise<boolean> => stat(path).then(() => true, () => false);
/** The stylesheets a written document links, as site paths without their stamp. */
const links = (html: string): string[] =>
  [...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map(m => m[1]!);
/** The base-layer stylesheets a written document links, and what they hold together. */
async function bases(html: string): Promise<{ hrefs: string[]; css: string }> {
  const hrefs = links(html).filter(h => h.startsWith("/_pd/base"));
  const css = (await Promise.all(hrefs.map(h => readFile(site(h.slice(1)), "utf8")))).join("\n");
  return { hrefs, css };
}

beforeAll(async () => {
  root = join(await mkdtemp(join(tmpdir(), "pd-kiosk-roots-")), "project");
  for (const [rel, text] of Object.entries(PROJECT)) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  for (const [rel, text] of Object.entries(SKIN)) {
    await mkdir(dirname(join(root, "vendor/skin", rel)), { recursive: true });
    await save(join(root, "vendor/skin", rel), text);
  }
  for (const [rel, text] of Object.entries(BRAND)) {
    await mkdir(dirname(join(root, "vendor/brand", rel)), { recursive: true });
    await save(join(root, "vendor/brand", rel), text);
  }
  for (const [rel, text] of Object.entries(RESET)) {
    await mkdir(dirname(join(root, "vendor/reset", rel)), { recursive: true });
    await save(join(root, "vendor/reset", rel), text);
  }
  for (const name of ["skin", "brand", "reset"]) {
    const installed = join(root, "node_modules", "@acme", name);
    await mkdir(dirname(installed), { recursive: true });
    await symlink(join("..", "..", "vendor", name), installed);
  }
  await buildStaticSite(validateConfig(CONFIG, "kiosk-roots"), root, { outDir: join(dirname(root), "wb"), pdVersion: "0.0.0-test", audit: false });
}, 180_000);
afterAll(async () => { if (root) await rm(dirname(root), { recursive: true, force: true }); });

describe("component pages with the skin and the design system in different roots", () => {
  it("writes every theme the examples' control offers, not only the default", async () => {
    expect(await exists(site("_pd/themes/blue.css"))).toBe(true);
    expect(await exists(site("_pd/themes/night.css"))).toBe(true);
    expect(await readFile(site("_pd/themes/night.css"), "utf8")).toContain("--ds-ground: black");
  });

  it("gives an example the design system's base layer only, never the skin's", async () => {
    const { hrefs, css } = await bases(await readFile(site("preview/atoms/button/index.html"), "utf8"));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(css).toContain("var(--ds-ground)");
    expect(css).not.toContain("SkinFont");
  });

  it("gives an example the base of a package whose token it reads, never the skin's, even for a token name the skin declares", async () => {
    const wb = (rel: string): Promise<string> => readFile(join(dirname(root), "wb", rel), "utf8");
    const baseLinks = (html: string): string[] => links(html).filter(h => h.startsWith("/_pd/base"));
    expect(baseLinks(await wb("preview/atoms/tag/index.html"))).toEqual(["/_pd/base/@acme/reset.css", "/_pd/base/@acme/brand.css", "/_pd/base.css"]);
    expect(baseLinks(await wb("preview/atoms/button/index.html"))).toEqual(["/_pd/base/@acme/reset.css", "/_pd/base.css"]);
    // A component of the skin's own keeps the skin's base and its tokens.
    expect(baseLinks(await wb("preview/components/note/index.html"))).toEqual(["/_pd/base/@acme/reset.css", "/_pd/base/@acme/skin.css"]);
  });

  it("gives a component page the skin's base layer only, never the design system's", async () => {
    for (const route of ["components/button/index.html", "components/index.html"]) {
      const { hrefs, css } = await bases(await readFile(site(route), "utf8"));
      expect(hrefs.length, route).toBeGreaterThan(0);
      expect(css, route).toContain("SkinFont");
      expect(css, route).not.toContain("var(--ds-ground)");
    }
  });

  it("gives a regular page with no design-system component no design system's base: its `p` size never meets the skin's inherited one", async () => {
    const { hrefs, css } = await bases(await readFile(site("about/index.html"), "utf8"));
    // Its layout reads --shared, which the design system's base declares as well as the skin's: the skin's provides it.
    expect(hrefs).toEqual(["/_pd/base/@acme/reset.css", "/_pd/base/@acme/skin.css"]);
    // The skin sizes text on body alone; a design system's element rule on `p` would beat that inherited value in any
    // order, so it must not be linked at all.
    expect(css).toContain("font-size: 1.125rem");
    expect(css).not.toContain("font-size: 0.75rem");
    expect(css).not.toContain("var(--ds-ground)");
  });

  it("gives a regular page that renders a design-system component that source's base and its token roots, the skin's last", async () => {
    const { hrefs, css } = await bases(await readFile(site("index.html"), "utf8"));
    // The button is the project's and reads no token of @acme/brand's: brand's base stays off this page.
    expect(hrefs).toEqual(["/_pd/base/@acme/reset.css", "/_pd/base.css", "/_pd/base/@acme/skin.css"]);
    // Both unlayered, one specificity: the rule linked last is the one the page gets.
    const pRules = [...css.matchAll(/(?:^|[}\s])p\s*\{([^}]*)\}/g)].map(m => m[1]!.replace(/\s+/g, " ").trim());
    expect(pRules.at(-1)).toBe("margin: 1.5em 0;");
    expect(css).not.toMatch(/@layer/);
    // The tag reads --brand, which @acme/brand's base declares: that base comes with it.
    expect((await bases(await readFile(site("tags/index.html"), "utf8"))).hrefs)
      .toEqual(["/_pd/base/@acme/reset.css", "/_pd/base/@acme/brand.css", "/_pd/base.css", "/_pd/base/@acme/skin.css"]);
  });

  it("gives every document the base of a source without components", async () => {
    const wb = (rel: string): Promise<string> => readFile(join(dirname(root), "wb", rel), "utf8");
    for (const html of [
      await readFile(site("index.html"), "utf8"), await readFile(site("about/index.html"), "utf8"),
      await readFile(site("components/button/index.html"), "utf8"), await readFile(site("components/index.html"), "utf8"),
      await wb("preview/atoms/button/index.html"), await wb("preview/components/note/index.html"),
    ]) expect(links(html)).toContain("/_pd/base/@acme/reset.css");
  });

  it("writes each package's base layer into the workbench's snapshot as well", async () => {
    const wb = join(dirname(root), "wb");
    const preview = await readFile(join(wb, "preview/layouts/page/index.html"), "utf8");
    expect(preview).toContain(`href="/_pd/base/@acme/skin.css`);
    expect(await readFile(join(wb, "_pd/base/@acme/skin.css"), "utf8")).toContain("SkinFont");
  });

  it("offers the design system's themes for the examples, never the skin's", async () => {
    const html = await readFile(site("components/button/index.html"), "utf8");
    const control = html.match(/<fieldset class="component-theme"[\s\S]*?<\/fieldset>/)?.[0] ?? "";
    expect(control).toContain(`value="blue"`);
    expect(control).toContain(`value="night"`);
    expect(control).not.toContain(`value="site"`);
  });
});
