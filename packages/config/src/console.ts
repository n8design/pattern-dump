// @pattern-dump/config/console
// The console lines PD prints: each starts with the label of its source ("[sass] CSS updated: base.scss"), and four
// labels and the severity words get a colour where the output takes colour. Whether it does is Node's own decision
// (FORCE_COLOR, NO_COLOR, NODE_DISABLE_COLORS, TERM and the stream), made here from the stream and the environment
// given, so the line builders are pure and testable with an explicit Terminal. Named colours go through
// util.styleText; the orange and the darker colours for a light background are raw SGR sequences, since styleText
// takes no 256-colour or 24-bit code on Node 22.
import { styleText } from "node:util";
import { WriteStream } from "node:tty";

/** Where a line comes from. `reload` is a reload with no single source (a config change, the watcher itself). */
export type Source = "ts" | "sass" | "reload" | "components" | "site" | "images" | "audit" | "mcp" | "pd";

/** What an output stream takes: colour on or off, its colour depth in bits, whether it is a terminal, and whether
 *  that terminal has a light background (useBackground()). */
export interface Terminal {
  colour: boolean;
  depth: 1 | 4 | 8 | 24;
  tty: boolean;
  light?: boolean;
}

// The terminal's background, as pd dev found it at start (backgroundTheme()); unknown until then, and in every
// other command.
let background: Theme | undefined;

/** Say what the terminal's background is, for every line printed after: on a light one, the colours are darker. */
export function useBackground(theme: Theme | undefined): void {
  background = theme;
}

type Stream = Pick<NodeJS.WriteStream, "isTTY"> & Partial<Pick<NodeJS.WriteStream, "getColorDepth">>;

/**
 * What `stream` takes under `env`. Colour follows Node's own rule for util.styleText: with FORCE_COLOR set, the
 * environment decides whatever the stream is (Playwright and Nx set it for pipes); otherwise only a terminal with
 * more than 2 colours gets colour.
 */
export function terminal(stream: Stream = process.stdout, env: NodeJS.ProcessEnv = process.env): Terminal {
  const tty = stream.isTTY === true;
  const forced = env["FORCE_COLOR"] !== undefined;
  let depth: number = 1;
  if (tty && typeof stream.getColorDepth === "function") depth = stream.getColorDepth(env);
  else if (tty || forced) depth = WriteStream.prototype.getColorDepth.call(undefined, env);
  const colour = (forced || tty) && depth > 2;
  return { colour, depth: colour ? (depth as Terminal["depth"]) : 1, tty, ...(tty && background === "light" ? { light: true } : {}) };
}

type Named = "blue" | "magenta" | "cyan" | "yellow" | "red";
const STYLE: Partial<Record<Source, Named>> = { ts: "blue", sass: "magenta", components: "cyan" };

/** On a light background the named colours are too pale: each has a darker one of the same hue, at least 4.5:1 on
 *  white (the error red 7:1), 24-bit and the nearest of the 256 colours. With 16 colours, the terminal's own. */
const LIGHT: Record<Named | "orange", { rgb: string; n256: number }> = {
  blue: { rgb: "44;103;255", n256: 27 }, // #2c67ff 4.68:1; 27 5.15:1
  magenta: { rgb: "206;3;206", n256: 163 }, // #ce03ce 4.64:1; 163 4.66:1
  cyan: { rgb: "4;130;130", n256: 23 }, // #048282 4.65:1; 23 7.49:1
  orange: { rgb: "180;94;1", n256: 130 }, // #b45e01 4.62:1; 130 4.71:1
  yellow: { rgb: "121;121;2", n256: 58 }, // #797902 4.62:1; 58 6.72:1
  red: { rgb: "181;3;2", n256: 124 }, // #b50302 7.05:1; 124 7.44:1
};

/** The SGR foreground for `name`'s light-background colour, where `t` is a light terminal with 256 colours or more. */
function lightFg(name: keyof typeof LIGHT, t: Terminal): string | undefined {
  if (!t.colour || !t.light) return undefined;
  const c = LIGHT[name];
  return t.depth === 24 ? `38;2;${c.rgb}` : t.depth === 8 ? `38;5;${c.n256}` : undefined;
}

/** `text` in the named colour: the darker one on a light terminal, else the terminal's own (util.styleText). */
function hue(name: Named, text: string, t: Terminal): string {
  const fg = lightFg(name, t);
  return fg ? `\x1b[${fg}m${text}\x1b[39m` : styleText(name, text, { validateStream: false });
}
const bold = (text: string): string => styleText("bold", text, { validateStream: false });

/** `[source]`, bold and coloured for ts, sass, reload and components where `t` takes colour; plain otherwise.
 *  The other labels stay plain: `[site]`, `[images]`, `[audit]`, `[mcp]`, `[pd]`. */
