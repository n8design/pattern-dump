// Component pages (site.kiosk), as pd build writes them: on a small project of their own, with minimal layouts, a
// documented button with variants, a deprecated badge, a removed component, a private one, Pattern Lab's hidden one, a
// card that includes the button, and a full-width template. Read off the written files.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { validateConfig } from "@pattern-dump/config";
import { buildStaticSite } from "@pattern-dump/dev-server";
import { save } from "../../../test-support/save.js";

let root = "";
const md = (fm: Record<string, string>, body = ""): string =>
  `---\n${Object.entries(fm).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n${body}`;

const LAYOUT_SCHEMA = (page: string[] = []): string => JSON.stringify({
  type: "object", required: ["title"],
  properties: { title: { type: "string" }, description: { type: "string" }, ...(page.length ? { page: { type: "object", properties: Object.fromEntries(page.map(k => [k, {}])) } } : {}) },
});

const FILES: Record<string, string> = {
  "pages/index.md": md({ title: "Home" }, "The home page.\n"),
  "src/patterns/layouts/page/page.hbs": `<main><h1>{{title}}</h1>{{{body}}}</main>`,
  "src/patterns/layouts/page/page.schema.json": LAYOUT_SCHEMA(),
  "src/patterns/layouts/component/component.hbs":
    `<nav aria-label="Components"><ul>{{#each page.components}}<li><a href="{{route}}">{{title}}</a><ul>{{#each components}}`
    + `<li><a href="{{route}}" data-status="{{status}}"{{#if current}} aria-current="page"{{/if}}>{{title}}</a></li>{{/each}}</ul></li>{{/each}}</ul></nav>`
    + `<ul class="skin-themes">{{#each page.themes}}<li data-default="{{default}}">{{name}}:{{#each swatch}} {{this}}{{/each}}</li>{{/each}}</ul>`
    + `<main>{{{body}}}</main>`,
  "src/patterns/layouts/component/component.schema.json": LAYOUT_SCHEMA(["components", "themes"]),
  "src/patterns/layouts/components/components.hbs": `<main>{{{body}}}</main>`,
  "src/patterns/layouts/components/components.schema.json": LAYOUT_SCHEMA(),
  "themes/light.theme.scss": `[data-theme="light"] { --color-text: black; --bodyBackground: #fff; }`,
  "themes/dark.theme.scss": `[data-theme="dark"] { --color-text: white; --bodyBackground: #111; }`,
  "src/styles/atoms/button.scss": `.button { color: var(--color-text); padding: var(--button-pad, 1rem); }`,

  "src/patterns/atoms/index.md": md({ title: "Atoms", kiosk: "true" }),
  "src/patterns/atoms/button/button.hbs": `<button class="button button--{{variant}}" type="button">{{label}}</button>`,
  "src/patterns/atoms/button/button.json": `{ "label": "Save", "variant": "primary" }`,
  "src/patterns/atoms/button/button.schema.json": JSON.stringify({
    type: "object", required: ["label"],
    properties: {
      label: { type: "string", description: "The visible text" },
      variant: { type: "string", enum: ["primary", "secondary"], default: "primary" },
      icon: { type: "object", properties: { name: { type: "string" } } },
    },
  }),
  "src/patterns/atoms/button/button.md": md({ title: "Button", status: "stable" },
    "Triggers an action.\n\n## When to use\n\n- For an action.\n\n## When not to use\n\n- To go somewhere: use a link.\n\n"
    + "## Do\n\n- Name the action.\n\n## Don't\n\n- Write \"Click here\".\n\n## Accessibility\n\n- The label is its name.\n\n## History\n\nOlder than the card.\n"),
  "src/patterns/atoms/button/button~secondary.json": `{ "label": "Cancel", "variant": "secondary" }`,
  "src/patterns/atoms/button/button~secondary.md": md({ title: "Secondary", status: "draft" }, "For the second action of a form.\n"),
  "src/patterns/atoms/button/button~icon.hbs": `<button class="button button--icon" type="button" aria-label="{{label}}">i</button>`,
  "src/patterns/atoms/badge/badge.hbs": `<span class="badge">{{text}}</span>`,
  "src/patterns/atoms/badge/badge.json": `{ "text": "New" }`,
  "src/patterns/atoms/badge/badge.md": md({ title: "Badge", status: "deprecated", "deprecated-use": "atoms/button" }, "A small label.\n"),
  // A draft, said so in its .md (#289).
  "src/patterns/atoms/tag/tag.hbs": `<span class="tag">t</span>`,
  "src/patterns/atoms/tag/tag.md": md({ title: "Tag", status: "draft" }, "A word that sorts.\n"),
  "src/patterns/atoms/gone/gone.hbs": `<i class="gone">gone</i>`,
  "src/patterns/atoms/gone/gone.md": md({ title: "Gone", status: "removed", "deprecated-use": "atoms/badge" }),
  "src/patterns/atoms/secret/secret.hbs": `<i class="secret">s</i>`,
  "src/patterns/atoms/secret/secret.md": md({ visibility: "private" }),
  "src/patterns/atoms/legacy/legacy.hbs": `<i class="legacy">l</i>`,
  "src/patterns/atoms/legacy/legacy.md": md({ hidden: "true" }),
  "src/patterns/molecules/index.md": md({ kiosk: "true" }),
  "src/patterns/molecules/card/card.hbs": `<article class="card card-{{modifier}}"><h2 class="card-title">{{title}}</h2>{{#if action}}{{> atoms-button label=action }}{{/if}}</article>`,
  "src/patterns/molecules/card/card.json": `{ "title": "A card", "action": "Open" }`,
  "src/patterns/molecules/note/note.hbs": `<p class="note">{{text}}</p>`,
  "src/patterns/molecules/note/note~alert.json": `{ "text": "Careful" }`,
  // A variant with no .md, its name two words; one whose title is not its name (#288).
  "src/patterns/molecules/note/note~icon-only.json": `{ "text": "i" }`,
  "src/patterns/molecules/note/note~with_icon.json": `{ "text": "w" }`,
  "src/patterns/molecules/note/note~fine.json": `{ "text": "Small" }`,
  "src/patterns/molecules/note/note~fine.md": md({ title: "Small print" }, "For terms.\n"),
  "src/patterns/molecules/plain/plain.hbs": `<p class="plain">plain</p>`,
  "src/patterns/molecules/plain/plain.md": md({ kiosk: "false" }),
  "src/patterns/templates/shell/shell.hbs": `<div class="shell">shell</div>`,
  // A dialog: closed unless its data opens it.
  "src/patterns/molecules/sheet/sheet.hbs": `<dialog class="sheet"{{#if open}} open{{/if}}><p>{{text}}</p></dialog>`,
  "src/patterns/molecules/sheet/sheet.json": `{ "text": "Hello" }`,
  "src/patterns/molecules/sheet/sheet~open.json": `{ "text": "Hello", "open": true }`,
};

