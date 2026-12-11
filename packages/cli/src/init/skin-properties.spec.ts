// The site skin's colours are its own (#385): every custom property it reads is a `--pd-site-` name, so a style
// guide that defines `--color-border` or the like neither changes the skin nor lists its layouts as users of that
// token. Each name it reads is defined once, light and dark, in the stylesheet of the partial every layout uses.

import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readTemplateDir } from "./files.js";

const skinDir = join(fileURLToPath(new URL(".", import.meta.url)), "../../templates/storefront");

describe("the site skin's custom properties", async () => {
  const styles = (await readTemplateDir(skinDir)).filter(f => f.path.endsWith(".scss"));

  it("reads only names of its own", () => {
    const read = new Set(styles.flatMap(f => [...f.content.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]!)));
    expect(read.size).toBeGreaterThan(0);
    expect([...read].filter(n => !n.startsWith("--pd-site-"))).toEqual([]);
  });

  it("defines each of them, light and dark, in the document partial's stylesheet", () => {
    const read = new Set(styles.flatMap(f => [...f.content.matchAll(/var\((--pd-site-[\w-]+)/g)].map(m => m[1]!)));
    const document = styles.find(f => f.path.endsWith("partials/document.scss"))!.content;
    for (const name of read) expect(document).toMatch(new RegExp(`${name}: light-dark\\(#[0-9a-f]+, #[0-9a-f]+\\)`));
  });
});
