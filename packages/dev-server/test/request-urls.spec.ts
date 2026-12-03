// Every request pd dev gets is answered, and none ends the server: an address that can't be read as a URL is a 400,
// wherever it is read (first, on the site's host, after the base path is taken off, and before a mount is looked
// up), and the server answers the next request as before. Sent raw, so the address reaches the server as written.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { startDevServer, type DevServer } from "../src/index.js";
import benchConfig from "../../../mounts-bench/site/pattern-dump.config.js";
import { writeImages } from "../../../mounts-bench/make-images.js";

const bench = fileURLToPath(new URL("../../../mounts-bench/", import.meta.url));
let tmp = "", server: DevServer;

/** The status line's code for `target` sent as written, on `host`. */
const status = (port: number, target: string, host: string) => new Promise<number>((resolve, reject) => {
  const socket = connect(port, "127.0.0.1", () => socket.write(`GET ${target} HTTP/1.1\r\nHost: ${host}:${port}\r\nConnection: close\r\n\r\n`));
  let text = "";
  socket.on("data", (c: Buffer) => { text += c.toString("latin1"); });
  // Written, never ended: a client that closes its side first gets no answer to a request that takes a while.
  socket.on("end", () => resolve(Number(/^HTTP\/1\.1 (\d{3})/.exec(text)?.[1] ?? 0)));
  socket.on("error", reject);
});

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-request-urls-"));
  await cp(bench, tmp, { recursive: true, filter: src => !/[/\\](?:\.out|dist|node_modules)$/.test(src) });
  await writeImages(tmp);
  const cfg = validateConfig(benchConfig, "test");
  // Under a base path, with mounts: the two places beyond the first where the address is read again.
  const config: PatternDumpConfig = { ...cfg, site: { ...cfg.site!, url: "https://mounts.example.test/docs/" } };
  server = await startDevServer(config, join(tmp, "site"), { port: 0, wsPort: 0, live: false, today: "2026-11-25" });
}, 120_000);
afterAll(async () => {
  await server?.close();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

describe("an address that can't be read as a URL", () => {
  it("is a 400 on the workbench's host and on the site's, and the server answers the next request", async () => {
    for (const host of ["localhost", "live.localhost"]) {
      for (const target of ["//", "//[", "///", "//a:b@"]) {
        expect(await status(server.port, target, host), `${host} ${target}`).toBe(400);
      }
    }
    expect(await status(server.port, "/", "localhost")).toBe(200);
  });

  it("is a 400 when taking the base path off makes one", async () => {
    for (const target of ["/docs//", "/docs///", "/docs//["]) {
      expect(await status(server.port, target, "live.localhost"), target).toBe(400);
    }
    expect(await status(server.port, "/docs/", "live.localhost")).toBe(200);
  });
});
