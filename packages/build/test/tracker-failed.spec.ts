// The Sass dependency tracker after a compile that fails (#272): the failure's own chain (the file it names and the
// files that loaded it) are edges like a good compile's, so fixing the partial recompiles the stylesheet. A missing
// file is in no chain: adding a stylesheet retries the ones that fail, apart from the save's own result. And the
// tracked stylesheets whose folder went away with no event for each file are named (#266).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "@pattern-dump/contracts/path";
import { createSassDependencyTracker } from "../src/index.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
beforeAll(async () => { tmp = await mkdtemp(join(tmpdir(), "pd-tracker-failed-")); });
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

/** A styles folder with `files`, as a bundle layout has them. */
async function styles(name: string, files: Record<string, string>): Promise<string> {
  const dir = join(tmp, name);
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(join(dir, rel, ".."), { recursive: true });
    await save(join(dir, rel), text);
  }
  return dir;
}

describe("a stylesheet that fails through a partial", () => {
  it("broken from the start: fixing the partial recompiles it, and its CSS comes back (#272)", async () => {
    const dir = await styles("start", {
      "main.scss": `@use "atoms/btn";\n`,
      "atoms/_btn.scss": `@use "inner";\n.btn {\n  color: red;\n}\n`,
      "atoms/_inner.scss": `.inner {\n  color: ;\n}\n`,
    });
    const tracker = await createSassDependencyTracker([dir]);
    expect(tracker.startErrors.map(e => e.file)).toEqual([join(dir, "main.scss")]);
    await save(join(dir, "atoms/_inner.scss"), `.inner {\n  color: blue;\n}\n`);
    const { css, recompiledFiles, errors } = await tracker.update(join(dir, "atoms/_inner.scss"));
    expect(recompiledFiles).toEqual([join(dir, "main.scss")]);
    expect(errors).toEqual([]);
    expect(css).toContain(".btn");
    expect(css).toContain("color: blue");
  });

  it("that once compiled, then gained a use of a broken partial: fixing that partial recompiles it", async () => {
    const dir = await styles("gained", {
      "main.scss": `@use "atoms/btn";\n`,
      "atoms/_btn.scss": `.btn {\n  color: red;\n}\n`,
    });
    const tracker = await createSassDependencyTracker([dir]);
    await save(join(dir, "atoms/_new.scss"), `.new {\n  color: ;\n}\n`);
    await save(join(dir, "main.scss"), `@use "atoms/btn";\n@use "atoms/new";\n`);
    expect((await tracker.update(join(dir, "main.scss"))).errors.map(e => e.file)).toEqual([join(dir, "main.scss")]);
    await save(join(dir, "atoms/_new.scss"), `.new {\n  color: green;\n}\n`);
    const { css, recompiledFiles } = await tracker.update(join(dir, "atoms/_new.scss"));
    expect(recompiledFiles).toEqual([join(dir, "main.scss")]);
    expect(css).toContain(".new");
  });

  it("added after the start and failing at once: fixing its partial recompiles it", async () => {
    const dir = await styles("added", { "atoms/_bad.scss": `.bad {\n  color: ;\n}\n` });
    const tracker = await createSassDependencyTracker([dir]);
    await save(join(dir, "late.scss"), `@use "atoms/bad";\n`);
    expect((await tracker.update(join(dir, "late.scss"))).errors.map(e => e.file)).toEqual([join(dir, "late.scss")]);
    await save(join(dir, "atoms/_bad.scss"), `.bad {\n  color: teal;\n}\n`);
    const { css, recompiledFiles } = await tracker.update(join(dir, "atoms/_bad.scss"));
    expect(recompiledFiles).toEqual([join(dir, "late.scss")]);
    expect(css).toContain("color: teal");
  });
});

