// Which components get a component page, and every problem that stops the build: two with one slug, a slug that is a
// page of the site, a listed id that is no component or is private, a missing layout. Plus the .md's split into the
// documentation model and the overview's description fallback. Fixtures are throwaway, as in private-folder.spec.ts.
import { afterEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { buildComponentTree } from "../src/component-tree.js";
import { curate, slugOfName } from "../src/storefront/kiosk/curate.js";
import { partLink } from "../src/storefront/kiosk/part-link.js";
import { docParts } from "../src/storefront/kiosk/content.js";
import { firstSentence, kioskModel } from "../src/storefront/kiosk/index.js";
import type { PageModel } from "../src/storefront/pages.js";
import type { KioskConfig } from "../src/server-config.js";
import { save } from "../../../test-support/save.js";

let root = "";
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = ""; });

async function patterns(files: Record<string, string>): Promise<string> {
  root = await mkdtemp(join(tmpdir(), "pd-kiosk-curate-"));
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  return root;
}

const config = (o: Partial<KioskConfig> = {}): KioskConfig => ({ path: "/components/", sections: [], components: [], slugs: {}, product: undefined, descriptionSuffix: undefined, ...o });

async function curated(files: Record<string, string>, o: Partial<KioskConfig> = {}, taken: (route: string) => string | undefined = () => undefined) {
  const dir = await patterns(files);
  const { discoveryMap } = await buildDiscoveryMap(dir);
  const tree = await buildComponentTree(dir, true, discoveryMap);
  return curate({ config: config(o), tree, discoveryMap, patternDirs: dir, taken });
}

