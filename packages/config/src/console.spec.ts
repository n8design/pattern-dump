import { describe, it, expect, vi, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { WriteStream } from "node:tty";
import { PassThrough } from "node:stream";
import { backgroundTheme, brand, clearScreen, flame, label, line, say, severity, terminal, themeOf, useBackground, type Source, type Terminal } from "./console.js";

const plain: Terminal = { colour: false, depth: 1, tty: false };
const term = (depth: Terminal["depth"]): Terminal => ({ colour: true, depth, tty: true });
const pipe = (depth: Terminal["depth"]): Terminal => ({ colour: true, depth, tty: false });
const light = (depth: Terminal["depth"]): Terminal => ({ colour: true, depth, tty: true, light: true });
/** A terminal whose depth Node works out from `env`, as a real one does. */
const fakeTty = { isTTY: true, getColorDepth: (env?: NodeJS.ProcessEnv) => WriteStream.prototype.getColorDepth.call(undefined, env) };
const notTty = { isTTY: false };

describe("terminal", () => {
  it("decides colour as Node's util.styleText does, for a pipe", () => {
    const cases: NodeJS.ProcessEnv[] = [
      {}, { FORCE_COLOR: "0" }, { FORCE_COLOR: "1" }, { FORCE_COLOR: "true" }, { FORCE_COLOR: "2" }, { FORCE_COLOR: "3" },
      { NO_COLOR: "1" }, { TERM: "dumb" }, { COLORTERM: "truecolor" },
    ];
    for (const extra of cases) {
      const env = { PATH: process.env["PATH"], ...extra };
      const node = execFileSync(process.execPath, ["-e", 'process.stdout.write(String(require("node:util").styleText("bold", "x") !== "x"))'],
        { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      expect({ env: extra, colour: terminal(notTty, env).colour }).toEqual({ env: extra, colour: node === "true" });
    }
  });

  it("a pipe: FORCE_COLOR gives its depth, nothing else gives colour", () => {
    expect(terminal(notTty, {})).toEqual(plain);
    expect(terminal(notTty, { COLORTERM: "truecolor", TERM: "xterm-256color" })).toEqual(plain);
    expect(terminal(notTty, { FORCE_COLOR: "0" })).toEqual(plain);
    expect(terminal(notTty, { FORCE_COLOR: "1" })).toEqual(pipe(4));
    expect(terminal(notTty, { FORCE_COLOR: "true" })).toEqual(pipe(4));
    expect(terminal(notTty, { FORCE_COLOR: "2" })).toEqual(pipe(8));
    expect(terminal(notTty, { FORCE_COLOR: "3" })).toEqual(pipe(24));
  });

  // Node gives 24 bits on Windows 10 and later whatever TERM says, so the depths TERM sets are checked elsewhere.
  it.skipIf(process.platform === "win32")("a terminal: its depth, and no colour under NO_COLOR, NODE_DISABLE_COLORS, TERM=dumb or FORCE_COLOR=0", () => {
    expect(terminal(fakeTty, { TERM: "xterm-256color" })).toEqual(term(8));
    expect(terminal(fakeTty, { TERM: "xterm-256color", COLORTERM: "truecolor" })).toEqual(term(24));
    expect(terminal(fakeTty, { TERM: "xterm" })).toEqual(term(4));
    expect(terminal(fakeTty, { TERM_PROGRAM: "Apple_Terminal", COLORTERM: "truecolor" })).toEqual(term(8));
    for (const env of [{ TERM: "xterm-256color", NO_COLOR: "1" }, { TERM: "xterm-256color", NODE_DISABLE_COLORS: "1" }, { TERM: "dumb" },
      { TERM: "xterm-256color", FORCE_COLOR: "0" }, {}]) {
      expect(terminal(fakeTty, env)).toEqual({ colour: false, depth: 1, tty: true });
    }
  });
});

describe("label and line", () => {
  const sources: Source[] = ["ts", "sass", "reload", "components", "site", "images", "audit", "mcp", "pd"];

  it("a leading error: or warning: in its severity's colour, never on the label; elsewhere in the text, plain", () => {
    expect(line("pd", "warning: pattern-dump.config.ts: storefront is now site", term(4)))
      .toBe("[pd] \x1b[33mwarning:\x1b[39m pattern-dump.config.ts: storefront is now site");
    expect(line("site", "error: x", plain)).toBe("[site] error: x");
    expect(line("site", "a page says error: x", term(4))).toBe("[site] a page says error: x");
  });

  it("at the error level, the text red whatever its words; at the warn level, yellow; plain where colour is off", () => {
    expect(line("site", "a page could not be stamped", term(4), "error")).toBe("[site] \x1b[31ma page could not be stamped\x1b[39m");
    expect(line("site", "a page could not be stamped", plain, "error")).toBe("[site] a page could not be stamped");
    expect(line("components", "HANDLE_COLLISION: x", term(4), "warn")).toBe("\x1b[1m\x1b[36m[components]\x1b[39m\x1b[22m \x1b[33mHANDLE_COLLISION: x\x1b[39m");
    expect(line("pd", "warning: a key", term(4), "warn")).toBe("[pd] \x1b[33mwarning: a key\x1b[39m");
    expect(line("components", "HANDLE_COLLISION: x", plain, "warn")).toBe("[components] HANDLE_COLLISION: x");
  });

  it("plain where colour is off", () => {
    for (const s of sources) expect(line(s, "text", plain)).toBe(`[${s}] text`);
  });

  it("four labels bold and coloured; the others plain", () => {
    expect(label("ts", term(8))).toBe("\x1b[1m\x1b[34m[ts]\x1b[39m\x1b[22m");
    expect(label("sass", term(8))).toBe("\x1b[1m\x1b[35m[sass]\x1b[39m\x1b[22m");
    expect(label("components", term(8))).toBe("\x1b[1m\x1b[36m[components]\x1b[39m\x1b[22m");
    for (const s of ["site", "images", "audit", "mcp", "pd"] as const) expect(label(s, term(24))).toBe(`[${s}]`);
    expect(line("sass", "CSS updated: base.scss", term(4))).toBe("\x1b[1m\x1b[35m[sass]\x1b[39m\x1b[22m CSS updated: base.scss");
  });

  it("[reload] orange on a terminal with 256 colours, bright yellow below that and in a pipe", () => {
    expect(label("reload", term(8))).toBe("\x1b[1;38;5;208m[reload]\x1b[39;22m");
    expect(label("reload", term(24))).toBe("\x1b[1;38;5;208m[reload]\x1b[39;22m");
    expect(label("reload", term(4))).toBe("\x1b[1m\x1b[93m[reload]\x1b[39m\x1b[22m");
    expect(label("reload", pipe(8))).toBe("\x1b[1m\x1b[93m[reload]\x1b[39m\x1b[22m");
    expect(label("reload", pipe(24))).toBe("\x1b[1m\x1b[93m[reload]\x1b[39m\x1b[22m");
  });
});

describe("severity", () => {
  it("the words stay; colour only adds", () => {
    expect(severity("error:", plain)).toBe("error:");
    expect(severity("warning:", plain)).toBe("warning:");
    expect(severity("passed", plain)).toBe("passed");
    expect(severity("error:", term(4))).toBe("\x1b[1m\x1b[31merror:\x1b[39m\x1b[22m");
    expect(severity("warning:", term(4))).toBe("\x1b[33mwarning:\x1b[39m");
    expect(severity("passed", pipe(4))).toBe("\x1b[32mpassed\x1b[39m");
  });
});

describe("flame", () => {
  it("only on a terminal with colour", () => {
    expect(flame(term(4))).toBe(" \u{1F525}");
    expect(flame(pipe(24))).toBe("");
    expect(flame(plain)).toBe("");
    expect(flame({ colour: false, depth: 1, tty: true })).toBe("");
  });
});

describe("on a light background", () => {
  const E = "\x1b[";
  it("24-bit: the four labels, the warning and the error in their darker colours", () => {
    const t = light(24);
    expect(label("ts", t)).toBe(`${E}1m${E}38;2;44;103;255m[ts]${E}39m${E}22m`);
    expect(label("sass", t)).toBe(`${E}1m${E}38;2;206;3;206m[sass]${E}39m${E}22m`);
    expect(label("components", t)).toBe(`${E}1m${E}38;2;4;130;130m[components]${E}39m${E}22m`);
    expect(label("reload", t)).toBe(`${E}1;38;2;180;94;1m[reload]${E}39;22m`);
    expect(line("pd", "HANDLE_COLLISION: x", t, "warn")).toBe(`[pd] ${E}38;2;121;121;2mHANDLE_COLLISION: x${E}39m`);
    expect(line("pd", "error: x", t, "error")).toBe(`[pd] ${E}38;2;181;3;2m${E}1merror:${E}22m x${E}39m`);
    expect(severity("warning:", t)).toBe(`${E}38;2;121;121;2mwarning:${E}39m`);
    expect(severity("error:", t)).toBe(`${E}1m${E}38;2;181;3;2merror:${E}39m${E}22m`);
  });

  it("256 colours: the nearest of the 256 for each", () => {
    const t = light(8);
    expect(label("ts", t)).toBe(`${E}1m${E}38;5;27m[ts]${E}39m${E}22m`);
    expect(label("sass", t)).toBe(`${E}1m${E}38;5;163m[sass]${E}39m${E}22m`);
    expect(label("components", t)).toBe(`${E}1m${E}38;5;23m[components]${E}39m${E}22m`);
    expect(label("reload", t)).toBe(`${E}1;38;5;130m[reload]${E}39;22m`);
    expect(line("pd", "x", t, "warn")).toBe(`[pd] ${E}38;5;58mx${E}39m`);
    expect(line("pd", "x", t, "error")).toBe(`[pd] ${E}38;5;124mx${E}39m`);
  });

  it("16 colours, or the background dark or unknown: the terminal's own colours, as before", () => {
    for (const t of [light(4), term(24), term(8)]) {
      expect(label("components", t)).toBe(`${E}1m${E}36m[components]${E}39m${E}22m`);
      expect(line("pd", "x", t, "warn")).toBe(`[pd] ${E}33mx${E}39m`);
    }
  });

  it("terminal() marks a terminal light once useBackground says so; a pipe never", () => {
    const env = { FORCE_COLOR: "3" };
    try {
      expect(terminal(fakeTty, env).light).toBeUndefined();
      useBackground("light");
      expect(terminal(fakeTty, env).light).toBe(true);
      expect(terminal(notTty, env).light).toBeUndefined();
      useBackground("dark");
      expect(terminal(fakeTty, env).light).toBeUndefined();
    } finally {
      useBackground(undefined);
    }
  });
});

describe("say", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("prints through console.log, console.warn and console.error", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    say("sass", "CSS updated");
    say("components", "dataDir not found: data", "warn");
    say("ts", "Unhandled request error", "error");
    const e = new Error("boom");
    say("pd", "Unhandled request error:", "error", e);
    expect(log.mock.calls).toEqual([["[sass] CSS updated"]]);
    expect(warn.mock.calls).toEqual([["[components] dataDir not found: data"]]);
    expect(error.mock.calls).toEqual([["[ts] Unhandled request error"], ["[pd] Unhandled request error:", e]]);
  });

  it("colours the label where the stream takes colour (FORCE_COLOR here: the spec's streams are pipes)", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("FORCE_COLOR", "1");
    try { say("sass", "CSS updated"); say("components", "error: a schema field", "error"); } finally { vi.unstubAllEnvs(); }
    expect(log.mock.calls).toEqual([["\x1b[1m\x1b[35m[sass]\x1b[39m\x1b[22m CSS updated"]]);
    expect(error.mock.calls).toEqual([["\x1b[1m\x1b[36m[components]\x1b[39m\x1b[22m \x1b[31m\x1b[1merror:\x1b[22m a schema field\x1b[39m"]]);
  });

  it("an error-level line is red after its label, a warn-level one yellow, though the text names neither", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("FORCE_COLOR", "1");
    try { say("site", "/about/:\n  - the page has no title", "error"); say("site", "a page without a title", "warn"); } finally { vi.unstubAllEnvs(); }
    expect(error.mock.calls).toEqual([["[site] \x1b[31m/about/:\n  - the page has no title\x1b[39m"]]);
    expect(warn.mock.calls).toEqual([["[site] \x1b[33ma page without a title\x1b[39m"]]);
  });
});

