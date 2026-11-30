// The bench's skin is the starter's, as `pd init --with-site` writes it: copied from the CLI's templates before every
// run, never committed, so the component pages are tested with the layouts and styles the starter ships. The base
// starter's document styles and themes come with it. The template placeholders get the bench's values.
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const bench = dirname(fileURLToPath(import.meta.url));
const site = join(bench, "site");
const templates = resolve(bench, "../packages/cli/templates");

/** [from, to]: a template file or folder, and where it goes in the bench's site. */
const COPIES: ReadonlyArray<readonly [string, string]> = [
  ["base/src/styles/base", "src/styles/base"],
  ["base/themes", "themes"],
  ["storefront/assets", "assets"],
  ["storefront/src/styles/base/page.scss", "src/styles/base/page.scss"],
  ["storefront/src/patterns/layouts/page", "src/patterns/layouts/page"],
  ["storefront/src/patterns/layouts/component", "src/patterns/layouts/component"],
  ["storefront/src/patterns/layouts/components", "src/patterns/layouts/components"],
  ["storefront/src/patterns/partials/document", "src/patterns/partials/document"],
  ["storefront/src/patterns/partials/head", "src/patterns/partials/head"],
  ["storefront/src/styles/layouts/component.scss", "src/styles/layouts/component.scss"],
  ["storefront/src/styles/layouts/components.scss", "src/styles/layouts/components.scss"],
  ["storefront/src/styles/partials/document.scss", "src/styles/partials/document.scss"],
  ["storefront/src/scripts/component-nav.ts", "src/scripts/component-nav.ts"],
];
/** The folders the copies make, emptied first so a file the starter drops doesn't linger. */
export const GENERATED = ["src/styles/base", "themes", "assets", "src/patterns/layouts", "src/patterns/partials", "src/styles/layouts", "src/styles/partials", "src/scripts"];

const fill = (text: string): string => text.replaceAll("__PD_BRAND_JSON__", JSON.stringify("Kiosk bench"));

async function copy(from: string, to: string): Promise<void> {
  if ((await stat(from)).isDirectory()) {
    await mkdir(to, { recursive: true });
    for (const name of await readdir(from)) await copy(join(from, name), join(to, name));
    return;
  }
  await mkdir(dirname(to), { recursive: true });
  if (/\.(json|hbs|scss|ts|md)$/.test(from)) await writeFile(to, fill(await readFile(from, "utf8")));
  else await cp(from, to);
}

export async function prepare(): Promise<void> {
  for (const g of GENERATED) await rm(join(site, g), { recursive: true, force: true });
  for (const [from, to] of COPIES) await copy(join(templates, from), join(site, to));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await prepare();