describe("curate", () => {
  it("labels a component without title: from its name, and a part with a page of its own is linked by that label", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n",
      "atoms/quick-links/quick-links.hbs": "<i>q</i>", "atoms/design-tokens/design-tokens.hbs": "<i>d</i>",
      "atoms/named/named.hbs": "<i>n</i>", "atoms/named/named.md": "---\ntitle: A name of its own\n---\n",
    });
    expect(c.sections[0]!.components.map(x => [x.id, x.title])).toEqual([
      ["atoms/named", "A name of its own"], ["atoms/design-tokens", "Design tokens"], ["atoms/quick-links", "Quick links"]]);
    // The tree's raw name, as the workbench shows it, is what the site no longer shows for a part with a page.
    const deps = { curation: c, titleOf: (id: string) => id.split("/").at(-1)! };
    expect(partLink("atoms/quick-links", deps)).toEqual({ id: "atoms/quick-links", title: "Quick links", href: "/components/quick-links/", where: "page" });
    expect(partLink("atoms/elsewhere", deps)).toEqual({ id: "atoms/elsewhere", title: "elsewhere", href: null, where: "none" });
    // A part without a page, with a style guide: linked there as a folder, with its trailing slash, as the build writes
    // the workbench's routes (#345); a variant under its base.
    const wb = { ...deps, workbenchUrl: "https://wb.test/" };
    expect(partLink("atoms/elsewhere~big", wb)).toEqual({ id: "atoms/elsewhere~big", title: "elsewhere", href: "https://wb.test/atoms/elsewhere/", where: "workbench" });
  });

  it("takes a folder's kiosk: true for everything beneath it, a component's own flag over it, and the config's list", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n",
      "atoms/a/a.hbs": "<i>a</i>",
      "atoms/b/b.hbs": "<i>b</i>", "atoms/b/b.md": "---\nkiosk: false\n---\n",
      "molecules/c/c.hbs": "<i>c</i>",
      "molecules/d/d.hbs": "<i>d</i>",
    }, { components: ["molecules/d"] });
    expect([...c.byId.keys()].sort()).toEqual(["atoms/a", "molecules/d"]);
    expect(c.problems).toEqual([]);
  });

  it("names its slug from the component's name without an ordering prefix, unless slug: or site.kiosk.slugs says otherwise", async () => {
    expect(slugOfName("01-atoms/02-Primary_Button")).toBe("primary-button");
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n",
      "atoms/a/a.hbs": "<i>a</i>", "atoms/a/a.md": "---\nslug: alpha\n---\n",
      "atoms/b/b.hbs": "<i>b</i>",
    }, { slugs: { "atoms/b": "beta" } });
    expect(c.byId.get("atoms/a")?.route).toBe("/components/alpha/");
    expect(c.byId.get("atoms/b")?.route).toBe("/components/beta/");
  });

  it("stops at two components with one slug, naming both and the fix", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n",
      "atoms/card/card.hbs": "<i>a</i>",
      "molecules/index.md": "---\nkiosk: true\n---\n",
      "molecules/card/card.hbs": "<i>b</i>",
    });
    expect(c.problems).toEqual([`atoms/card and molecules/card would both have the component page /components/card/: give one of them a slug `
      + `(slug: in its .md, or site.kiosk.slugs for a pattern package's component)`]);
  });

  it("stops at a page the site already has at a component page's route", async () => {
    const c = await curated({ "atoms/index.md": "---\nkiosk: true\n---\n", "atoms/a/a.hbs": "<i>a</i>" }, {},
      route => route === "/components/a/" ? "the page /components/a/ (components/a.md)" : undefined);
    expect(c.problems).toEqual([`the component page of atoms/a would be at /components/a/, which is the page /components/a/ (components/a.md): `
      + `move that, or give the component pages another path (site.kiosk.path)`]);
  });

  it("names a listed id that is no component, with the nearest, and one that is private", async () => {
    const c = await curated({ "atoms/button/button.hbs": "<i>a</i>", "atoms/secret/secret.hbs": "<i>s</i>", "atoms/secret/secret.md": "---\nvisibility: private\n---\n" },
      { components: ["atoms/buton", "atoms/secret"] });
    expect(c.problems).toEqual([
      `site.kiosk.components lists "atoms/buton", which is no component: did you mean "atoms/button"?`,
      `site.kiosk.components lists "atoms/secret", which is private: a private component gets no page`,
    ]);
    expect(c.byId.size).toBe(0);
  });

  // FEAT-KIOSK decision 21: the navigation groups by purpose, never by folder.
  const groups = (c: Awaited<ReturnType<typeof curated>>) => c.sections.map(s => [s.title, s.components.map(x => x.id)]);

  it("without sections, puts every page in one Components group, A to Z by title, with no folder name", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\ntitle: Atoms\n---\n",
      "atoms/zebra/zebra.hbs": "<i>z</i>", "atoms/apple/apple.hbs": "<i>a</i>", "atoms/apple/apple.md": "---\ntitle: Mango\n---\n",
      "molecules/index.md": "---\nkiosk: true\ntitle: Molecules\n---\n", "molecules/kiwi/kiwi.hbs": "<i>k</i>",
    });
    expect(c.sections.map(s => [s.title, s.anchor, s.components.map(x => x.title)])).toEqual([["Components", "components", ["Kiwi", "Mango", "Zebra"]]]);
    expect(c.flat).toBe(true);
    expect(c.problems).toEqual([]);
    expect(c.notes).toEqual([]);
  });

  it("groups by sections of folders, component ids or both, in their order, each A to Z", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n", "atoms/forms/input/input.hbs": "<i>i</i>", "atoms/forms/check/check.hbs": "<i>c</i>",
      "atoms/tooltip/tooltip.hbs": "<i>t</i>",
      "molecules/index.md": "---\nkiosk: true\n---\n", "molecules/dialog/dialog.hbs": "<i>d</i>", "molecules/field/field.hbs": "<i>f</i>",
    }, { sections: [
      { title: "Overlays", folders: [], components: ["molecules/dialog", "atoms/tooltip"] },
      { title: "Forms", folders: ["atoms/forms/"], components: ["molecules/field"] },
    ] });
    expect(c.problems).toEqual([]);
    expect(groups(c)).toEqual([["Overlays", ["molecules/dialog", "atoms/tooltip"]], ["Forms", ["atoms/forms/check", "molecules/field", "atoms/forms/input"]]]);
  });

  it("stops at a component in more than one section, naming it", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n", "atoms/forms/input/input.hbs": "<i>i</i>", "atoms/tooltip/tooltip.hbs": "<i>t</i>",
    }, { sections: [
      { title: "Basics", folders: ["atoms/forms"], components: [] },
      { title: "Forms", folders: [], components: ["atoms/forms/input", "atoms/tooltip"] },
      { title: "Overlays", folders: [], components: ["atoms/tooltip", "atoms/tooltp"] },
      { title: "Hints", folders: ["atoms/tooltip"], components: [] },
    ] });
    expect(c.problems).toEqual([
      `site.kiosk.sections[2].components lists "atoms/tooltp", which is no component: did you mean "atoms/tooltip"?`,
      `atoms/forms/input is in more than one section, "Basics" and "Forms": list it in one (site.kiosk.sections)`,
      `atoms/tooltip is in more than one section, "Forms", "Overlays" and "Hints": list it in one (site.kiosk.sections)`,
    ]);
  });

  it("lists the pages in no section last, under Components, and warns naming them when the config has sections", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n", "atoms/input/input.hbs": "<i>i</i>", "atoms/zebra/zebra.hbs": "<i>z</i>",
      "atoms/badge/badge.hbs": "<i>b</i>", "atoms/dialog/dialog.hbs": "<i>d</i>", "atoms/dialog/dialog.md": "---\nkiosk-section: Overlays\n---\n",
    }, { sections: [{ title: "Forms", folders: [], components: ["atoms/input"] }] });
    expect(c.problems).toEqual([]);
    expect(groups(c)).toEqual([["Forms", ["atoms/input"]], ["Overlays", ["atoms/dialog"]], ["Components", ["atoms/badge", "atoms/zebra"]]]);
    expect(c.flat).toBe(false);
    expect(c.notes).toEqual([`warning: 2 component pages are in no section of site.kiosk.sections, so they are listed last, `
      + `under "Components": atoms/badge, atoms/zebra`]);
  });

  it("takes kiosk-section from a component's .md, a new one after the configured; the config wins, and its own kiosk: false over both", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n",
      "atoms/dialog/dialog.hbs": "<i>d</i>", "atoms/dialog/dialog.md": "---\nkiosk-section: Overlays\n---\n",
      "atoms/input/input.hbs": "<i>i</i>", "atoms/input/input.md": "---\nkiosk-section: Forms\n---\n",
      "atoms/tooltip/tooltip.hbs": "<i>t</i>", "atoms/tooltip/tooltip.md": "---\nkiosk-section: Text\n---\n",
      "atoms/badge/badge.hbs": "<i>b</i>", "atoms/badge/badge.md": "---\nkiosk-section: Data\n---\n",
      "atoms/hidden/hidden.hbs": "<i>h</i>", "atoms/hidden/hidden.md": "---\nkiosk: false\nkiosk-section: Forms\n---\n",
      "atoms/off/off.hbs": "<i>o</i>", "atoms/off/off.md": "---\nkiosk: false\n---\n",
    }, { components: ["atoms/off"], sections: [{ title: "Forms", folders: [], components: ["atoms/tooltip", "atoms/hidden", "atoms/off"] }] });
    expect(c.problems).toEqual([]);
    expect(groups(c)).toEqual([["Forms", ["atoms/input", "atoms/tooltip"]], ["Data", ["atoms/badge"]], ["Overlays", ["atoms/dialog"]]]);
    expect(c.byId.has("atoms/hidden")).toBe(false);
    expect(c.byId.has("atoms/off")).toBe(false);
  });

  it("with only kiosk-section in .md files, lists a page without one last, under Components, without a warning", async () => {
    const c = await curated({
      "atoms/index.md": "---\nkiosk: true\n---\n",
      "atoms/dialog/dialog.hbs": "<i>d</i>", "atoms/dialog/dialog.md": "---\nkiosk-section: Overlays\n---\n",
      "atoms/badge/badge.hbs": "<i>b</i>",
    });
    expect(c.problems).toEqual([]);
    expect(groups(c)).toEqual([["Overlays", ["atoms/dialog"]], ["Components", ["atoms/badge"]]]);
    expect(c.notes).toEqual([]);
  });

  it("asks for both layouts, naming the one the skin lacks", async () => {
    const dir = await patterns({ "atoms/index.md": "---\nkiosk: true\n---\n", "atoms/a/a.hbs": "<i>a</i>" });
    const { discoveryMap } = await buildDiscoveryMap(dir);
    const tree = await buildComponentTree(dir, true, discoveryMap);
    const model = { pages: [], files: new Map(), images: [] } as unknown as PageModel;
    const { problems } = await kioskModel({ config: config(), tree, discoveryMap, patternDirs: dir, layouts: new Set(["component"]), model });
    expect(problems).toEqual([`site.kiosk asks for component pages, but the skin has no layout "components" (the overview of the component pages): `
      + `add layouts/components, or mark a page or template pattern with "x-pd-layout": "components"`]);
  });
});

