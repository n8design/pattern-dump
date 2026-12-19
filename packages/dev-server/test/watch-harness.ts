// A harness for watcher specs: a served project, its HMR socket's messages, and acts on its files, with
// no waiting for quiet. The dev-server calls the test-only hook `__testOnly_onEventHandled` when each
// watcher event's handler has finished. A step waits until the events its act causes are handled, then
// for its barrier: a `.__testOnly_barrier` file (a dotfile, which every reader of a folder skips) in every watched folder (the project's and each linked
// package's), all edited, all handled (the watcher reports them and handles nothing), and then no handler
// still running. The OS orders events within a folder, not across folders, hence one per folder. Then a
// socket ping: frames on one socket arrive in order, so every message sent so far has arrived. Files are
// written with save() (test-support/save.ts), so each save appears in one event. A barrier file is edited
// with a one-character append: no truncate, so no emptied file in between, and always a change.
//
// The same barrier, across processes: with PD_TEST_HOOKS=1 a live pd dev serves POST /_pd/__test/settle
// (watch.ts settle, routes.ts). It appends to the barrier in every folder it watches and answers 204 once
// those writes, and every change before them, are handled, the queue empty and no recheck or new-folder scan
// pending: by then every reload message for those changes has been sent. Without the flag the route does not
// exist. It is not part of the dev-server protocol (not in contracts). The storefront Playwright specs call
// it before each test (storefront-bench/e2e/fixtures.ts). Barriers send no message, are ignored by git, and
// never reach pd build output.
import { appendFile, readFile, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join, realpathSync, relative, toPosix } from "@pattern-dump/contracts/path";
import WebSocket from "ws";
import type { PatternDumpConfig } from "@pattern-dump/config";
import type { DevServer, DevServerOptions } from "@pattern-dump/dev-server";
import { startOnFreeWsPort } from "./free-ports.js";
import { loadPatternPackages } from "../src/packages.js";
import { resolveServerConfig } from "../src/server-config.js";
import { watchedRoots } from "../src/watch-roots.js";
import { observeSaves, save } from "../../../test-support/save.js";

/** The barrier's file: in every watched folder, reported by the watcher and never handled. */
const BARRIER = ".__testOnly_barrier";

// Every watcher event handled, from every server in this process, as the hook reports it. An event the
// watcher skipped as a repeat of the last one handled is not in it: nothing was handled. It is in `turns`.
type Handled = { event: string; path: string; stillRunning: number; stamp: string | null };
export const handled: Handled[] = [];
// Every event whose turn is over, handled or skipped, in order: what the barrier's "no handler still running"
// is read from, since a skip ends a turn too.
type Turn = Handled & { skipped: boolean };
const turns: Turn[] = [];
let waiters: Array<() => void> = [];
(globalThis as { __testOnly_onEventHandled?: (event: string, path: string, stillRunning: number, stamp: string | null, skipped: boolean) => void })
  .__testOnly_onEventHandled = (event, path, stillRunning, stamp, skipped) => {
    turns.push({ event, path, stillRunning, stamp, skipped: skipped === true });
    if (skipped !== true) handled.push({ event, path, stillRunning, stamp });
    const ws = waiters; waiters = []; ws.forEach(w => w());
  };

/** How long a latch waits before it fails, saying what it waited for: well under a test's timeout. */
export const LATCH_MS = 5_000;

/** A file's stamp as the watcher reads it (watch.ts, `seenNow`): inode, change and modification times, size.
 *  Null for a file that is gone. If the watcher's formula changes, the step specs fail on it, by name. */
export async function diskStamp(path: string): Promise<string | null> {
  try { const s = await stat(path); return `${s.ino}:${s.ctimeMs}:${s.mtimeMs}:${s.size}`; } catch { return null; }
}

/**
 * Whether the last write of a file is handled: the stamp the watcher read at the last handling of it equals
 * the file's stamp on disk now (both null for a file that is gone). `stamps` are the stamps of its handlings
 * in order; none yet is not settled. It is not "no later event has come", which is only a sleep in other
 * words: a later write that has not been reported yet makes the disk's stamp differ, and that is what is waited for.
 */
export function isSettled(stamps: Array<string | null>, onDisk: string | null): boolean {
  return stamps.length > 0 && stamps[stamps.length - 1] === onDisk;
}

/**
 * Resolve when `test` holds over the handled events, checked on each new one. Rejects after `LATCH_MS`
 * with `what()`: what it waited for and what arrived instead.
 */
