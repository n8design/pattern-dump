// The diagnostics artifact is replaced in one step: a reader during a write sees the previous artifact,
// whole, never part of the new one. Produced by making each write pause half-way, with only half its text
// on disk, while the test reads the artifact; no timing involved.
// Writes of one artifact take turns, and one that fails is a warning, never a failed audit (#435).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// While `held` is set, a write puts half its text on disk and waits for `release` before the rest.
const gate = vi.hoisted(() => ({ held: false, release: (): void => {}, paused: (): void => {} }));
const renames = vi.hoisted(() => ({ now: 0, most: 0, fail: 0 }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs/promises")>();
  const writeFile = (async (path: Parameters<typeof fs.writeFile>[0], data: string, ...rest: unknown[]) => {
    if (!gate.held || typeof data !== "string") return (fs.writeFile as (...a: unknown[]) => Promise<void>)(path, data, ...rest);
    await fs.writeFile(path, data.slice(0, Math.floor(data.length / 2)));
    await new Promise<void>(resolve => { gate.release = resolve; gate.paused(); });
    await fs.writeFile(path, data);
  }) as typeof fs.writeFile;
  // Counts the renames under way at once, each kept open for a few turns of the event loop; fails the next `fail` of them.
  const rename: typeof fs.rename = async (from, to) => {
    renames.most = Math.max(renames.most, ++renames.now);
    try {
      for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
      if (renames.fail > 0 && renames.fail--) throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" });
      await fs.rename(from, to);
    } finally { renames.now--; }
  };
  return { ...fs, writeFile, rename, default: { ...fs, writeFile, rename } };
});

const { persistSlices, readDiagnosticsArtifact } = await import("../src/diagnostics.js");
const { pdScratchDir } = await import("../src/scratch.js");

let root = "";
beforeAll(async () => { root = await mkdtemp(join(tmpdir(), "pd-artifact-write-")); });
afterAll(async () => {
  if (!root) return;
  await rm(pdScratchDir(root), { recursive: true, force: true });
  await rm(root, { recursive: true, force: true });
});

describe("the diagnostics artifact, while it is written", () => {
  it("reads as the previous artifact, whole, never as part of the new one", async () => {
    await persistSlices(root, new Map());
    expect(await readDiagnosticsArtifact(root)).not.toBeNull();

    gate.held = true;
    const paused = new Promise<void>(resolve => { gate.paused = resolve; });
    const writing = persistSlices(root, new Map());
    await paused;
    // Half of the new text is on disk somewhere; the artifact a reader finds is still whole.
    const during = await readDiagnosticsArtifact(root);
    gate.held = false;
    gate.release();
    await writing;
    expect(during).not.toBeNull();
    expect(await readDiagnosticsArtifact(root)).not.toBeNull();
    // And nothing is left beside it.
    expect((await readdir(pdScratchDir(root))).filter(f => f.endsWith(".tmp"))).toEqual([]);
  });
});

describe("writes of one artifact", () => {
  const slices = (id: string) => new Map([[id, { audit: { node: { id, render: "ok" as const }, occurrences: [] }, hash: id, includes: [] }]]);

  it("take turns: never two renames at once, and the last one's content stays", async () => {
    renames.most = 0;
    await Promise.all(["a", "b", "c", "d"].map(id => persistSlices(root, slices(id))));
    expect(renames.most).toBe(1);
    expect(Object.keys((await readDiagnosticsArtifact(root))!.hashes)).toEqual(["d"]);
  });

  it("are tried again when the file is held for a moment, and nothing is said", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      renames.fail = 2;
      await persistSlices(root, slices("held"));
      expect(renames.fail).toBe(0);
      expect(Object.keys((await readDiagnosticsArtifact(root))!.hashes)).toEqual(["held"]);
      expect(warn).not.toHaveBeenCalled();
    } finally { renames.fail = 0; warn.mockRestore(); }
  });

  it("that fail are said once, until one succeeds, and never fail the audit", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      renames.fail = Infinity;
      await persistSlices(root, new Map());
      await persistSlices(root, new Map());
      expect(warn.mock.calls.map(c => String(c[0]))).toEqual([expect.stringContaining("its cache couldn't be saved, so the next start has more to audit: EPERM")]);
      renames.fail = 0;
      await persistSlices(root, new Map());
      renames.fail = Infinity;
      await persistSlices(root, new Map());
      expect(warn).toHaveBeenCalledTimes(2);
      expect((await readdir(pdScratchDir(root))).filter(f => f.endsWith(".tmp"))).toEqual([]);
    } finally { renames.fail = 0; warn.mockRestore(); }
  });
});
