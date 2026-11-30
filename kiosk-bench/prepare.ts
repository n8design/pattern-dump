// The bench's skin is the starter's, as `pd init --with-site` writes it, but as a pattern package of its own (skin/), apart
// from the design system (site/), which is htwoo.io's shape: the starter's layouts, partials, styles and navigation
// script are copied into the package before every run, never committed, so the component pages are tested with what
// the starter ships. The skin's base layer and theme of its own (skin/src/styles/document, skin/themes) and the design
// system (site/) are committed. The template placeholders get the bench's values.
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const bench = dirname(fileURLToPath(import.meta.url));
const templates = resolve(bench, "../packages/cli/templates");

/** [from, to]: a template file or folder, and where it goes in the bench, from its folder. */
const COPIES: ReadonlyArray<readonly [string, string]> = [
  ["storefront/assets", "site/assets"],
  ["base/src/styles/base/_tokens.scss", "skin/src/styles/base/_tokens.scss"],
  ["storefront-system/src/styles/base/colors.scss", "skin/src/styles/base/colors.scss"],
  ["storefront/src/patterns/layouts/page", "skin/src/patterns/layouts/page"],
  ["storefront/src/patterns/layouts/component", "skin/src/patterns/layouts/component"],
  ["storefront/src/patterns/layouts/components", "skin/src/patterns/layouts/components"],
  ["storefront/src/patterns/partials/document", "skin/src/patterns/partials/document"],
  ["storefront/src/patterns/partials/head", "skin/src/patterns/partials/head"],
  ["storefront/src/styles/layouts/component.scss", "skin/src/styles/layouts/component.scss"],
  ["storefront/src/styles/layouts/components.scss", "skin/src/styles/layouts/components.scss"],
  ["storefront/src/styles/partials/document.scss", "skin/src/styles/partials/document.scss"],
  ["storefront/src/scripts/component-nav.ts", "skin/src/scripts/component-nav.ts"],
];
/** The folders the copies make, emptied first so a file the starter drops doesn't linger. */
export const GENERATED = ["site/assets", "skin/src/styles/base", "skin/src/patterns", "skin/src/styles/layouts", "skin/src/styles/partials", "skin/src/scripts"];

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
  for (const g of GENERATED) await rm(join(bench, g), { recursive: true, force: true });
  for (const [from, to] of COPIES) await copy(join(templates, from), join(bench, to));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await prepare();