export function whenHandled(test: () => boolean, what: () => string = () => "the expected events"): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      waiters = waiters.filter(w => w !== check);
      reject(new Error(`latch: not handled within ${LATCH_MS} ms: ${what()}`));
    }, LATCH_MS);
    const check = () => {
      if (done) return;
      if (test()) { done = true; clearTimeout(timer); resolve(); } else waiters.push(check);
    };
    check();
  });
}

const servers: DevServer[] = [];
const sockets: WebSocket[] = [];
/** Close every server and socket the harness opened, and remove the hook. */
export async function closeAll(): Promise<void> {
  for (const ws of sockets) ws.close();
  await Promise.all(servers.map(s => s.close()));
  delete (globalThis as { __testOnly_onEventHandled?: unknown }).__testOnly_onEventHandled;
}

/** A served project: its socket's messages, and the acts a case can take on it. */
export class Bench {
  messages: string[] = [];
  private ws!: WebSocket;
  private port = 0;
  private live = 0;
  private server: DevServer | undefined;
  /** One barrier file per watched folder. */
  private barriers: string[] = [];
  /** The paths the act of the step running has written or removed, while there is one. */
  private touched: Set<string> | undefined;
  /** `component`: the one the workbench has open, or null for no workbench at all. */
  constructor(readonly root: string, private readonly component: string | null) {}

