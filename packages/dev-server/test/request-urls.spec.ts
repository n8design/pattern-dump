// Every request pd dev gets is answered, and none ends the server: an address that can't be read as a URL is a 400,
// wherever it is read (first, on the site's host, after the base path is taken off, and before a mount is looked
// up), and the server answers the next request as before. Sent raw, so the address reaches the server as written.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfig, type PatternDumpConfig } from "@pattern-dump/config";
import { startDevServer, type DevServer } from "../src/index.js";
import { handleRequest, type RouteContext } from "../src/routes.js";
import benchConfig from "../../../mounts-bench/site/pattern-dump.config.js";
import { writeImages } from "../../../mounts-bench/make-images.js";

const bench = fileURLToPath(new URL("../../../mounts-bench/", import.meta.url));
let tmp = "", server: DevServer;

/** Everything the server sends for `target` sent as written, on `host`, until it closes the connection. */
const raw = (port: number, target: string, host = "localhost") => new Promise<string>(resolve => {
  const socket = connect(port, "127.0.0.1", () => socket.write(`GET ${target} HTTP/1.1\r\nHost: ${host}:${port}\r\nConnection: close\r\n\r\n`));
  let text = "";
  socket.on("data", (c: Buffer) => { text += c.toString("latin1"); });
  // Written, never ended: a client that closes its side first gets no answer to a request that takes a while.
  socket.on("close", () => resolve(text));
  // A connection the server cuts off is an answer too: what came before the cut.
  socket.on("error", () => resolve(text));
});
/** The status line's code for `target`, or 0 for none. */
const status = async (port: number, target: string, host: string) => Number(/^HTTP\/1\.1 (\d{3})/.exec(await raw(port, target, host))?.[1] ?? 0);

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

describe("a request whose handling throws", () => {
  /** A server whose every request meets a context that throws when read, after `before` has run on the response. */
  async function serving(before: (res: ServerResponse) => void): Promise<{ port: number; settled: Promise<void>[]; close: () => Promise<void> }> {
    const settled: Promise<void>[] = [];
    const http = createServer((req, res) => {
      const ctx = { get cfg(): never { before(res); throw new Error("a fault in the handler"); } } as unknown as RouteContext;
      settled.push(handleRequest(req, res, ctx));
    });
    await new Promise<void>(r => http.listen(0, "127.0.0.1", r));
    return { port: (http.address() as AddressInfo).port, settled, close: () => new Promise(r => http.close(() => r())) };
  }
  const quiet = () => [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "error").mockImplementation(() => {})];

  it("is a 500 when nothing was sent, named in the terminal, and the handler's promise resolves", async () => {
    const spies = quiet();
    const s = await serving(() => {});
    try {
      expect(await status(s.port, "/", "localhost")).toBe(500);
      await expect(Promise.all(s.settled)).resolves.toBeDefined();
      expect(spies.flatMap(sp => sp.mock.calls).map(c => c.join(" ")).join("\n")).toContain("Unhandled request error:");
    } finally { await s.close(); for (const sp of spies) sp.mockRestore(); }
  });

  it("is cut off when the response had begun, and left alone when it had ended", async () => {
    const spies = quiet();
    const begun = await serving(res => { res.writeHead(200, { "Content-Type": "text/plain" }); res.write("part"); });
    const ended = await serving(res => { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("whole"); });
    try {
      expect(await raw(begun.port, "/")).not.toMatch(/\r\n0\r\n\r\n$/); // no last chunk: cut off
      expect(await raw(ended.port, "/")).toMatch(/whole\r\n0\r\n\r\n$/);
      await expect(Promise.all([...begun.settled, ...ended.settled])).resolves.toBeDefined();
    } finally { await begun.close(); await ended.close(); for (const sp of spies) sp.mockRestore(); }
  });
});