export function label(source: Source, t: Terminal = terminal()): string {
  const text = `[${source}]`;
  if (!t.colour) return text;
  // Orange (256-colour 208) needs 256 colours and a terminal; else bright yellow.
  if (source === "reload") {
    const fg = lightFg("orange", t);
    if (fg) return `\x1b[1;${fg}m${text}\x1b[39;22m`;
    return t.tty && t.depth >= 8 ? `\x1b[1;38;5;208m${text}\x1b[39;22m` : styleText(["bold", "yellowBright"], text, { validateStream: false });
  }
  const style = STYLE[source];
  return style ? bold(hue(style, text, t)) : text;
}

/** One console line: the source's label, then the text; a text that starts with `error:` or `warning:` has that
 *  word in its severity's colour. At the error level the whole text is red (a leading `error:` bold too), at the
 *  warn level yellow, whatever its words: a problem stands out though its text doesn't name it one. The label keeps
 *  its own colour. */
export function line(source: Source, text: string, t: Terminal = terminal(), level: "info" | "warn" | "error" = "info"): string {
  const lead = /^(error:|warning:) /.exec(text)?.[1] as "error:" | "warning:" | undefined;
  if (level === "error" && t.colour) {
    const body = lead === "error:" ? `${bold(lead)}${text.slice(lead.length)}` : text;
    return `${label(source, t)} ${hue("red", body, t)}`;
  }
  if (level === "warn" && t.colour) return `${label(source, t)} ${hue("yellow", text, t)}`;
  return `${label(source, t)} ${lead ? `${severity(lead, t)}${text.slice(lead.length)}` : text}`;
}

/** A severity word, red and bold, yellow or green where `t` takes colour (red and yellow darker on a light
 *  terminal). The word is always there. */
export function severity(word: "error:" | "warning:" | "passed", t: Terminal = terminal()): string {
  if (!t.colour) return word;
  if (word === "error:") return bold(hue("red", word, t));
  if (word === "warning:") return hue("yellow", word, t);
  return styleText("green", word, { validateStream: false });
}

/** The flame after a line that reloads the preview: only where colour is on and the output is a terminal. */
export function flame(t: Terminal = terminal()): string {
  return t.colour && t.tty ? " \u{1F525}" : "";
}

/**
 * Print one line through the console (so a spy on console.* sees it): info on console.log, decided for stdout; warn
 * and error on console.warn / console.error, decided for stderr. `rest` goes after the line, as console.* prints it
 * (an error with its stack).
 */
export function say(source: Source, text: string, level: "info" | "warn" | "error" = "info", ...rest: unknown[]): void {
  if (level === "info") console.log(line(source, text, terminal(process.stdout)), ...rest);
  else if (level === "warn") console.warn(line(source, text, terminal(process.stderr), "warn"), ...rest);
  else console.error(line(source, text, terminal(process.stderr), "error"), ...rest);
}

/** The brand colour on dark terminals (lime) and light ones (berry): 24-bit, and the nearest of the 256 colours. */
const BRAND = {
  dark: { rgb: "200;241;59", n256: 191 },
  light: { rgb: "176;18;78", n256: 125 },
} as const;

/** The terminal's background, as backgroundTheme() found it; undefined when it couldn't be told. */
export type Theme = "dark" | "light";

/**
 * `pd dev`'s start line: `<pd>` bold and italic in the brand colour (lime on dark, berry on light; 24-bit, else the
 * nearest 256 colour, else bold in the terminal's own colour), then `pattern-dump <version>` and the address. The
 * colour needs a terminal and its background; with neither it is `<pd>` bold and italic, and plain where colour is off.
 */
export function brand(version: string, address: string, t: Terminal = terminal(), theme?: Theme): string {
  const rest = ` pattern-dump ${version} · ${address}`;
  if (!t.colour) return `<pd>${rest}`;
  const c = theme && t.tty ? BRAND[theme] : undefined;
  const fg = c && t.depth === 24 ? `;38;2;${c.rgb}` : c && t.depth === 8 ? `;38;5;${c.n256}` : "";
  return `\x1b[1;3${fg}m<pd>\x1b[${fg ? "39;" : ""}23;22m${rest}`;
}

/** What backgroundTheme() reads and writes: the terminal's input and output. */
export interface TerminalPair {
  input: NodeJS.ReadableStream & { isTTY?: boolean; isRaw?: boolean; setRawMode?: (raw: boolean) => unknown };
  output: { isTTY?: boolean; write: (s: string) => unknown };
}