  /** `opts`: further server options (the watched config file, say); the ports are the harness's. */
  async start(cfg: PatternDumpConfig, opts: Omit<DevServerOptions, "port" | "wsPort"> = {}): Promise<void> {
    // The folders the watcher will watch, as it finds them.
    const rc = resolveServerConfig(cfg, this.root, {}, loadPatternPackages(cfg.packages, this.root));
    const w = watchedRoots(rc);
    const folders = [
      ...w.patterns, ...w.styles.map(r => r.dir), ...w.themes, ...w.scripts, ...w.data, ...w.assets,
      ...w.helpers.map(h => h.scope), ...(rc.storefront?.pagesDir ? [rc.storefront.pagesDir] : []),
    ].filter(d => existsSync(d));
    this.barriers = [...new Set(folders)].map(d => join(d, BARRIER));
    for (const file of this.barriers) await save(file, "");
    const { server, wsPort } = await startOnFreeWsPort(cfg, this.root, 5, opts);
    this.live = wsPort;
    this.server = server;
    servers.push(server);
    this.port = server.port;
    this.ws = new WebSocket(`ws://127.0.0.1:${wsPort}`);
    sockets.push(this.ws);
    // Normalised for comparison: cache-busters, this project's folder, and the live-reload generation (its
    // own specs check that), which differ on every run.
    this.ws.on("message", (data: Buffer) => this.messages.push(data.toString().replace(/\?v=\d+/g, "?v=<t>")
      .replace(/,"generation":"[^"]*"/g, "").split(this.root).join("<root>")));
    await new Promise<void>((resolve, reject) => { this.ws.once("open", () => resolve()); this.ws.once("error", reject); });
  }

  /** Close this project's socket and server now, rather than with the rest at closeAll: a spec that starts
   *  one per case does not keep them all open, with their watchers and ports, until its end. */
  async close(): Promise<void> {
    this.ws?.close();
    if (this.ws) sockets.splice(sockets.indexOf(this.ws), 1);
    if (this.server) {
      servers.splice(servers.indexOf(this.server), 1);
      await this.server.close();
      this.server = undefined;
    }
  }

  /** The live-reload socket's port, for a socket a spec opens itself. */
  get wsPort(): number { return this.live; }
  /** The server's address, for requests a spec makes itself. */
  get origin(): string { return `http://127.0.0.1:${this.port}`; }
  at(rel: string): string { return join(this.root, rel); }
  /** Whether a watched path is in this project, by either form of its folder: a linked package is watched
   *  from its real path, and the folder may itself sit behind a link (macOS's /var → /private/var). */
  owns(path: string): boolean { return this.forms().some(f => path.startsWith(f + "/")); }
  /** A watched path, relative to this project's folder in whichever form it matches. */
  rel(path: string): string { return relative(this.forms().find(f => path.startsWith(f + "/"))!, path); }
  private forms(): string[] { return [this.root, realpathSync(this.root)]; }

  /** `text` appended to a file, as one save of the whole file. */
  async edit(rel: string, text: string): Promise<void> { await save(this.at(rel), `${await readFile(this.at(rel), "utf8")}${text}`); }
  async remove(rel: string): Promise<void> { await rm(this.at(rel), { recursive: true }); this.touched?.add(this.at(rel)); }
  /** A new file, saved in one step, so it appears complete, in one event. */
  create(rel: string, text: string): Promise<void> { return save(this.at(rel), text); }

  /** The workbench asks for its component again, as it does after every reload (with none open, nothing). */
  async reopen(): Promise<void> {
    if (this.component !== null) await fetch(`http://127.0.0.1:${this.port}/api/component/${this.component}`);
  }

  /** The events handled for this project since `from`, as [event, path in the project], the sentinel's left out. */
  handledSince(from: number): string[][] {
    return handled.slice(from).filter(h => this.owns(h.path) && basename(h.path) !== BARRIER)
      .map(h => [h.event, this.rel(h.path)]);
  }

  /** Until every event so far is handled and every message sent so far has arrived. */
  async barrier(): Promise<void> {
    const from = turns.length;
    for (const file of this.barriers) await appendFile(file, ".");
    const mine = (h: Handled) => this.owns(h.path);
    const wanted = this.barriers.map(f => this.rel(f));
    await whenHandled(() => {
      const after = turns.slice(from);
      // The last barrier file handled (a skipped one is a late repeat of an earlier append, not this one), then
      // a moment with no handler running, at the end of any turn, a skipped one too.
      const seen = wanted.map(rel => after.findIndex(h => !h.skipped && mine(h) && this.rel(h.path) === rel));
      if (seen.some(i => i < 0)) return false;
      return after.slice(Math.max(...seen)).some(h => mine(h) && h.stillRunning === 0);
    }, () => `barrier: ${JSON.stringify(wanted)} each handled, then no handler still running; turns since: ${JSON.stringify(turns.slice(from).filter(mine).map(h => [h.event, this.rel(h.path), h.stillRunning, ...(h.skipped ? ["skipped"] : [])]))}`);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`latch: no pong within ${LATCH_MS} ms`)), LATCH_MS);
      this.ws.once("pong", () => { clearTimeout(timer); resolve(); });
      this.ws.ping();
    });
  }

  /**
   * Act, wait until the last write of every file the act touched is handled, then the barrier; its messages
   * and events. A file is touched by `save` (so by `create` and `edit`), `saveInTwoSteps` and `remove`.
   * "Handled" is `isSettled`: the stamp the watcher last read of the file is the one it has on disk now.
   *
   * `events` is optional. Left out, nothing is declared and nothing can be declared wrongly. Given, the step
   * waits for those events only, as it always did (so an act that writes where nothing is watched can say
   * `[]`, and one that makes a folder can name its `addDir`), and the case asserts the events it got.
   */
  async step(act: () => Promise<void>, events?: string[][]): Promise<{ messages: string[]; events: string[][] }> {
    await this.reopen();
    await this.barrier();
    const from = this.messages.length;
    const hFrom = handled.length;
    const touched = new Set<string>();
    this.touched = touched;
    const stopObserving = observeSaves(saved => { const path = toPosix(saved); if (this.owns(path)) touched.add(path); });
    try { await act(); } finally { stopObserving(); this.touched = undefined; }
    const onDisk = new Map<string, string | null>();
    if (!events) for (const rel of new Set([...touched].map(p => this.rel(p)))) onDisk.set(rel, await diskStamp(this.at(rel)));
    const stampsOf = (rel: string) => handled.slice(hFrom).filter(h => this.owns(h.path) && this.rel(h.path) === rel).map(h => h.stamp);
    await whenHandled(
      () => (events ?? []).every(([event, rel]) => handled.slice(hFrom).some(h => h.event === event && this.owns(h.path) && this.rel(h.path) === rel))
        && [...onDisk].every(([rel, stamp]) => isSettled(stampsOf(rel), stamp)),
      () => `expected ${events ? JSON.stringify(events) : "the last write of each touched file"} handled${events ? "" : `, as on disk now ${JSON.stringify([...onDisk])}`}; handled: ${JSON.stringify(handled.slice(hFrom).filter(h => this.owns(h.path)).map(h => [h.event, this.rel(h.path), h.stamp]))}`,
    );
    await this.barrier();
    const messages = this.messages.slice(from).filter(m => !m.startsWith('{"type":"hello"')).sort();
    return { messages, events: this.handledSince(hFrom) };
  }
}
