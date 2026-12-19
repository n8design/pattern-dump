// The Sass dependency tracker and a stylesheet created after it started (#155): a non-partial stylesheet under a
// tracked folder is compiled from its first save, so its error comes back and its CSS joins. A partial is still
// compiled only through the stylesheets that load it, and a file outside the tracked folders stays untracked.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "@pattern-dump/contracts/path";
import { createSassDependencyTracker } from "../src/index.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-tracker-added-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("createSassDependencyTracker, a file created after the start", () => {
  it("a stylesheet: a broken first save returns its error, a fixed save compiles it", async () => {
    const styles = join(tmp, "a");
    await save(join(styles, "card.scss"), ".card {\n  color: blue;\n}\n");
    const tracker = await createSassDependencyTracker([styles]);
    const chip = join(styles, "atoms", "chip.scss");
    await mkdir(join(styles, "atoms"), { recursive: true });
    await save(chip, ".chip { color: ;\n");
    const broken = await tracker.update(chip);
    expect(broken.recompiledFiles).toEqual([]);
    expect(broken.errors.map(e => e.file)).toEqual([chip]);
    expect(broken.errors[0].message).toContain("Expected expression.");

    await save(chip, ".chip {\n  color: green;\n}\n");
    const fixed = await tracker.update(chip);
    expect(fixed.recompiledFiles).toEqual([chip]);
    expect(fixed.errors).toEqual([]);
    expect(fixed.css).toContain(".chip");
    expect(fixed.css).toContain(".card");
  });

  it("a partial, and a file outside the tracked folders: nothing compiled", async () => {
    const styles = join(tmp, "b");
    await save(join(styles, "card.scss"), ".card {\n  color: blue;\n}\n");
    const tracker = await createSassDependencyTracker([styles]);
    await save(join(styles, "_tokens.scss"), "$gap: ;\n");
    expect(await tracker.update(join(styles, "_tokens.scss"))).toMatchObject({ recompiledFiles: [], errors: [] });
    const outside = join(tmp, "elsewhere", "loose.scss");
    await save(outside, ".loose { color: ;\n");
    expect(await tracker.update(outside)).toMatchObject({ recompiledFiles: [], errors: [] });
  });
});