describe("a stylesheet that fails on a missing file", () => {
  it("is retried when a stylesheet is added, apart from the save's own result", async () => {
    const dir = await styles("missing", {
      "main.scss": `@use "atoms/btn";\n@use "atoms/new";\n`,
      "atoms/_btn.scss": `.btn {\n  color: red;\n}\n`,
    });
    const tracker = await createSassDependencyTracker([dir]);
    expect(tracker.startErrors.map(e => e.file)).toEqual([join(dir, "main.scss")]);
    // Another partial, added: main.scss is retried and still fails; that is no error of this save's.
    await save(join(dir, "atoms/_other.scss"), `.other {\n  color: gray;\n}\n`);
    const other = await tracker.update(join(dir, "atoms/_other.scss"), { added: true });
    expect(other.errors).toEqual([]);
    expect(other.retried.fixed).toEqual([]);
    expect(other.retried.failing.map(e => e.file)).toEqual([join(dir, "main.scss")]);
    // The missing one, added: main.scss compiles.
    await save(join(dir, "atoms/_new.scss"), `.new {\n  color: blue;\n}\n`);
    const added = await tracker.update(join(dir, "atoms/_new.scss"), { added: true });
    expect(added.errors).toEqual([]);
    expect(added.retried).toEqual({ fixed: [join(dir, "main.scss")], failing: [] });
    expect(added.css).toContain(".new");
  });

  it("is not retried by a change, only by an add", async () => {
    const dir = await styles("change", {
      "main.scss": `@use "atoms/btn";\n@use "atoms/new";\n`,
      "atoms/_btn.scss": `.btn {\n  color: red;\n}\n`,
      "other.scss": `.other {\n  color: gray;\n}\n`,
    });
    const tracker = await createSassDependencyTracker([dir]);
    await save(join(dir, "other.scss"), `.other {\n  color: black;\n}\n`);
    const { recompiledFiles, errors, retried } = await tracker.update(join(dir, "other.scss"));
    expect(recompiledFiles).toEqual([join(dir, "other.scss")]);
    expect(errors).toEqual([]);
    expect(retried).toEqual({ fixed: [], failing: [] });
  });
});

describe("tracked stylesheets whose folder went away (#266)", () => {
  it("are named by gone(), and an update drops each", async () => {
    const dir = await styles("gone", {
      "atoms/btn.scss": `.btn {\n  color: red;\n}\n`,
      "molecules/card.scss": `.card {\n  color: blue;\n}\n`,
    });
    const tracker = await createSassDependencyTracker([dir]);
    expect(tracker.gone()).toEqual([]);
    await rm(join(dir, "atoms"), { recursive: true });
    expect(tracker.gone()).toEqual([join(dir, "atoms/btn.scss")]);
    await tracker.update(join(dir, "atoms/btn.scss"));
    expect(tracker.gone()).toEqual([]);
    expect(tracker.css).not.toContain(".btn");
    expect(tracker.css).toContain(".card");
  });
});

// Under the working directory, as a project is: Sass names the stack's files relative to it there.
describe("under the working directory", () => {
  let here = "";
  beforeAll(async () => { here = await mkdtemp(join(process.cwd(), ".tmp-tracker-failed-")); });
  afterAll(async () => { if (here) await rm(here, { recursive: true, force: true }); });

  it("a stack's relative paths are edges too: fixing the partial recompiles the stylesheet", async () => {
    await mkdir(join(here, "atoms"), { recursive: true });
    await save(join(here, "main.scss"), `@use "atoms/btn";\n`);
    await save(join(here, "atoms/_btn.scss"), `@use "inner";\n.btn {\n  color: red;\n}\n`);
    await save(join(here, "atoms/_inner.scss"), `.inner {\n  color: ;\n}\n`);
    const tracker = await createSassDependencyTracker([here]);
    expect(tracker.startErrors).toHaveLength(1);
    await save(join(here, "atoms/_inner.scss"), `.inner {\n  color: blue;\n}\n`);
    expect((await tracker.update(join(here, "atoms/_inner.scss"))).recompiledFiles).toEqual([join(here, "main.scss")]);
  });
});

describe("a failure's edges", () => {
  it("are replaced by the next failure's, not piled up: a partial it no longer reaches doesn't recompile it", async () => {
    const dir = await styles("replaced", {
      "main.scss": `@use "a";\n`,
      "_a.scss": `.a {\n  color: ;\n}\n`,
      "_b.scss": `.b {\n  color: ;\n}\n`,
    });
    const tracker = await createSassDependencyTracker([dir]);
    await save(join(dir, "main.scss"), `@use "b";\n`);
    expect((await tracker.update(join(dir, "main.scss"))).errors).toHaveLength(1);
    await save(join(dir, "_a.scss"), `.a {\n  color: red;\n}\n`);
    expect((await tracker.update(join(dir, "_a.scss"))).recompiledFiles).toEqual([]);
  });
});

describe("a partial whose folder went away (#266)", () => {
  it("is named by gone() while a stylesheet loads it, and its update recompiles that stylesheet", async () => {
    const dir = await styles("gone-partial", {
      "main.scss": `@use "shared/tokens";\n.main {\n  margin: tokens.$gap;\n}\n`,
      "shared/_tokens.scss": `$gap: 1rem;\n`,
    });
    const tracker = await createSassDependencyTracker([dir]);
    await rm(join(dir, "shared"), { recursive: true });
    // By its real path, as the tracker keeps a partial; the watcher passes what gone() names back to update().
    const gone = tracker.gone();
    expect(gone).toEqual([join(await realpath(dir), "shared/_tokens.scss")]);
    const { errors } = await tracker.update(gone[0]!);
    expect(errors.map(e => e.file)).toEqual([join(dir, "main.scss")]);
  });
});
