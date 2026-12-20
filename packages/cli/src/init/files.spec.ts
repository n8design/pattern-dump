// The templates are read with LF line endings, so a package packed from a checkout with CRLF makes the same project.
import { afterEach, expect, it } from "vitest";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath, join } from "@pattern-dump/contracts/path";
import { readTemplates } from "./files.js";
import { save } from "../../../../test-support/save.js";

const shipped = fileURLToPath(new URL("../../templates", import.meta.url));
let tmp = "";
afterEach(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); tmp = ""; });

it("reads templates with CRLF as the same templates with LF", async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-templates-"));
  await cp(shipped, tmp, { recursive: true });
  for (const e of await readdir(tmp, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const file = join(e.parentPath, e.name);
    await save(file, (await readFile(file, "utf8")).replace(/\r?\n/g, "\r\n"));
  }
  const crlf = await readTemplates(tmp);
  expect(JSON.stringify(crlf)).not.toContain("\\r");
  expect(crlf).toEqual(await readTemplates(shipped));
  // Every shipped template is copied and written again: I/O that takes far longer beside other suites than alone.
}, 120_000);
