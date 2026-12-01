// The style guide's overview, which the workbench root shows without shell.start (GET /api/overview/):
// patterns/index.md as the introduction, then the top folders in tree order, each with its own index.md text and
// whether it has a folder page to link to. A folder the Nav Rail doesn't show (private, or with no public component)
// is left out. Fixtures are throwaway, as in private-folder.spec.ts.

import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";
import { buildRootOverview } from "../src/overview.js";
import { save } from "../../../test-support/save.js";

let root = "";
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = ""; });

async function patterns(files: Record<string, string>): Promise<string> {
  root = await mkdtemp(join(tmpdir(), "pd-root-overview-"));
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await save(join(root, rel), text);
  }
  return root;
}

const noRender = async () => ({ html: "" });

const FILES = {
  "index.md": "---\norder: [pages, ...]\n---\n\nThe components of this design system.\n",
  "atoms/index.md": "---\ntitle: The atoms\npreview: centered\n---\n\nThe smallest parts.\n",
  "atoms/button/button.hbs": "<button>b</button>",
  "molecules/card/card.hbs": "<div>card</div>",
  "pages/index.md": "---\noverview: false\n---\n\nWhole pages.\n",
  "pages/home/home.hbs": "<main>home</main>",
  "helpers/index.md": "---\nvisibility: private\n---\n\nInternal.\n",
  "helpers/kit/kit.hbs": "<span>kit</span>",
};

describe("the style guide's overview", () => {
  it("has patterns/index.md as its introduction and the top folders in tree order", async () => {
    const dir = await patterns(FILES);
    const { discoveryMap } = await buildDiscoveryMap(dir);
    const overview = await buildRootOverview(dir, noRender, discoveryMap, true);
    expect(overview.path).toBe("");
    expect(overview.doc).toContain("The components of this design system.");
    expect(overview.components).toEqual([]);
    expect(overview.folders?.map(f => f.path)).toEqual(["pages", "atoms", "molecules"]);
  });

  it("gives each folder its title, its index.md text and whether it has a folder page", async () => {
    const dir = await patterns(FILES);
    const { discoveryMap } = await buildDiscoveryMap(dir);
    const { folders = [] } = await buildRootOverview(dir, noRender, discoveryMap, true);
    const atoms = folders.find(f => f.path === "atoms");
    expect(atoms?.title).toBe("The atoms");
    expect(atoms?.doc).toContain("The smallest parts.");
    expect(atoms?.hasOverview).toBe(true);
    expect(folders.find(f => f.path === "molecules")?.doc).toBeUndefined();
    expect(folders.find(f => f.path === "pages")?.hasOverview).toBe(false);
  });

  it("leaves out a private folder, and links no folder page with overviews off", async () => {
    const dir = await patterns(FILES);
    const { discoveryMap } = await buildDiscoveryMap(dir);
    const { folders = [] } = await buildRootOverview(dir, noRender, discoveryMap, false);
    expect(folders.map(f => f.path)).not.toContain("helpers");
    expect(folders.every(f => !f.hasOverview)).toBe(true);
  });

  it("has no introduction without patterns/index.md text", async () => {
    const dir = await patterns({ "index.md": "---\norder: [atoms]\n---\n", "atoms/button/button.hbs": "<button>b</button>" });
    const { discoveryMap } = await buildDiscoveryMap(dir);
    const overview = await buildRootOverview(dir, noRender, discoveryMap, true);
    expect(overview.doc).toBeUndefined();
    expect(overview.folders?.map(f => f.path)).toEqual(["atoms"]);
  });
});
