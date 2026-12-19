import { describe, expect, it } from "vitest";
import { win32 } from "node:path";
import { isAbsolutePath, toPosix } from "./paths.js";

describe("toPosix", () => {
  it("turns a Windows path into forward slashes, the drive kept", () => {
    expect(toPosix(win32.join("C:\\", "proj", "src", "patterns", "atoms", "button.hbs"))).toBe("C:/proj/src/patterns/atoms/button.hbs");
    expect(toPosix("atoms\\button")).toBe("atoms/button");
    expect(toPosix("\\\\server\\share\\a")).toBe("//server/share/a");
  });

  it("leaves a POSIX path as it is", () => {
    for (const p of ["/home/me/a b/x.hbs", "atoms/button", "C:/proj/x", "", "."]) expect(toPosix(p)).toBe(p);
  });
});

describe("isAbsolutePath", () => {
  it.each([
    ["/home/me", true], ["C:/proj", true], ["c:/proj", true], [toPosix("\\\\server\\share"), true],
    ["atoms/button", false], ["C:proj", false], ["./x", false], ["", false],
  ])("%s → %s", (p, abs) => { expect(isAbsolutePath(p)).toBe(abs); });
});