describe("brand", () => {
  const at = "http://localhost:4000/";
  it("plain where colour is off", () => {
    expect(brand("0.11.0", at, plain, "dark")).toBe("<pd> pattern-dump 0.11.0 · http://localhost:4000/");
  });
  it("lime on dark, berry on light: 24-bit, else the nearest 256 colour", () => {
    expect(brand("0.11.0", at, term(24), "dark")).toBe("\x1b[1;3;38;2;200;241;59m<pd>\x1b[39;23;22m pattern-dump 0.11.0 · http://localhost:4000/");
    expect(brand("0.11.0", at, term(24), "light")).toBe("\x1b[1;3;38;2;176;18;78m<pd>\x1b[39;23;22m pattern-dump 0.11.0 · http://localhost:4000/");
    expect(brand("0.11.0", at, term(8), "dark")).toBe("\x1b[1;3;38;5;191m<pd>\x1b[39;23;22m pattern-dump 0.11.0 · http://localhost:4000/");
    expect(brand("0.11.0", at, term(8), "light")).toBe("\x1b[1;3;38;5;125m<pd>\x1b[39;23;22m pattern-dump 0.11.0 · http://localhost:4000/");
  });
  it("bold and italic in the terminal's own colour: 16 colours, no background known, or a pipe", () => {
    const own = "\x1b[1;3m<pd>\x1b[23;22m pattern-dump 0.11.0 · http://localhost:4000/";
    expect(brand("0.11.0", at, term(4), "dark")).toBe(own);
    expect(brand("0.11.0", at, term(24))).toBe(own);
    expect(brand("0.11.0", at, pipe(24), "dark")).toBe(own);
  });
});