const CONFIG = {
  sourceDir: "./src", patternsDir: "./src/patterns", outDir: "./dist",
  styles: { strategy: "parallel", dir: "./src/styles" },
  themes: { dir: "./themes", default: "light" },
  site: {
    pagesDir: "./pages", outDir: "./site", url: "https://kiosk.example.test/", workbenchUrl: "https://workbench.example.test/",
    kiosk: { path: "/components/", sections: [{ title: "Basics", folders: ["atoms"] }, { title: "Patterns", folders: ["molecules"], components: ["templates/shell"] }],
      components: ["templates/shell"] },
  },
};

const out = (route: string): Promise<string> => readFile(join(root, "site", route, "index.html"), "utf8");
const exists = (path: string): Promise<boolean> => stat(path).then(() => true, () => false);

/** The build's notes, for what it says once about the pages (decision 19). */
let notes: string[] = [];
async function build(): Promise<void> {
  ({ notes } = await buildStaticSite(validateConfig(CONFIG, "kiosk-build"), root, { outDir: join(dirname(root), "wb"), pdVersion: "0.0.0-test", audit: false }));
}

beforeAll(async () => {
  root = join(await mkdtemp(join(tmpdir(), "pd-kiosk-build-")), "project");
  for (const [rel, text] of Object.entries(FILES)) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  await build();
}, 180_000);
afterAll(async () => { if (root) await rm(dirname(root), { recursive: true, force: true }); });