describe("the documentation model in a .md", () => {
  it("splits the lead from the model's sections, matched without case, and keeps the rest in order", () => {
    const d = docParts("# Button\n\nTriggers an action.\n\n## When to use\n\n- A.\n\n## History\n\nOld.\n\n```md\n## Do\n```\n\n## don't\n\n- B.\n");
    expect(d.lead).toBe("Triggers an action.");
    expect(d.model).toEqual({ "when to use": "- A.", "don't": "- B." });
    expect(d.other).toEqual([{ heading: "History", markdown: "Old.\n\n```md\n## Do\n```" }]);
  });

  it("describes a component by its lead's first sentence, as plain text", () => {
    expect(firstSentence("A [row](/x) of *people*. Each one shown.\n\nMore.")).toBe("A row of people.");
    expect(firstSentence("")).toBeNull();
  });

  it("never describes a component by a heading or raw Markdown", () => {
    // hTWOo's leads start with a heading of their own (FIX-KIOSK-REAL 4).
    expect(firstSentence("### SCSS Imports\n\n```scss\n@use 'x';\n```\n\nSets **monospaced** text with `code`.")).toBe("Sets monospaced text with code.");
    expect(firstSentence("#### Usage\nA ~~plain~~ <abbr>HTML</abbr> quote, ![icon](i.svg) see <https://x.io>.")).toBe("A plain HTML quote, see https://x.io.");
    expect(firstSentence("> A quoted lead_with_underscores.")).toBe("A quoted lead_with_underscores.");
    expect(firstSentence("Heading\n=======\n\n- First item. Second.")).toBe("First item.");
    expect(firstSentence("### Only a heading")).toBeNull();
    // A code block ends the paragraph, as a heading does (review finding 3).
    expect(firstSentence("Use it like this\n```html\n<x-a></x-a>\n```\nMore text.")).toBe("Use it like this");
  });

  it("never describes a component by a hard break's backslash or a source path (hTWOo's blockquote.md)", () => {
    // An import note is never the description (FEAT-META-DESCRIPTIONS issue 2): it was "Main Component" before.
    expect(firstSentence("### SCSS Imports\n\n**Main Component**\\\n@n8d/htwoo-core/components/base\n\n***")).toBeNull();
    expect(firstSentence("**Main Component**\\\n@n8d/htwoo-core/components/base\n\nA quote set apart.")).toBe("A quote set apart.");
    // A paragraph that is only a path gives way to the next one (review finding 2).
    expect(firstSentence("@n8d/htwoo-core/components/button\n\nA button that acts.")).toBe("A button that acts.");
    expect(firstSentence("./button.scss\n\n### Usage\n\n```scss\n@use 'x';\n```\n\nA button that acts.")).toBe("A button that acts.");
    expect(firstSentence("Styles: atoms/button.scss")).toBe("Styles:");
    // Prose with slashes is text: word lists, a web address with or without a scheme, an escaped backslash at a
    // line's end (review finding 1).
    for (const prose of ["Comes in small/medium/large sizes for React/Vue.js, see github.com/n8design/htwoo.", "See https://x.io/a/b/c and/or this."]) {
      expect(firstSentence(prose)).toBe(prose);
    }
    expect(firstSentence("Ends in this\\\\\nnext.")).toBe("Ends in this\\ next.");
  });

  it("takes a path in brackets or quotes off too, and keeps a backslash that ends a paragraph (#177)", () => {
    expect(firstSentence("Styles for the button (./button.scss).")).toBe("Styles for the button.");
    expect(firstSentence("Imported from \"@n8d/htwoo-core/components/button\", as is.")).toBe("Imported from, as is.");
    expect(firstSentence("See [atoms/button.scss] for the rest.")).toBe("See for the rest.");
    // Brackets around words stay.
    expect(firstSentence("A button (the primary one).")).toBe("A button (the primary one).");
    // At a paragraph's end, or before trailing spaces, a backslash is text; before the next line, a hard break.
    expect(firstSentence("Paths use a backslash \\")).toBe("Paths use a backslash \\");
    expect(firstSentence("Paths use a backslash \\ \nhere.")).toBe("Paths use a backslash \\ here.");
    expect(firstSentence("Breaks here\\\nthen goes on.")).toBe("Breaks here then goes on.");
    // CRLF line endings: the same hard break (#267 review).
    expect(firstSentence("**Main Component**\\\r\n@n8d/htwoo-core/components/base\r\n\r\nThe base.\r\n")).toBe("The base.");
    // A closer whose opener is on a word before stays (#267 review).
    expect(firstSentence("Wraps the base (from ./base.scss).")).toBe("Wraps the base (from).");
  });
});