describe("themeOf", () => {
  it("reads 4, 2 and 1 hex digits per channel; luminance below 0.5 is dark", () => {
    expect(themeOf("\x1b]11;rgb:1e1e/1e1e/1e1e\x07")).toBe("dark");
    expect(themeOf("\x1b]11;rgb:2641/26e6/20bf\x1b\\")).toBe("dark");
    expect(themeOf("\x1b]11;rgb:ffff/ffff/ffff\x1b\\")).toBe("light");
    expect(themeOf("\x1b]11;rgb:f4/f4/f0\x07")).toBe("light");
    expect(themeOf("\x1b]11;rgb:0/0/0\x07")).toBe("dark");
    expect(themeOf("\x1b[?62;22c")).toBeUndefined();
  });
});

describe("backgroundTheme", () => {
  /** A terminal that answers the queries with `answer` (nothing when undefined), or not a terminal at all. */
  function pair(answer: string | undefined, tty = true, afterMs = 1) {
    const input = Object.assign(new PassThrough(), { isTTY: tty, isRaw: false, setRawMode: vi.fn(function (this: { isRaw: boolean }, raw: boolean) { input.isRaw = raw; }) });
    const written: string[] = [];
    const output = { isTTY: tty, write: (s: string) => { written.push(s); if (answer !== undefined) setTimeout(() => input.write(answer), afterMs); return true; } };
    return { input, output, written };
  }
  /** Resolves once `p`'s input is out of raw mode again (set on, then back off). */
  const restored = (p: ReturnType<typeof pair>): Promise<void> => vi.waitFor(() => { expect(p.input.setRawMode.mock.calls).toEqual([[true], [false]]); }, { timeout: 2000 });
  const left = (p: ReturnType<typeof pair>): string => String(p.input.read() ?? "");

  it("dark or light from the OSC 11 reply, then DA1; raw mode only while it waits", async () => {
    const dark = pair("\x1b]11;rgb:1e1e/1e1e/1e1e\x07\x1b[?62;22c");
    expect(await backgroundTheme(dark, 1000, {})).toBe("dark");
    expect(dark.written).toEqual(["\x1b]11;?\x1b\\\x1b[c"]);
    expect(dark.input.setRawMode.mock.calls).toEqual([[true], [false]]);
    expect(await backgroundTheme(pair("\x1b]11;rgb:ffff/ffff/ffff\x1b\\\x1b[?1;2c"), 1000, {})).toBe("light");
  });

  it("DA1 alone: undefined at once, without waiting out the cap", async () => {
    const started = Date.now();
    expect(await backgroundTheme(pair("\x1b[?62;22c"), 5000, {})).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("no reply: undefined after the cap, and raw mode off once the drain after it ends", async () => {
    const p = pair(undefined);
    expect(await backgroundTheme(p, 50, {}, { drainMs: 50 })).toBeUndefined();
    await restored(p);
  });

  it("a reply after the cap: undefined at the cap, then read in raw mode, so none of it is left as input", async () => {
    const p = pair("\x1b]11;rgb:1e1e/1e1e/1e1e\x07\x1b[?62;22c", true, 150);
    expect(await backgroundTheme(p, 20, {}, { drainMs: 2000 })).toBeUndefined();
    expect(p.input.isRaw).toBe(true);
    await restored(p);
    expect(left(p)).toBe("");
  });

  it("Ctrl+C while it waits: raw mode off, then SIGINT, as the terminal would have sent it", async () => {
    const p = pair("\x03", true, 1);
    const sent: string[] = [];
    const signal = vi.fn((s: string) => { sent.push(`${s}, raw ${String(p.input.isRaw)}`); });
    expect(await backgroundTheme(p, 1000, {}, { signal })).toBeUndefined();
    expect(sent).toEqual(["SIGINT, raw false"]);
  });

  it("keys typed while it waits are put back on the input, without the replies", async () => {
    const p = pair("ls\x1b]11;rgb:ffff/ffff/ffff\x1b\\\x1b[?1;2c");
    const signal = vi.fn();
    expect(await backgroundTheme(p, 1000, {}, { signal })).toBe("light");
    expect(left(p)).toBe("ls");
    expect(signal).not.toHaveBeenCalled();
  });

  it("never asks a pipe, CI or TERM=dumb", async () => {
    for (const [p, env] of [[pair("x", false), {}], [pair("x"), { CI: "1" }], [pair("x"), { TERM: "dumb" }]] as const) {
      expect(await backgroundTheme(p, 50, env)).toBeUndefined();
      expect(p.written).toEqual([]);
    }
  });
});

describe("clearScreen", () => {
  const screen = (isTTY: boolean, rows = 24) => { const written: string[] = []; return { isTTY, rows, written, write: (s: string) => { written.push(s); return true; } }; };
  it("on a terminal: rows - 2 newlines, then home and erase below; never the scrollback", () => {
    const s = screen(true, 5);
    expect(clearScreen(s, {})).toBe(true);
    expect(s.written).toEqual(["\n\n\n\x1b[1;1H\x1b[0J"]);
    expect(s.written.join("")).not.toContain("\x1b[3J");
  });
  it("writes nothing to a pipe, under CI or with TERM=dumb", () => {
    for (const [s, env] of [[screen(false), {}], [screen(true), { CI: "true" }], [screen(true), { TERM: "dumb" }]] as const) {
      expect(clearScreen(s, env)).toBe(false);
      expect(s.written).toEqual([]);
    }
  });
});
