// Tests that make a symbolic link. Windows lets an account make one only with Developer Mode on (or as an administrator),
// so where it doesn't, these tests are skipped, and the skipped name says why. Everywhere else they run, and a link that
// can't be made fails the test.
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "vitest";

function windowsRefusesLinks(): boolean {
  if (process.platform !== "win32") return false;
  const dir = mkdtempSync(join(tmpdir(), "pd-symlink-"));
  try {
    writeFileSync(join(dir, "file"), "");
    symlinkSync(join(dir, "file"), join(dir, "link"));
    return false;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EPERM") return true;
    throw e;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const refused = windowsRefusesLinks();
const WHY = " (skipped: Windows doesn't let this account make symbolic links; turn on Developer Mode)";

/** `describe` for a suite whose tests, or whose file's `beforeAll`, make a symbolic link. */
export const describeWithLinks = ((name: string, ...rest: [() => void]) =>
  refused ? describe.skip(`${name}${WHY}`, ...rest) : describe(name, ...rest)) as (name: string, fn: () => void) => void;

/** `it` for a test that makes a symbolic link. */
export const itWithLinks = ((name: string, ...rest: [() => void]) =>
  refused ? it.skip(`${name}${WHY}`, ...rest) : it(name, ...rest)) as typeof it;
