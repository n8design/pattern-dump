// A component whose .md sets no status has none (#360): the tree, the component's detail and a folder's overview keep
// `status: "draft"` for it, as before, and say with `statusSet: false` that the .md set none. `status:` with one of
// the four values, or Pattern Lab's `state:`, sets one; a value Pattern Dump doesn't know sets none (STATUS_UNKNOWN
// warns about it), as a site's component pages read it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, validateConfig } from "@pattern-dump/config";
import type { ComponentDetailResponse, ComponentTree, FolderOverview, TreeNode } from "@pattern-dump/contracts";
import { startDevServer } from "../src/index.js";
import { save } from "../../../test-support/save.js";

let root = "";
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "pd-status-set-"));
  const files: Record<string, string> = {
    "src/styles/.keep": "",
    "src/patterns/atoms/plain/plain.hbs": "<b>p</b>\n",
    "src/patterns/atoms/plain/plain.md": "---\ntitle: Plain\n---\n\nNo status.\n",
    "src/patterns/atoms/bare/bare.hbs": "<b>b</b>\n",
    "src/patterns/atoms/drafted/drafted.hbs": "<b>d</b>\n",
    "src/patterns/atoms/drafted/drafted.md": "---\nstatus: draft\n---\n",
    "src/patterns/atoms/done/done.hbs": "<b>s</b>\n",
    "src/patterns/atoms/done/done.md": "---\nstate: complete\n---\n",
    "src/patterns/atoms/review/review.hbs": "<b>r</b>\n",
    "src/patterns/atoms/review/review.md": "---\nstate: inreview\n---\n",
    "src/patterns/atoms/odd/odd.hbs": "<b>o</b>\n",
    "src/patterns/atoms/odd/odd.md": "---\nstatus: beta\n---\n",
  };
  for (const [rel, text] of Object.entries(files)) await save(join(root, rel), text);
});
afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }); });

const config = validateConfig(defineConfig({ sourceDir: "./src", patternsDir: "./src/patterns", styles: { dir: "./src/styles" }, outDir: "./dist" }), "test");
const EXPECTED: Record<string, [string, boolean]> = {
  "atoms/plain": ["draft", false], "atoms/bare": ["draft", false], "atoms/drafted": ["draft", true],
  "atoms/done": ["stable", true], "atoms/review": ["draft", true], "atoms/odd": ["draft", false],
};

describe("statusSet: whether the .md sets a status", () => {
  it("in the tree, the component's detail and the folder's overview; status stays as it was", async () => {
    const server = await startDevServer(config, root, { port: 0, live: false });
    const get = async <T>(path: string): Promise<T> => (await fetch(`http://127.0.0.1:${server.port}${path}`)).json() as Promise<T>;
    try {
      const tree = await get<ComponentTree>("/api/tree");
      const nodes: TreeNode[] = [];
      const walk = (ns: TreeNode[]): void => { for (const n of ns) { nodes.push(n); walk(n.children ?? []); } };
      walk(tree.roots);
      const inTree = Object.fromEntries(nodes.filter(n => n.kind === "component").map(n => [n.path, [n.status, n.statusSet]]));
      expect(inTree).toEqual(EXPECTED);
      for (const [id, expected] of Object.entries(EXPECTED)) {
        const d = await get<ComponentDetailResponse>(`/api/component/${id}`);
        expect([d.status, d.statusSet], id).toEqual(expected);
      }
      const overview = await get<FolderOverview>("/api/overview/atoms");
      expect(Object.fromEntries(overview.components.map(c => [c.id, [c.status, c.statusSet]]))).toEqual(EXPECTED);
    } finally { await server.close(); }
  }, 60_000);
});
