// links.ts: the one rule for a link met while walking the project. Followed when it resolves inside the walked folder
// or the project; refused when it leads anywhere else, or nowhere. Colocated in src/, as dev-protocol.spec.ts explains.

import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import { save } from "../../../test-support/save.js";
import { filesWithin, isInside, linkBounds, linkLeaves, linkLeavesSync, refusedLinkMessage, slashRelative } from "./links";
import { describeWithLinks as describe } from "../../../test-support/symlinks.js";

let tmp = "", project = "", walked = "", pkg = "";
beforeAll(async () => {
  tmp = await realpath(await mkdtemp(join(tmpdir(), "pd-links-")));
  project = join(tmp, "site");
  walked = join(project, "pages");
  pkg = join(tmp, "ds");
  await mkdir(walked, { recursive: true });
  await mkdir(join(project, "shared"), { recursive: true });
  await mkdir(join(pkg, "patterns"), { recursive: true });
  await save(join(walked, "plain.md"), "plain");
  await save(join(project, "shared", "notes.md"), "inside the project");
  await save(join(tmp, "secret.txt"), "outside");
  await save(join(pkg, "patterns", "a.hbs"), "in the package");
  await symlink(join(walked, "plain.md"), join(walked, "alias.md"));
  await symlink(join(project, "shared", "notes.md"), join(walked, "notes.md"));
  await symlink(join(tmp, "secret.txt"), join(walked, "secret.md"));
  await symlink(tmp, join(walked, "up"));
  await symlink(join(tmp, "gone.md"), join(walked, "gone.md"));
  await symlink(join(pkg, "patterns", "a.hbs"), join(pkg, "patterns", "b.hbs"));
  // A package's folder reached through a link in the project (a `file:` dependency).
  await mkdir(join(project, "node_modules"), { recursive: true });
  await symlink(pkg, join(project, "node_modules", "ds"));
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("linkLeaves", () => {
  const bounds = () => linkBounds(walked, project);

  it("lets a file through that is no link, and a link inside the walked folder or the project", async () => {
    for (const name of ["plain.md", "alias.md", "notes.md"]) expect(await linkLeaves(join(walked, name), bounds()), name).toBeNull();
  });

  it("refuses a link out of the project, to a folder above it, and to nothing", async () => {
    expect(await linkLeaves(join(walked, "secret.md"), bounds())).toEqual({ path: join(walked, "secret.md"), target: join(tmp, "secret.txt") });
    expect(await linkLeaves(join(walked, "up"), bounds())).toEqual({ path: join(walked, "up"), target: tmp });
    expect(await linkLeaves(join(walked, "gone.md"), bounds())).toEqual({ path: join(walked, "gone.md"), target: null });
  });

  it("answers the same synchronously", () => {
    for (const name of ["plain.md", "alias.md", "notes.md"]) expect(linkLeavesSync(join(walked, name), bounds()), name).toBeNull();
    expect(linkLeavesSync(join(walked, "secret.md"), bounds())?.target).toBe(join(tmp, "secret.txt"));
    expect(linkLeavesSync(join(walked, "gone.md"), bounds())?.target).toBeNull();
    expect(linkLeavesSync(join(walked, "missing.md"), bounds())).toBeNull();
  });

  it("without a project, holds a link to the walked folder alone", async () => {
    expect(await linkLeaves(join(walked, "alias.md"), linkBounds(walked))).toBeNull();
    expect((await linkLeaves(join(walked, "notes.md"), linkBounds(walked)))?.target).toBe(join(project, "shared", "notes.md"));
  });

  it("follows a link inside a package walked through node_modules, outside the project", async () => {
    const walkedPkg = join(project, "node_modules", "ds", "patterns");
    expect(await linkLeaves(join(walkedPkg, "b.hbs"), linkBounds(walkedPkg, project))).toBeNull();
    expect(await linkLeaves(join(walkedPkg, "b.hbs"), linkBounds(join(pkg, "patterns"), project))).toBeNull();
  });
});

describe("filesWithin", () => {
  it("follows a link inside the bounds, file or folder, and never one out of them or back up into a folder it is in", async () => {
    const assets = join(tmp, "walk", "assets");
    await mkdir(join(assets, "icons"), { recursive: true });
    await save(join(assets, "icons", "a.svg"), "a");
    await symlink(join(assets, "icons"), join(assets, "linked"));
    await symlink(join(assets, "icons", "a.svg"), join(assets, "alias.svg"));
    await symlink(assets, join(assets, "icons", "self"));
    await symlink(join(tmp, "walk"), join(assets, "up"));
    await symlink(tmp, join(assets, "out"));
    expect(await filesWithin(assets, linkBounds(assets))).toEqual(
      [join(assets, "alias.svg"), join(assets, "icons", "a.svg"), join(assets, "linked", "a.svg")]);
    expect(await filesWithin(assets, linkBounds(assets), { folders: true })).toEqual(
      [join(assets, "alias.svg"), join(assets, "icons"), join(assets, "icons", "a.svg"), join(assets, "linked"), join(assets, "linked", "a.svg")]);
  });
});

describe("refusedLinkMessage", () => {
  it("names the target from the project's root, or says the link leads nowhere", () => {
    expect(refusedLinkMessage("pages/secret.md", { path: "", target: join(tmp, "secret.txt") }, project)).toBe(
      "pages/secret.md is a link to ../secret.txt, outside the project: Pattern Dump reads only files inside the project, "
      + "so it is left out; copy the file in, or remove the link");
    expect(refusedLinkMessage("pages/gone.md", { path: "", target: null }, project)).toBe(
      "pages/gone.md is a link to nothing: Pattern Dump reads only files inside the project, so it is left out; copy the file in, or remove the link");
    expect(refusedLinkMessage("assets/up", { path: "", target: project, above: true }, project, "its asset folder")).toBe(
      "assets/up is a link to ., a folder it is in itself: Pattern Dump reads only files inside its asset folder, so it is left out; "
      + "copy the file in, or remove the link");
  });
});

describe("isInside", () => {
  it("is true for the root and below it, false for its parent and for a sibling sharing its name as a prefix", () => {
    expect(isInside("/a/assets", "/a/assets")).toBe(true);
    expect(isInside("/a/assets/..x", "/a/assets")).toBe(true);
    expect(isInside("/a", "/a/assets")).toBe(false);
    expect(isInside("/a/assets-other/x", "/a/assets")).toBe(false);
  });
});

describe("slashRelative", () => {
  it("puts / between the segments of a Windows path", () => {
    expect(slashRelative("C:\\site\\src\\patterns", "C:\\site\\src\\patterns\\pages\\example.hbs", win32)).toBe("pages/example.hbs");
    expect(slashRelative("/site/src/patterns", "/site/src/patterns/pages/example.hbs")).toBe("pages/example.hbs");
  });
});
