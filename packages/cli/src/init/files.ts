// `pd init` file I/O: read the template tree, and apply a plan decided by plan.ts.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "@pattern-dump/contracts/path";
import type { InitPlan, TemplateFile, Templates } from "./plan.js";

/** A template's text with LF line endings, whatever the package holds (a checkout on Windows can give CRLF): plan.ts
 *  finds its placeholders by line, and a new project gets LF files on every system. */
const readText = async (path: string): Promise<string> => (await readFile(path, "utf8")).replace(/\r\n/g, "\n");

/** Every file under `dir`, with forward-slash paths relative to it. */
export async function readTemplateDir(dir: string): Promise<TemplateFile[]> {
  const out: TemplateFile[] = [];
  async function walk(current: string): Promise<void> {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else out.push({ path: relative(dir, full).split(sep).join("/"), content: await readText(full) });
    }
  }
  await walk(dir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Every template set, from the `templates/` folder shipped beside the CLI. */
export async function readTemplates(templatesDir: string): Promise<Templates> {
  const fill = (name: string) => readText(join(templatesDir, "storefront-fills", name));
  const [base, examples, storefront, storefrontSystem, site, config, readme, gitignore] = await Promise.all([
    readTemplateDir(join(templatesDir, "base")),
    readTemplateDir(join(templatesDir, "examples")),
    readTemplateDir(join(templatesDir, "storefront")),
    readTemplateDir(join(templatesDir, "storefront-system")),
    readTemplateDir(join(templatesDir, "site")),
    fill("config.txt"), fill("readme.md"), fill("gitignore.txt"),
  ]);
  return { base, examples, storefront, storefrontSystem, site, storefrontFills: { config, readme, gitignore } };
}

/** Perform a plan. Writes use the `wx` flag, so even a file that appeared after planning is never
 *  overwritten — the operation fails instead. */
export async function applyPlan(target: string, plan: InitPlan): Promise<void> {
  await mkdir(target, { recursive: true });
  for (const file of plan.writes) {
    const abs = join(target, file.path);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, file.content, { flag: "wx" });
  }
  await writeFile(join(target, "package.json"), plan.packageJson.content);
  for (const dir of plan.dirs) await mkdir(join(target, dir), { recursive: true });
}