describe("component pages in pd build", () => {
  it("writes the overview, by section, with the coverage line", async () => {
    const html = await out("components");
    expect(html).toContain(`<h1>Components</h1>`);
    // gone.md is front matter only: no text of its own.
    expect(html).toMatch(/8 components have a page: 1 documented, 3 with a text of their own, 1 with a schema\. 2 of 7 variants have a text of their own\./);
    const order = ["Basics", "Patterns"].map(t => html.indexOf(`>${t}</h2>`));
    expect(order.every(i => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // A description falls back to the lead's first sentence.
    expect(html).toContain(`Triggers an action.`);
  });

  it("the overview and the build count the same documentation: the model's parts, not a .md (#329)", async () => {
    const html = await out("components");
    const documented = Number(/: (\d+) documented,/.exec(html)?.[1]);
    const note = notes.find(n => n.includes("no documentation yet"));
    const undocumented = Number(/(\d+) component pages? (?:has|have) no documentation yet/.exec(note ?? "")?.[1] ?? 0);
    expect(documented + undocumented).toBe(8);
    // And the same as the pages say: every page the overview links to, the ones without the "No documentation yet" notice.
    const routes = [...html.matchAll(/<li><a href="\/components\/([^"]+)\/"/g)].map(m => m[1]!);
    expect(routes).toHaveLength(8);
    let withoutNotice = 0;
    for (const r of routes) if (!(await out(`components/${r}`)).includes("component-notice-missing")) withoutNotice++;
    expect(documented).toBe(1);
    expect(withoutNotice).toBe(documented);
    expect(html).not.toContain("with documentation");
  });

  it("curates by folder, by the config's list, and never a private, hidden or opted-out component", async () => {
    for (const r of ["button", "badge", "gone", "card", "shell"]) expect(await exists(join(root, "site/components", r, "index.html")), r).toBe(true);
    for (const r of ["secret", "legacy", "plain"]) expect(await exists(join(root, "site/components", r)), r).toBe(false);
  });

  it("writes one structure: h1 with its status, the default example, the lead, contents, then the sections in order", async () => {
    const html = await out("components/button");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1>Button<\/h1><p class="component-status"><span class="component-visually-hidden">Status: <\/span>Stable<\/p>/);
    expect(html).toContain(`<iframe src="/preview/atoms/button/" title="Button, default"`);
    const at = (s: string): number => html.indexOf(s);
    expect(at(`class="component-intro"`)).toBeLessThan(at(`class="component-toc"`));
    expect(at(`class="component-toc"`)).toBeLessThan(at(`class="component-body"`));
    const h2 = [...html.matchAll(/<h2 id="[^"]+">([^<]+)<\/h2>/g)].map(m => m[1]);
    expect(h2).toEqual(["When to use", "Do's and don'ts", "Accessibility", "History", "Variants", "Anatomy", "Adjust with", "Data", "Built from and used in"]);
    // The contents list every h2 with its h3s beneath it, in the page's order.
    const toc = html.slice(at(`class="component-toc"`), at(`class="component-body"`));
    expect(toc.indexOf(">Anatomy<")).toBeLessThan(toc.indexOf(">Structure<"));
    expect(toc.indexOf(">Variants<")).toBeLessThan(toc.indexOf(">Secondary<"));
    // No notice: the hand-written part is complete.
    expect(html).not.toContain(`component-notice`);
  });

  it("shows each variant with its own text and status, or the fallback, live", async () => {
    const html = await out("components/button");
    expect(html).toMatch(/<h3 id="secondary">Secondary<\/h3><p class="component-status">.*?Draft<\/p><p>For the second action of a form\.<\/p>/s);
    // No .md: its name by the label rule (#288), the anchor as before.
    expect(html).toMatch(/<h3 id="icon">Icon<\/h3><p class="component-fallback">No text of its own yet\.<\/p><figure class="component-example"><iframe src="\/preview\/atoms\/button~icon\/"/);
  });

  it("derives the anatomy, the styles, the properties and the data from the code", async () => {
    const html = await out("components/button");
    expect(html).toContain(`Root class <code class="component-anatomy-class">.button</code>`);
    expect(html).toContain(`<code class="component-anatomy-class">.button--{{variant}}</code> <span class="component-anatomy-note">(dynamic)</span>`);
    expect(html).toContain(`<dt><code>--button-pad</code></dt><dd>Default <code>1rem</code>.</dd>`);
    expect(html).toMatch(/Custom properties it reads<\/dt><dd><code>--color-text<\/code><\/dd>/);
    expect(html).toContain(`from <code>button.schema.json</code>`);
    expect(html).toMatch(/<code>icon\.name<\/code>/);
    expect(html).toContain(`One of <code>"primary"</code>, <code>"secondary"</code>.`);
    const card = await out("components/card");
    // No schema: the sample data. The included button by its root class, linked to its page.
    expect(card).toContain(`No schema. Sample data from <code>card.json</code>.`);
    // Data only a variant has: the caption names no data file of the base's.
    expect(await out("components/note")).toContain(`No schema. Sample data from its variants' data files.`);
    expect(card).toMatch(/<li class="component-anatomy-include"><code class="component-anatomy-class">\.button<\/code> <a href="\/components\/button\/">Button<\/a><\/li>/);
    expect(card).toContain(`<a href="/components/button/">Button</a>`);
  });

  it("says what is missing, and names the replacement of a deprecated or removed component", async () => {
    const card = await out("components/card");
    expect(card).toContain(`<strong>No documentation yet.</strong> Missing: what it is, when to use it, do's and don'ts.`);
    const badge = await out("components/badge");
    expect(badge).toMatch(/<p class="component-notice component-notice-deprecated"><strong>Deprecated:<\/strong>.*? Use <a href="\/components\/button\/">Button<\/a> instead\.<\/p>/);
    const gone = await out("components/gone");
    expect(gone).toMatch(/<strong>Removed:<\/strong>.*? Use <a href="\/components\/badge\/">Badge<\/a> instead\./);
  });

  it("gives the layout the navigation with each page's status, and marks the current one", async () => {
    const html = await out("components/badge");
    expect(html).toContain(`<li><a href="/components/#basics">Basics</a>`);
    expect(html).toContain(`<a href="/components/badge/" data-status="deprecated" aria-current="page">Badge</a>`);
    expect(html).toContain(`<a href="/components/gone/" data-status="removed">Gone</a>`);
    // Grouped by the sections, never by folder (FEAT-KIOSK decision 21).
    const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
    expect([...nav.matchAll(/<li><a href="[^"]+#[^"]+">([^<]+)<\/a>/g)].map(m => m[1])).toEqual(["Basics", "Patterns"]);
    expect(nav).not.toMatch(/>(Atoms|Molecules|Templates)</);
  });

  it("links the component in the workbench as a folder, with its trailing slash, as the build writes it (#345)", async () => {
    const html = await out("components/button");
    expect(html).toContain(`<p class="component-styleguide-link"><a href="https://workbench.example.test/atoms/button/">`);
  });

  it("draws a full-width component at desktop width, with a link to it at full width", async () => {
    const html = await out("components/shell");
    expect(html).toContain(`<figure class="component-example component-example-wide"><div class="component-example-stage"><iframe src="/preview/templates/shell/"`);
    expect(html).toContain(`<a href="/preview/templates/shell/">Open full width</a>`);
  });

  it("marks a component Draft only when its .md says so: one without a status has no status and no data-status (#289)", async () => {
    const overview = await out("components");
    expect(overview).toMatch(/<li><a href="\/components\/tag\/" data-status="draft">Tag<\/a> <span class="component-status"><span class="component-visually-hidden">Status: <\/span>Draft<\/span>/);
    // molecules/note has no .md.
    expect(overview).toMatch(/<li><a href="\/components\/note\/">Note<\/a>(?! <span class="component-status">)/);
    expect(await out("components/tag")).toMatch(/<h1>Tag<\/h1><p class="component-status"><span class="component-visually-hidden">Status: <\/span>Draft<\/p>/);
    expect(await out("components/note")).toMatch(/<h1>Note<\/h1><\/div>/);
  });

  it("heads a variant without a title by its name as a label, and a title still wins (#288)", async () => {
    const html = await out("components/note");
    expect(html).toContain(`<h3 id="alert">Alert</h3>`);
    expect(html).toContain(`<h3 id="icon-only">Icon only</h3>`);
    expect(html).toContain(`<h3 id="small-print">Small print</h3>`);
    // The anchor from the name as written: the label never moves it.
    expect(html).toContain(`<h3 id="with_icon">With icon</h3>`);
  });

  it("offers the examples' theme control, hidden until the page's script shows it, and writes that script", async () => {
    const html = await out("components/button");
    expect(html).toContain(`<fieldset class="component-theme" id="component-theme" data-default="light" hidden><legend>Theme of the examples</legend>`);
    // One radio per theme, named in words beside its swatch; the default checked.
    expect(html).toMatch(/<label class="component-theme-option"><input type="radio" name="component-theme" value="light" checked> <span class="component-theme-swatch" aria-hidden="true">.*?<\/span> <span class="component-theme-name">Light<\/span><\/label>/);
    // The name by the label rule, the value the file's name (#287).
    expect(html).toMatch(/<input type="radio" name="component-theme" value="dark"> <span class="component-theme-swatch" aria-hidden="true">.*?<\/span> <span class="component-theme-name">Dark<\/span>/);
    expect(html).toContain(`pd-component-theme`);
  });

  it("shows each theme's colour in its swatch with no swatch rules in the skin: each band sized, filled and outlined by its own attributes", async () => {
    // This project's skin has no rule for the control at all; a presentation attribute has no specificity, so a skin
    // that has one still wins.
    const html = await out("components/button");
    const swatch = (name: string): string => html.match(new RegExp(`value="${name}"[^>]*> <span class="component-theme-swatch" aria-hidden="true">(.*?)</span>`))?.[1] ?? "";
    // Each band outlined by a thin neutral stroke, in em, so a white band shows on a light page; an attribute, so a
    // skin's rule wins over it (kiosk-bench tests that in a browser).
    const band = (fill: string): string => `<svg width="0.75em" height="1.25em" focusable="false"><rect width="100%" height="100%" fill="${fill}" stroke="gray" stroke-width="0.125em"/></svg>`;
    expect(swatch("light")).toBe(band("#fff"));
    expect(swatch("dark")).toBe(band("#111"));
    // No inline style anywhere in the control (review finding 4).
    expect(html.match(/<fieldset class="component-theme"[\s\S]*?<\/fieldset>/)?.[0]).not.toContain("style=");
  });

  it("gives the layout the examples' themes as data: each with its swatch, the default marked", async () => {
    const html = await out("components/button");
    expect(html).toContain(`<ul class="skin-themes"><li data-default="false">dark: #111</li><li data-default="true">light: #fff</li></ul>`);
  });

  it("says under an example of closed dialogs that it shows nothing, and the workbench says it too; an open one says nothing", async () => {
    const html = await out("components/sheet");
    const figures = [...html.matchAll(/<figure class="component-example">([\s\S]*?)<\/figure>/g)].map(m => m[1]!);
    expect(figures).toHaveLength(2);
    expect(figures[0]).toContain(`<iframe src="/preview/molecules/sheet/"`);
    expect(figures[0]).toContain(`<figcaption><span class="component-example-closed">This example is a closed dialog, so it shows nothing until it is opened.</span></figcaption>`);
    expect(figures[1]).toContain(`<iframe src="/preview/molecules/sheet~open/"`);
    expect(figures[1]).not.toContain("figcaption");
    const detail = async (q: string) => JSON.parse(await readFile(join(dirname(root), "wb", `api/component/molecules/sheet/${q}`), "utf8")) as { diagnostics: Array<{ kind: string; severity: string }> };
    expect((await detail("index.json")).diagnostics.filter(d => d.kind === "CLOSED_DIALOG")).toEqual([expect.objectContaining({ severity: "info" })]);
    expect((await detail("~open.json")).diagnostics.filter(d => d.kind === "CLOSED_DIALOG")).toEqual([]);
  });

  it("puts the pages in the sitemap, and writes the previews they show", async () => {
    const sitemap = await readFile(join(root, "site/sitemap.xml"), "utf8");
    for (const r of ["components/", "components/button/", "components/shell/"]) expect(sitemap).toContain(`https://kiosk.example.test/${r}`);
    expect(await exists(join(root, "site/preview/atoms/button~icon/index.html"))).toBe(true);
  });

  it("leaves no page behind for a component renamed since the last build", async () => {
    await rename(join(root, "src/patterns/molecules/card"), join(root, "src/patterns/molecules/tile"));
    for (const ext of ["hbs", "json"]) await rename(join(root, `src/patterns/molecules/tile/card.${ext}`), join(root, `src/patterns/molecules/tile/tile.${ext}`));
    await build();
    expect(await exists(join(root, "site/components/card"))).toBe(false);
    expect(await exists(join(root, "site/components/tile/index.html"))).toBe(true);
  }, 180_000);
});