/** Dark or light from an OSC 11 reply (`rgb:RRRR/GGGG/BBBB`, 1 to 4 hex digits each): luminance below 0.5 is dark. */
export function themeOf(reply: string): Theme | undefined {
  const m = /\]11;rgb:([0-9a-f]{1,4})\/([0-9a-f]{1,4})\/([0-9a-f]{1,4})/i.exec(reply);
  if (!m) return undefined;
  const [r, g, b] = m.slice(1, 4).map(h => parseInt(h!, 16) / (16 ** h!.length - 1)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 ? "dark" : "light";
}

/** The keys a terminal in cooked mode turns into a signal; in raw mode they are plain bytes, so the query sends them. */
const SIGNAL_KEYS: ReadonlyArray<readonly [string, NodeJS.Signals]> = [["\x03", "SIGINT"], ["\x1c", "SIGQUIT"], ["\x1a", "SIGTSTP"]];
// eslint-disable-next-line no-control-regex -- the replies are escape sequences
const OSC11_REPLY = /\x1b\]11;[^\x07\x1b]*(?:\x07|\x1b\\)/;
// eslint-disable-next-line no-control-regex -- the replies are escape sequences
const DA1_REPLY = /\x1b\[\?[\d;]*c/;

/** What backgroundTheme() does besides the query: how long it keeps reading a reply that comes after the cap, and
 *  how a signal key pressed meanwhile is sent (to this process, as the terminal would have). */
export interface QueryOptions {
  drainMs?: number;
  signal?: (signal: NodeJS.Signals) => void;
}

/**
 * Ask the terminal for its background colour (OSC 11), with a DA1 query after it as the sentinel: every terminal
 * answers DA1, so one that ignores OSC 11 is known at once. Only where input and output are both a terminal, and not
 * under CI or TERM=dumb; input is in raw mode until DA1's answer has been read. `timeoutMs` caps the wait for the
 * theme; a reply still coming after it is read for up to `drainMs` more, in raw mode, so it never reaches the shell.
 * Ctrl+C, Ctrl+\ and Ctrl+Z pressed meanwhile are sent as their signals once the mode is back; other keys typed
 * meanwhile are put back on the input, without the replies. Undefined when nothing tells: the start line is then bold
 * in the terminal's own colour.
 */
export function backgroundTheme(
  pair: TerminalPair = { input: process.stdin, output: process.stdout }, timeoutMs = 200, env: NodeJS.ProcessEnv = process.env,
  { drainMs = 1000, signal = s => { process.kill(process.pid, s); } }: QueryOptions = {},
): Promise<Theme | undefined> {
  const { input, output } = pair;
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== "function" || env["CI"] || env["TERM"] === "dumb") {
    return Promise.resolve(undefined);
  }
  const wasRaw = input.isRaw === true;
  return new Promise(resolve => {
    let reply = "";
    let answered = false;
    let drain: ReturnType<typeof setTimeout> | undefined;
    const answer = (): void => { if (!answered) { answered = true; resolve(themeOf(reply)); } };
    const done = (pressed?: NodeJS.Signals): void => {
      clearTimeout(timer);
      clearTimeout(drain);
      input.off("data", onData);
      input.setRawMode!(wasRaw);
      input.pause();
      const typed = reply.replace(OSC11_REPLY, "").replace(DA1_REPLY, "");
      if (typed) input.unshift(Buffer.from(typed));
      answer();
      if (pressed) signal(pressed);
    };
    const onData = (d: Buffer | string): void => {
      let text = String(d);
      let pressed: NodeJS.Signals | undefined;
      for (const [key, sig] of SIGNAL_KEYS) {
        if (text.includes(key)) { pressed ??= sig; text = text.split(key).join(""); }
      }
      reply += text;
      // DA1's answer (ESC [ ? … c) comes after OSC 11's, or alone.
      if (pressed || DA1_REPLY.test(reply)) done(pressed);
    };
    const timer = setTimeout(() => {
      answer();
      drain = setTimeout(() => done(), drainMs);
    }, timeoutMs);
    input.setRawMode!(true);
    input.on("data", onData);
    input.resume();
    output.write("\x1b]11;?\x1b\\\x1b[c");
  });
}

/**
 * Clear the visible screen once, as Vite does: enough newlines to scroll what is on screen into the scrollback, then
 * the cursor home and the screen below it erased. The scrollback is never erased (no `ESC [3J`), so earlier output
 * stays there. Only on a terminal, not under CI or TERM=dumb; true when it cleared.
 */
export function clearScreen(
  stream: { isTTY?: boolean; rows?: number; write: (s: string) => unknown } = process.stdout, env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!stream.isTTY || env["CI"] || env["TERM"] === "dumb") return false;
  const rows = (stream.rows ?? 0) - 2;
  stream.write(`${rows > 0 ? "\n".repeat(rows) : ""}\x1b[1;1H\x1b[0J`);
  return true;
}
