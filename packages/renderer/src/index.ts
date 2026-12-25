// @pattern-dump/renderer
// render(): Handlebars + data cascade (defaults ← variant ← live) + global flat-name partial registry.
// Helpers: {{id 'name'}} (ambient, named, deterministic, base-seeded, composition-spanning) + core generics + legacy shim.
// M4.1: Shiki syntax highlighter (initHighlighter / highlight / getShikiCSS / wrapWithCopyButton).
// M6: collectComponents (old folder-per-component walk) replaced by DiscoveryMap from RendererOptions.
//     When RendererOptions.discoveryMap is absent the renderer calls buildDiscoveryMap(patternsDir)
//     from @pattern-dump/discovery — never the old walk. No path reconstruction anywhere.
export { initHighlighter, highlight, getShikiCSS, getCodeCSS, codeKindOf, CODE_KINDS, wrapWithCopyButton, codeFigure, languageName, type CodeKind, type CodeFigure } from "./highlight";
export { unescapedOutputs, type UnescapedOutput } from "./unescaped";
export { itemsWrittenAsText, type ItemAsText } from "./item-text";
export { templateOutline } from "./template-outline";
export { checkSchemaExtensions, QUERY_OPTIONS, readExampleHeight, readLayoutMarker, readPreviewMode, readProseSlot, type ProseSlot, type SchemaExtensionContext, type SchemaExtensionProblem } from "./schema-extensions";
export { checkSchemaHelperNames, isHelperNameProblem, type SchemaHelperNameProblem } from "./schema-helper-names";
export { helperShadows, type HelperShadow } from "./helper-shadow";
export { inlineStyles, styleAttributes, type InlineStyle, type StyleAttribute } from "./inline-style";
export { parseJson, type ParsedJson } from "./json";
export { mergeDataAsPatternLab } from "./source-store";
import { helperShadows } from "./helper-shadow";
import { inlineStyles } from "./inline-style";
import { parseJson } from "./json";
import { shapeMismatchMessage, shapeMismatches, type ShapeNode } from "./shape-check";
import { tagShapeProblems } from "./tag-shape";
import { checkSchemaExtensions } from "./schema-extensions";
import { SLOT_KEY, withImageSlots, type ImageSlot } from "./image-slots";
import { checkSchemaHelperNames } from "./schema-helper-names";
import { createSourceStore, deepFreeze, mergeData, mergeDataAsPatternLab, PROTOTYPE_KEYS, templateKey, templateSpec, type SourceStore } from "./source-store";
import type {
  CreateRenderer, RendererOptions, Diagnostic, RenderMeta,
  ImageLookup, ImageSource, PatternLabCompat,
} from "@pattern-dump/contracts";
import { HtmlValidate } from "html-validate";
import Handlebars from "handlebars";
import { basename, isAbsolute, relative, sep } from "@pattern-dump/contracts/path";
import { buildDiscoveryMap } from "@pattern-dump/discovery";

/** How every template compiles. `preventIndent`: a partial included on a line of its own is not indented by the
 *  include's indentation, which Handlebars otherwise adds to every line of its output, the content of a <pre>
 *  (a code block) included. */
const COMPILE = { preventIndent: true } as const;
/** As COMPILE, with Mustache's name lookup (Pattern Lab compatibility, PatternLabCompat.lookup): a name the current
 *  context lacks is looked up in each enclosing one. */
const COMPILE_LOOKUP = { preventIndent: true, compat: true } as const;

// Fragment-scoped HTML content-model validator (M4.9 finalise).
// Only content-model rules — no document-structure checks (no doctype/html/head noise).
const htmlValidator = new HtmlValidate({
  rules: {
    "element-permitted-content": "error",
    "element-permitted-parent": "error",
  },
});

/** A template outside the patterns (a site's own head file): plain Handlebars, escaping as templates do, with no
 *  helpers but Handlebars' own and no partials, compiled as every template is (preventIndent). */
export function renderPlainTemplate(source: string, data: Record<string, unknown>): string {
  return Handlebars.create().compile(source, COMPILE)(data);
}

/** `sources` merged into `target`, later over earlier, descending where both hold an object. PROTOTYPE_KEYS are
 *  left out: merging a parsed `__proto__` would otherwise change Object.prototype. */
export function deepMerge(
  target: Record<string, unknown>,
  ...sources: Array<Record<string, unknown> | undefined>
): Record<string, unknown> {
  for (const source of sources) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source)) {
      if (PROTOTYPE_KEYS.has(key)) continue;
      const targetVal = target[key];
      if (
        value !== null && typeof value === "object" && !Array.isArray(value) &&
        targetVal !== null && typeof targetVal === "object" && !Array.isArray(targetVal)
      ) {
        deepMerge(targetVal as Record<string, unknown>, value as Record<string, unknown>);
      } else {
        target[key] = value;
      }
    }
  }
  return target;
}

const safePart = (n: string) => n.replace(/[^a-zA-Z0-9-]/g, "-").toLowerCase();

/**
 * Read a component or variant data file. A file that cannot be read is no data. A file that does
 * not parse is no data plus a DATA_INVALID diagnostic, so the dropped data shows up on the Console
 * instead of the component silently rendering without it.
 */
function dataFile(store: SourceStore, path: string, display: (absPath: string) => string): Promise<{ data?: Record<string, unknown>; diagnostic?: Diagnostic }> {
  // Parsed once for the store, and frozen: every render shares it.
  return store.derived(`data ${path}`, async () => {
    const text = await store.textOr(path, null);
    if (text === null) return {};
    const parsed = parseJson(text);
    if (parsed.ok) return { data: deepFreeze(parsed.value as Record<string, unknown>) };
    return {
      diagnostic: {
        kind: "DATA_INVALID", source: "render", severity: "error",
        message: `${basename(path)} is not valid JSON (${parsed.reason}); its data was not used`,
        location: { file: display(path), ...(parsed.line !== undefined ? { line: parsed.line, column: parsed.column } : {}) },
      },
    };
  });
}

/**
 * An image as an <img>: with its variants (the slot's widths the image has as displayed, and its own width when a slot
 * width is wider, so the srcset reaches the original and nothing is upscaled; `src` the largest), or a single file at
 * its size. `className` is written on the <img>, escaped like every attribute. Shared by `{{pd-image}}` and the
 * storefront's prose images, so both write the same markup. With `dark`, a <picture> whose
 * `(prefers-color-scheme: dark)` <source> is that image, in the same widths, at its own size; the <img> is the light one.
 */
export function imageTag(
  source: Exclude<ImageSource, { kind: "unavailable" }>,
  o: { widths: readonly number[]; sizes: string; alt: string; title?: string; eager: boolean; settings?: "site";
    dark?: Exclude<ImageSource, { kind: "unavailable" }>; className?: string },
): string {
  const esc = Handlebars.escapeExpression;
  const rest = `alt="${esc(o.alt)}"${o.title !== undefined ? ` title="${esc(o.title)}"` : ""}`
    + `${o.className ? ` class="${esc(o.className)}"` : ""} loading="${o.eager ? "eager" : "lazy"}" decoding="async"`;
  const light = candidates(source, o);
  const img = light.srcset === undefined
    ? `<img src="${esc(light.src)}" width="${light.width}" height="${light.height}" ${rest}>`
    : `<img src="${esc(light.src)}" srcset="${light.srcset}" sizes="${esc(o.sizes)}" width="${light.width}" height="${light.height}" ${rest}>`;
  if (!o.dark) return img;
  const dark = candidates(o.dark, o);
  const sizes = dark.srcset === undefined ? "" : ` sizes="${esc(o.sizes)}"`;
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="${dark.srcset ?? esc(dark.src)}"${sizes} `
    + `width="${dark.width}" height="${dark.height}">${img}</picture>`;
}

/** An image's URLs and size as imageTag writes them: a srcset (escaped) for one with variants. */
function candidates(
  source: Exclude<ImageSource, { kind: "unavailable" }>, o: { widths: readonly number[]; settings?: "site" },
): { src: string; srcset?: string; width: number; height: number } {
  if (source.kind === "single") return { src: source.url, width: source.width, height: source.height };
  const esc = Handlebars.escapeExpression;
  // The slot's widths up to the image's own; then its own width, when a wider slot width would have shown more of it
  // (a 602 px image in a slot of 480 and 960 gets 480 and 602, never a smaller variant as its largest).
  const widths = o.widths.filter(w => w <= source.width);
  if (!widths.includes(source.width) && (widths.length === 0 || o.widths.some(w => w > source.width))) widths.push(source.width);
  const urls = widths.map(w => source.variantUrl(w, o.settings));
  const top = widths[widths.length - 1]!;
  return { src: urls[urls.length - 1]!, srcset: urls.map((u, i) => `${esc(u)} ${widths[i]}w`).join(", "),
    width: top, height: Math.round(top * source.height / source.width) };
}

/** `{{pd-image field alt=… [class="…"] [loading="eager"]}}`: an image in its slot (image-slots.ts) as an <img> with its
 *  variants, the class on the <img>. */
function registerImageHelper(env: ReturnType<typeof Handlebars.create>, images: ImageLookup | undefined): void {
  env.registerHelper("pd-image", function (value: unknown, options: { hash?: Record<string, unknown>; data?: { pdImages?: "site" } }) {
    const raw = options.hash?.[SLOT_KEY];
    if (typeof raw !== "string") {
      throw new Error(`{{pd-image}} has no image slot: the component's schema problem (SCHEMA_INVALID) says why`);
    }
    const slot = JSON.parse(raw) as ImageSlot;
    const alt = options.hash?.["alt"];
    if (alt === undefined || alt === null) {
      throw new Error(`{{pd-image}}: the image's alt text is missing: give it a text alternative, or alt="" for a decorative image`);
    }
    if (typeof value !== "string" || value === "") throw new Error(`{{pd-image}}: the image field is empty`);
    if (!images) throw new Error(`{{pd-image}}: this renderer was given no image index`);
    const source = images(value);
    if (!source) throw new Error(`{{pd-image}}: "${value}" is not an image in the assets`);
    if (source.kind === "unavailable") throw new Error(source.reason);
    const settings = options.data?.pdImages;
    const className = options.hash?.["class"];
    return new env.SafeString(imageTag(source, {
      widths: slot.widths, sizes: slot.sizes, alt: String(alt), eager: options.hash?.["loading"] === "eager",
      ...(settings ? { settings } : {}),
      ...(className !== undefined && className !== null && String(className) !== "" ? { className: String(className) } : {}),
    }));
  });
}

/** A number, when `v` is one or a string that is only a number ("10", " 2.5 "); else null. */
const asNumber = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Ordering for the comparison helpers and ifCond (#241): as numbers when both sides are numbers or numeric strings
 *  ("9" < "10"), else as JavaScript compares them. Negative, 0 or positive; NaN (incomparable) when neither holds. */
const compare = (a: unknown, b: unknown): number => {
  const x = asNumber(a), y = asNumber(b);
  if (x !== null && y !== null) return x - y;
  // Equal is "neither below nor above, and both <= and >= hold", as JavaScript's own <= and >= answer it: null against
  // 0, or two Dates of the same time, are equal there and not by ==.
  const p = a as number, q = b as number;
  return p < q ? -1 : p > q ? 1 : p <= q && p >= q ? 0 : NaN;
};

/** The helpers that read the context's field of their name when called bare (the `id` helper): neither a schema
 *  property nor a data field of that name is shadowed. */
const READS_FIELD_WHEN_BARE: ReadonlySet<string> = new Set(["id"]);

/** Pattern Dump's own helpers. A project helper of the same name replaces one (pd dev, pd build and pd audit say so);
 *  each is also registered as `pd-<name>`, after the project's, so that name always calls Pattern Dump's (#412). */
export const BUILT_IN_HELPERS: readonly string[] = [
  "id", "getId", "getLastId", "getLastNumericId",
  "eq", "ne", "lt", "gt", "lte", "gte", "and", "or", "not", "isdefined", "defaultValue", "ifCond",
];

/** Register core + legacy + project helpers on a Handlebars env.
 *  mintId, getLastId and getLastNumber are closures owned by the render call so they see the live currentBase. */
function registerHelpers(
  env: ReturnType<typeof Handlebars.create>,
  mintId: (name: string) => string,
  getLastId: () => string,
  getLastNumber: () => number,
  projectHelpers?: Record<string, (...args: unknown[]) => unknown>,
  helperRegistrars?: Array<(handlebars: unknown) => void>,
  bareIdWithoutField: (at: { line: number; column: number } | undefined) => void = () => {},
): void {
  // `{{id "name"}}` mints an id. A bare `{{id}}` reads the context's `id` field, as a field of any other name is read:
  // Handlebars calls the helper first, so without this the field could never show. A bare `{{id}}` with no such field
  // keeps what it always gave (the options object as the name, "…-object-object") and is reported, as a warning.
  env.registerHelper("id", function (this: unknown, ...args: unknown[]): unknown {
    if (args.length > 1) return mintId(args[0] as string);
    if (typeof this === "object" && this !== null && Object.hasOwn(this, "id")) return (this as { id: unknown }).id;
    bareIdWithoutField((args[0] as { loc?: { start?: { line: number; column: number } } } | undefined)?.loc?.start);
    return mintId(args[0] as string);
  });

  // Legacy shim (@deprecated — hTWOo migration, same API, now deterministic + scoped)
  env.registerHelper("getId", (name: string) => mintId(name));
  env.registerHelper("getLastId", () => getLastId());
  // The number of the last id minted in this render, counting from 1 (0 before any), as text (#240). hTWOo builds ids
  // from it (`id="{{getLastNumericId}}-content"`): each getId gives the next number, so they differ, and the same
  // render gives the same numbers every time.
  env.registerHelper("getLastNumericId", () => String(getLastNumber()));

  // Core generic helpers. Handlebars hands a helper its options object last, so a call an argument short would read
  // that object as the argument (`[object Object]`, a silent false): each counts what it was given. `and` and `or`
  // take exactly two (a third was ignored); the others ignore extras, as before.
  const counted = (name: string, n: number, exact: boolean, f: (...args: unknown[]) => unknown) =>
    (...args: unknown[]): unknown => {
      const given = args.length - 1;
      const word = `argument${n === 1 ? "" : "s"}`;
      if (given < n) throw new Error(`${name} needs ${n} ${word}, got ${given}`);
      if (exact && given > n) throw new Error(`${name} takes exactly ${n} ${word}, got ${given}`);
      return f(...args.slice(0, n));
    };
  const helper = (name: string, n: number, f: (...args: unknown[]) => unknown, exact = false): void => {
    env.registerHelper(name, counted(name, n, exact, f));
  };
  helper("eq",  2, (a, b) => a === b);
  helper("ne",  2, (a, b) => a !== b);
  helper("lt",  2, (a, b) => compare(a, b) < 0);
  helper("gt",  2, (a, b) => compare(a, b) > 0);
  helper("lte", 2, (a, b) => compare(a, b) <= 0);
  helper("gte", 2, (a, b) => compare(a, b) >= 0);
  helper("and", 2, (a, b) => Boolean(a) && Boolean(b), true);
  helper("or",  2, (a, b) => Boolean(a) || Boolean(b), true);
  helper("not", 1, a => !a);
  helper("isdefined", 1, v => v !== undefined && v !== null);
  helper("defaultValue", 2, (v, fallback) => v !== undefined && v !== null ? v : fallback);
  env.registerHelper("ifCond", function(
    this: unknown,
    a: unknown, op: string, b: unknown,
    options: { fn(ctx: unknown): string; inverse(ctx: unknown): string }
  ) {
    let result: boolean;
    switch (op) {
      case "==": case "===": result = a === b; break;
      case "!=": case "!==": result = a !== b; break;
      case "<":  result = compare(a, b) < 0; break;
      case ">":  result = compare(a, b) > 0; break;
      case "<=": result = compare(a, b) <= 0; break;
      case ">=": result = compare(a, b) >= 0; break;
      case "&&": result = Boolean(a) && Boolean(b); break;
      case "||": result = Boolean(a) || Boolean(b); break;
      // A typo (`=>`) used to render the else branch without a word (#241).
      default: throw new Error(`ifCond: unknown operator "${String(op)}": use ==, ===, !=, !==, <, >, <=, >=, && or ||`);
    }
    return result ? options.fn(this) : options.inverse(this);
  });

  const builtIns = BUILT_IN_HELPERS.map(name => [name, env.helpers[name]] as const);

  if (projectHelpers) {
    for (const [name, fn] of Object.entries(projectHelpers)) {
      env.registerHelper(name, fn as (...args: unknown[]) => unknown);
    }
  }

  // Registrar-style project helpers (PatternLab shape). Invoked with the env itself so helpers that
  // read env.partials / env.compile at call time (dynamicPartial) resolve against the real registry.
  // A failing registrar must not blank the whole render — isolate and continue.
  if (helperRegistrars) {
    for (const register of helperRegistrars) {
      try { register(env); }
      catch (e) { console.warn("[components] project helper registrar failed:", e); }
    }
  }

  // Last, so no project helper can take these names.
  for (const [name, fn] of builtIns) env.registerHelper(`pd-${name}`, fn!);
}

/**
 * The built-in helpers the project's helper registrars replace, each with the index of the registrar that replaced it
 * last (the one a render uses). Run on a fresh environment, as a render would; a registrar that throws replaces nothing.
 */
export function replacedBuiltInHelpers(registrars: ReadonlyArray<(handlebars: unknown) => void>): Array<{ name: string; by: number }> {
  const env = Handlebars.create();
  registerHelpers(env, name => name, () => "", () => 0);
  const replaced = new Map<string, number>();
  registrars.forEach((register, i) => {
    const before = BUILT_IN_HELPERS.map(name => env.helpers[name]);
    try { register(env); } catch { return; }
    BUILT_IN_HELPERS.forEach((name, k) => { if (env.helpers[name] !== before[k]) replaced.set(name, i); });
  });
  return BUILT_IN_HELPERS.filter(name => replaced.has(name)).map(name => ({ name, by: replaced.get(name)! }));
}

/**
 * A template called a helper that is not registered. It names the helper, and the template that called
 * it: the innermost template the error passes through stamps itself on it, so a helper missing in a
 * partial is reported against the partial, not the page that included it. `location` is a diagnostic's.
 */
/** V8's messages for a write to a frozen object. */
const READ_ONLY = /^Cannot (?:assign to read only property|add property|delete property|define property|redefine property) /;
/** Says, on a write to the data a render shares (frozen: source-store.ts), which render it was, why the data is read-only
 *  and the code that wrote to it, since the bare message names none of them. The error stays the same TypeError. */
function explainReadOnly(e: unknown, component: string): void {
  if (!(e instanceof TypeError) || !READ_ONLY.test(e.message) || e.message.includes(", so it is read-only:")) return;
  // The first frame of the stack is the code that made the change (a project helper, say).
  const at = /\n\s+at (.+)/.exec(e.stack ?? "")?.[1];
  e.message = `${e.message}, while rendering ${component}. A render's data (the component's data files, the global data, `
    + `a site page's data) is shared by every render, so it is read-only: copy a value before changing it${at ? ` (changed at ${at})` : ""}`;
}

export class MissingHelperError extends Error {
  template?: string;
  file?: string;
  constructor(readonly helper: string, readonly line?: number, readonly column?: number) {
    super(`Missing helper "${helper}"`);
    this.name = "MissingHelperError";
  }
  /** Stamp the template running when the error passed through, if none has yet: the one that called it. */
  stamp(template: string, file: string | undefined): void {
    if (this.template !== undefined) return;
    this.template = template;
    this.file = file;
    const at = this.line !== undefined ? ` (line ${this.line}${this.column !== undefined ? `, column ${this.column + 1}` : ""})` : "";
    this.message = `Missing helper "${this.helper}", called by ${template}${at}`;
  }
  get location(): { file?: string; line?: number; column?: number } {
    return { ...(this.file ? { file: this.file } : {}), ...(this.line !== undefined ? { line: this.line } : {}), ...(this.column !== undefined ? { column: this.column + 1 } : {}) };
  }
}

/**
 * A template that doesn't compile (a block closed with another name, a mustache never closed): Handlebars says the
 * line and column, never the file. This names the template's file, the one being compiled when it failed, with that
 * line and a 1-based column: a layout's error is the layout's, not the page's that was rendering it (#327).
 */
export class TemplateCompileError extends Error {
  constructor(readonly reason: string, readonly template: string, readonly file: string | undefined,
    readonly line?: number, readonly column?: number, options?: { cause?: unknown }) {
    super(`${file ?? template}${line !== undefined ? `:${line}${column !== undefined ? `:${column}` : ""}` : ""}: ${reason}`, options);
    this.name = "TemplateCompileError";
  }
  get location(): { file?: string; line?: number; column?: number } {
    return { ...(this.file ? { file: this.file } : {}), ...(this.line !== undefined ? { line: this.line } : {}), ...(this.column !== undefined ? { column: this.column } : {}) };
  }
}

/** `e`, thrown compiling `template` (at `file`), as a TemplateCompileError: Handlebars' own position (` - 1:5`, its
 *  column 0-based) moved from the message to the error's fields. The parser's and the lexer's errors (`Parse error on
 *  line 2:` / `Lexical error on line 2.`, then the source around it and a caret) name only a line: the reason is
 *  their last words (what was expected, or "Unrecognized text."), with that source. */
/** Pattern Lab's style modifier in an include, `{{> atoms-logo:c-logo-link__img }}` or `{{> atoms-button:primary|large }}`
 *  (#505): Pattern Dump doesn't read it yet, and the partial it names (`atoms-logo:c-logo-link__img`) is never found.
 *  A template that has one stops with the include written the way Pattern Dump reads it. */
const STYLE_MODIFIER = /\{\{(~?)>\s*"?([A-Za-z0-9_./@-]+):([A-Za-z0-9_|-]+)"?([^}]*?)\s*(~?)\}\}/;

function refuseStyleModifier(src: string): void {
  const m = STYLE_MODIFIER.exec(src);
  if (!m) return;
  const [written, open, name, modifiers, rest, close] = m as unknown as [string, string, string, string, string, string];
  const args = rest.trim();
  const fixed = `{{${open}> ${name} styleModifier="${modifiers.split("|").join(" ")}"${args ? ` ${args}` : ""} ${close}}}`;
  const before = src.slice(0, m.index);
  const error = new Error(`${written} is Pattern Lab's style modifier, which Pattern Dump doesn't read: write ${fixed}, `
    + "and the included template prints it with {{ styleModifier }}") as Error & { lineNumber?: number; column?: number };
  error.lineNumber = before.split("\n").length;
  error.column = m.index - (before.lastIndexOf("\n") + 1);
  throw error;
}

function compileError(e: unknown, template: string, file: string | undefined): unknown {
  if (!(e instanceof Error) || e instanceof TemplateCompileError || e instanceof MissingHelperError) return e;
  const at = e as Error & { lineNumber?: number; column?: number };
  const parsed = /^(?:Parse|Lexical) error on line (\d+)[:.][ \t]*(.*)/.exec(e.message);
  if (at.lineNumber === undefined && !parsed) return e;
  let reason = e.message.replace(/ - \d+:\d+$/, "");
  if (parsed) {
    const lines = e.message.split("\n").map(l => l.trim());
    const source = lines.find((l, i) => i > 0 && l !== "" && !/^-*\^$/.test(l) && !/^Expecting /.test(l));
    const what = /^Expecting /.test(lines.at(-1) ?? "") ? lines.at(-1)! : parsed[2]!.trim() || "the template can't be read";
    reason = `${what}${source ? ` (near: ${source})` : ""}`;
  }
  return new TemplateCompileError(reason, template, file, at.lineNumber ?? Number(parsed![1]),
    at.column !== undefined ? at.column + 1 : undefined, { cause: e });
}

/**
 * How a diagnostic names a file: the caller's `displayPath`, else the path relative to the pattern root
 * that holds it, else its base name. Never an absolute path: one the caller returns falls back too.
 */
function makeDisplayPath(roots: readonly string[], displayPath?: (absPath: string) => string): (absPath: string) => string {
  const underRoot = (absPath: string): string => {
    for (const root of roots) {
      const rel = relative(root, absPath);
      if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return rel.split(sep).join("/");
    }
    return basename(absPath);
  };
  return absPath => {
    const named = displayPath?.(absPath);
    return named && !isAbsolute(named) ? named : underRoot(absPath);
  };
}

/**
 * Run one helper registrar on a fresh Handlebars environment, as a render would, and say why it failed:
 * its message, or null when it registers cleanly. A reload checks each module this way before using it.
 */
export function dryRunHelperRegistrar(register: (handlebars: unknown) => void): string | null {
  try {
    register(Handlebars.create());
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export const createRenderer: CreateRenderer = (options: RendererOptions) => {
  const display = makeDisplayPath((options.patternRoots ?? []).map(r => r.dir).concat(options.patternsDir), options.displayPath);
  // Given its maps, the renderer reads each file once for its life (source-store.ts): the caller makes a new
  // renderer when the design system's files change. Without them it discovers again, and reads again, per call.
  const ownStore = options.discoveryMap && options.handleMap ? createSourceStore() : undefined;
  // The global data, copied once and frozen: every render merges it beneath its own data, and none may change it.
  const globalData = deepFreeze(structuredClone(options.globalData ?? {}));
  return async (input) => {
    const { patternsDir } = options;
    const store = ownStore ?? createSourceStore();

    // Resolve discovery maps per-call: use provided maps or fall back to the M6 internal walk.
    // Called per-call (not cached) so new/removed files are always picked up — same as collectComponents was.
    // The fallback is the real M6 file-as-component walk — never the old collectComponents walk.
    let discoveryMap = options.discoveryMap;
    let handleMap    = options.handleMap;
    if (!discoveryMap || !handleMap) {
      const maps = await buildDiscoveryMap(options.patternRoots ?? patternsDir);
      discoveryMap ??= maps.discoveryMap;
      handleMap    ??= maps.handleMap;
    }

    // A variant addressed by its own id (`atoms/chip~danger`, as in /preview/atoms/chip~danger) is
    // the base component rendered with that variant — the same as `?variant=danger`, so the base's
    // data, template and schema apply beneath the variant's.
    let componentId = input.component;
    let variant = input.variant;
    const tilde = componentId.indexOf("~");
    if (tilde > 0 && !variant && discoveryMap.has(componentId.slice(0, tilde))) {
      variant = componentId.slice(tilde + 1);
      componentId = componentId.slice(0, tilde);
    }

    // Resolve the requested component's entry.
    const entry = discoveryMap.get(componentId);
    if (!entry) throw new Error(`[renderer] Component not found: "${componentId}"`);

    // For own-markup variants (separate .hbs), use that template; otherwise use the base .hbs.
    // Data-overlay variants (json only, no .hbs) always use the base template.
    let templateHbsPath = entry.hbsPath;
    let variantJsonPath: string | undefined;
    if (variant) {
      const variantEntry = discoveryMap.get(`${componentId}~${variant}`);
      if (!variantEntry) throw new Error(`[renderer] Variant not found: "${componentId}~${variant}"`);
      if (variantEntry.ownMarkup && variantEntry.hbsPath) {
        templateHbsPath = variantEntry.hbsPath;
      }
      variantJsonPath = variantEntry.jsonPath; // undefined for own-markup variants with no data file
    }

    // A base-less synthesized node (M6) has hbsPath="" — no markup of its own. It must render a
    // clean empty state, never throw `ENOENT: open ''` (the all-variants gallery is the deferred
    // M6 "render-on-select"; this guard is independent of when that lands).
    const templateSrc = templateHbsPath ? await store.text(templateHbsPath) : "";

    // Data files that do not parse, reported once each (DATA_INVALID) — the component's own, the
    // variant's, and those of partials this render actually includes.
    const dataDiagnostics = new Map<string, Diagnostic>();
    const readData = async (path: string): Promise<Record<string, unknown> | undefined> => {
      const { data, diagnostic } = await dataFile(store, path, display);
      if (diagnostic) dataDiagnostics.set(path, diagnostic);
      return data;
    };

    // A site page renders without sample data (RenderInput.sampleData): only what it is given reaches it. The files
    // are still read, so one that doesn't parse is reported as before.
    const samples = input.sampleData !== false;
    // Pattern Lab compatibility (#417), per component: a package that declares its own (patternLabBySource) keeps it;
    // every other component has the render's own choice (pd audit's), else the renderer's.
    const projectPatternLab = input.patternLab ?? options.patternLab;
    const patternLabOf = (id: string): PatternLabCompat | undefined => {
      const tilde = id.indexOf("~");
      const source = discoveryMap.get(id)?.source ?? (tilde > 0 ? discoveryMap.get(id.slice(0, tilde))?.source : undefined);
      return (source !== undefined ? options.patternLabBySource?.[source] : undefined) ?? projectPatternLab;
    };
    const compileOptionsOf = (id: string): typeof COMPILE | typeof COMPILE_LOOKUP => patternLabOf(id)?.lookup ? COMPILE_LOOKUP : COMPILE;
    const patternLab = patternLabOf(componentId);
    const ownData = entry.jsonPath ? await readData(entry.jsonPath) : undefined;
    const ownVariantData = variantJsonPath ? await readData(variantJsonPath) : undefined;
    const defaultData: Record<string, unknown> = (samples ? ownData : undefined) ?? {};
    const variantData = samples ? ownVariantData : undefined;

    // Cascade (lowest → highest): project global data → component defaults → variant → live.
    // A new object: every source is shared and frozen (source-store.ts), so none is changed. With Pattern Lab's
    // list merge (PatternLabCompat.mergeLists), a list is merged item by item, as Pattern Lab merges a pattern's
    // data over the global data and a pseudo-pattern's over its pattern's.
    const merged = (patternLab?.mergeLists ? mergeDataAsPatternLab : mergeData)(
      globalData,
      defaultData,
      variantData,
      input.data as Record<string, unknown> | undefined
    );

    // Pattern Lab's link. paths (PatternLabCompat.links, #357): `link` in the data, one entry per handle, each the
    // pattern's workbench address under the base path; a data string that is exactly `link.<handle>` becomes the same
    // address. A handle that names no pattern stays as written in the data and gives nothing in a template; each is a
    // LINK_UNRESOLVED warning. The table is a Proxy so a template's lookup of a missing handle is seen.
    const linkBase = options.linkBase ?? "/";
    const unresolvedLinks = new Set<string>();
    let linkTable: Record<string, string> | undefined;
    const linkObject = (): Record<string, string> => {
      linkTable ??= Object.fromEntries([...handleMap!.entries()].map(([handle, id]) => [handle, `${linkBase}${id}/`]));
      const table = linkTable;
      const seen = (key: string | symbol): void => {
        if (typeof key === "string" && !(key in table) && !/^__|^(constructor|toString|valueOf|toJSON|then)$/.test(key)) unresolvedLinks.add(key);
      };
      return new Proxy(table, {
        get(t, key) { seen(key); return Reflect.get(t, key); },
        getOwnPropertyDescriptor(t, key) { seen(key); return Reflect.getOwnPropertyDescriptor(t, key); },
      });
    };
    const withLinks = (value: unknown): unknown => {
      if (typeof value === "string") {
        const m = /^link\.(.+)$/.exec(value);
        if (!m) return value;
        linkTable ??= Object.fromEntries([...handleMap!.entries()].map(([handle, id]) => [handle, `${linkBase}${id}/`]));
        const to = linkTable[m[1]!];
        if (to === undefined) unresolvedLinks.add(m[1]!);
        return to ?? value;
      }
      if (Array.isArray(value)) return value.map(withLinks);
      if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withLinks(v)]));
      }
      return value;
    };
    const linked = (d: Record<string, unknown>): Record<string, unknown> => {
      const out = withLinks(d) as Record<string, unknown>;
      return "link" in out ? out : { ...out, link: linkObject() };
    };
    const data = patternLab?.links ? linked(merged) : merged;

    const env = Handlebars.create();

    // ---- Base-seeded id scope (shared across main template + all partials in this render) ----
    //
    // currentBase is the active base for {{id 'name'}}. It is set before the main template runs
    // and swapped around partial invocations so each instance has the right base.
    //
    // Minting rule: the first invocation of a partial with a given parent base INHERITS that
    // parent base (composition propagation). A repeated invocation mints a new base
    // (pd-<partial-slug>-<N>) so independent instances of the same component don't collide.
    //
    // Supplied base: a parent may pass base="<value>" as a partial hash arg to seed the child's
    // entire id cluster, making every {{id 'name'}} in the subtree externally predictable.
    const componentSlug = safePart(componentId.replace(/[\\/]/g, "-"));
    // A further instance of the component on one page (its second placement, its third, …): every base this render
    // mints ends in -p<instance>, its own and each include's, so the same component placed twice never repeats an
    // {{id}} (#342). A base the author supplies (base="…") stays exactly as written, in every placement.
    // getLastNumericId still counts per render (#351).
    const ofInstance = (base: string): string => input.instance ? `${base}-p${input.instance}` : base;
    let currentBase = ofInstance(`pd-${componentSlug}`);

    // idCache: base:name → id string. One cache per render; memoises deterministic derivations.
    const idCache = new Map<string, string>();
    let lastMintedId = "";
    /** How many ids this render has minted: getLastNumericId's number. */
    let minted = 0;

    const mintId = (name: string): string => {
      const key = `${currentBase}:${String(name)}`;
      if (!idCache.has(key)) {
        idCache.set(key, `${currentBase}-${safePart(String(name))}`);
      }
      const id = idCache.get(key)!;
      lastMintedId = id;
      minted++;
      return id;
    };

    // invocationCounters: "flatName:parentBase" → count of invocations so far
    const invocationCounters = new Map<string, number>();
    // X-ray markers (RenderInput.xray): the include depth of the partial running now, 0 for the main template.
    const xray = input.xray;
    let includeDepth = 0;
    let sectionsAsMustache = patternLab?.lookup === true;

    // A helper the templates call but nobody registered: stock Handlebars throws a bare `Missing helper`.
    // This one says which template called it (MissingHelperError). A `{{name}}` with no arguments is not
    // a helper call and renders nothing, as stock. Registered first, so a project may still replace it.
    env.registerHelper("helperMissing", function (...args: unknown[]) {
      if (args.length === 1) return undefined;
      const opts = args[args.length - 1] as { name: string; loc?: { start?: { line: number; column: number } } };
      throw new MissingHelperError(opts.name, opts.loc?.start?.line, opts.loc?.start?.column);
    });
    // Mustache's sections (PatternLabCompat.lookup, #503): in a template compiled with the name lookup, a section
    // over "" or 0 (or NaN) is empty, as every falsy value is in Mustache, so `{{#note}}` skips it and `{{^note}}`
    // renders. Handlebars' own rule counts only false, null, undefined and an empty list. `sectionsAsMustache` is
    // the running template's: set for the main template, swapped around each include like currentBase.
    const stockBlockHelperMissing = env.helpers["blockHelperMissing"] as Handlebars.HelperDelegate;
    env.registerHelper("blockHelperMissing", function (this: unknown, context: unknown, options: Handlebars.HelperOptions) {
      if (sectionsAsMustache && (context === "" || context === 0 || Number.isNaN(context))) return options.inverse(this);
      return stockBlockHelperMissing.call(this, context, options);
    });
    // Each bare {{id}} that found no `id` field in its context, by where it is written: reported once each, as a warning.
    const bareIds = new Map<string, { line: number; column: number } | undefined>();
    registerHelpers(env, mintId, () => lastMintedId, () => minted, options.helpers, options.helperRegistrars,
      at => { bareIds.set(at ? `${at.line}:${at.column}` : "", at); });
    registerImageHelper(env, options.images);

    // A template with {{pd-image}} is compiled from its AST with each call's image slot resolved against its
    // component's schema (image-slots.ts); any other template from its source, as before.
    // Each template is compiled once for its hash, and only when a render calls it (source-store.ts).
    const schemaJson = (id: string): Promise<unknown> => {
      const base = id.includes("~") ? id.slice(0, id.indexOf("~")) : id;
      const path = discoveryMap.get(id)?.schemaPath ?? discoveryMap.get(base)?.schemaPath;
      if (!path) return Promise.resolve(null);
      return store.derived(`schema ${path}`, async () => {
        try { return deepFreeze(JSON.parse(await store.text(path)) as unknown); } catch { return null; }
      });
    };
    /** What compiles `src` (the template of `id`): its hash, and how to get the input when it isn't compiled yet. */
    const compileInput = async (src: string, id: string): Promise<{ key: string; input: () => string | hbs.AST.Program }> => {
      const compileOptions = compileOptionsOf(id);
      // Checked when the template is first compiled, so the error names the template that has it.
      if (!src.includes("pd-image")) return { key: templateKey(src, compileOptions), input: () => { refuseStyleModifier(src); return src; } };
      const schema = await schemaJson(id);
      return { key: templateKey(src, compileOptions, `pd-image ${JSON.stringify(schema)}`), input: () => { refuseStyleModifier(src); return withImageSlots(src, schema); } };
    };

    // Every discovered component as a partial: its files are read once for the store, in parallel, and each
    // render registers a stand-in per component, which binds its compiled template on its first call only. So a
    // lookup by name (a helper reading env.partials, like hTWOo's dynamicPartial) finds every component, and a
    // component no render calls is never compiled.
    // Iterates handleMap (handle → id) and looks up file paths in discoveryMap — no reconstruction.
    // One table per compile mode of the components without a `compat` of their own (a package's own is the same for
    // every render): each entry's compiled template is keyed with its compile options.
    const partialTable = await store.derived(projectPatternLab?.lookup ? "partials lookup" : "partials", async () => (await Promise.all([...handleMap].map(async ([flatName, compId]) => {
      const compEntry = discoveryMap.get(compId);
      if (!compEntry?.hbsPath) return undefined; // skip synthesized base-less nodes (no template to register)
      try {
        const partialSrc = await store.text(compEntry.hbsPath);
        // Every discovered component is registered, but only one this render includes reports its
        // invalid data: the diagnostic is added when the partial runs, below.
        const childData = compEntry.jsonPath ? await dataFile(store, compEntry.jsonPath, display) : {};
        // A variant included by its handle (`{{> "atoms-chip~danger"}}`) gets its base's data beneath
        // its own, exactly as the variant renders on its own page.
        const variantTilde = compId.indexOf("~");
        const baseJsonPath = variantTilde > 0 ? discoveryMap.get(compId.slice(0, variantTilde))?.jsonPath : undefined;
        const baseData = baseJsonPath ? await dataFile(store, baseJsonPath, display) : {};
        return {
          flatName, compId, hbsPath: compEntry.hbsPath, childData, childDataPath: compEntry.jsonPath, baseData, baseJsonPath,
          defaults: deepFreeze((patternLabOf(compId)?.mergeLists ? mergeDataAsPatternLab : mergeData)(baseData.data, childData.data)),
          compile: await compileInput(partialSrc, compId), compileOptions: compileOptionsOf(compId),
        };
      } catch {
        return undefined; // directory without a matching .hbs — skip
      }
    }))).filter(p => p !== undefined));

    for (const { flatName, compId, hbsPath, childData, childDataPath, baseData, baseJsonPath, defaults, compile, compileOptions } of partialTable) {
      { // One stand-in per component: its compiled template is bound on its first call in this render.
        let childTemplate: Handlebars.TemplateDelegate | undefined;
        const capturedDefaults = defaults;
        const partialSlug = safePart(compId.replace(/[\\/]/g, "-"));
        const includeData = patternLabOf(compId)?.includeData;

        env.registerPartial(
          flatName,
          function(
            context: Record<string, unknown>,
            opts: { hash?: Record<string, unknown>; fn?: (...args: unknown[]) => unknown; data?: Record<string, unknown>; depths?: unknown[] }
          ) {
            // Determine this instance's base.
            const suppliedBase = opts?.hash?.base != null
              ? safePart(String(opts.hash.base))
              : null;

            let thisBase: string;
            if (suppliedBase !== null) {
              // Parent supplied the base — use it directly.
              thisBase = suppliedBase;
            } else {
              // Mint or propagate.
              // First invocation with this parent base: inherit (base propagation / sub-component).
              // Subsequent invocations: mint a new base (independent instances, no collision).
              const counterKey = `${flatName}:${currentBase}`;
              const n = invocationCounters.get(counterKey) ?? 0;
              invocationCounters.set(counterKey, n + 1);
              thisBase = n === 0 ? currentBase : ofInstance(`pd-${partialSlug}-${n}`);
            }

            if (childData.diagnostic && childDataPath) dataDiagnostics.set(childDataPath, childData.diagnostic);
            if (baseData.diagnostic && baseJsonPath) dataDiagnostics.set(baseJsonPath, baseData.diagnostic);

            // Swap base, execute, restore — synchronous so no interleaving.
            const savedBase = currentBase;
            currentBase = thisBase;
            // X-ray (RenderInput.xray): how deep this include is, counted from the render's own template (0).
            includeDepth++;
            const depthHere = includeDepth;
            const savedSections = sectionsAsMustache;
            sectionsAsMustache = patternLabOf(compId)?.lookup === true;

            // Pattern Lab's rule (PatternLabCompat.includeData): an include gets only what its caller gives it.
            const ownMerged = mergeData(
              samples && !includeData ? capturedDefaults : {},
              context != null && typeof context === "object" && !Array.isArray(context)
                ? (context as Record<string, unknown>)
                : {}
            );
            const merged = patternLabOf(compId)?.links ? linked(ownMerged) : ownMerged;
            // Block partial (`{{#> name}}block{{/name}}`): Handlebars hands the block body as
            // opts.fn. Wire it as the `@partial-block` partial so the template's `{{> @partial-block}}`
            // yields the block back (stock Handlebars; PD's function-partial path must thread it
            // through since it compiles + runs the template itself). Non-block partials pass undefined.
            // opts.fn is the block body (registered-partial signature `(...args) => unknown`), but at
            // runtime it is a Handlebars template delegate returning the rendered block string. Cast it
            // to the partial value type Handlebars' RuntimeOptions expects (Template = TemplateDelegate |
            // string) so the whole project typechecks — the runtime contract is unchanged.
            //
            // The caller's data frame (opts.data) is passed on as in stock Handlebars, so `@root` stays
            // the page's data and `@index` etc. stay visible inside the partial. For a block call the
            // body is also the `@partial-block` data variable, which `{{#if @partial-block}}` reads.
            // For X-ray's depth (RenderInput.xray), the block body is its caller's template: what it includes counts
            // from the caller's depth, so a layout's includes inside `{{#> partials-document }}` are its direct ones.
            const callerDepth = depthHere - 1;
            const blockFn = opts?.fn;
            const block = blockFn && xray
              ? (...args: unknown[]) => {
                const saved = includeDepth;
                includeDepth = callerDepth;
                try { return blockFn(...args); } finally { includeDepth = saved; }
              }
              : blockFn;
            const data = { ...opts?.data, ...(block ? { "partial-block": block } : {}) };
            // With Mustache's name lookup, the caller's contexts (opts.depths, given only by templates compiled with
            // `compat`) go on, so a name the include's data lacks is found in theirs.
            const depths = opts?.depths ? { depths: opts.depths } : {};
            const runtime: Handlebars.RuntimeOptions = opts?.fn
              ? { data, ...depths, partials: { ...env.partials, "@partial-block": block as unknown as Handlebars.TemplateDelegate } }
              : { data, ...depths };
            let result: string;
            try {
              if (!childTemplate) {
                try { childTemplate = env.template(templateSpec(compile.key, compile.input, compileOptions)); } catch (e) {
                  throw compileError(e, compId, display(hbsPath));
                }
              }
              result = childTemplate(merged, runtime);
              if (xray?.wants(compId, depthHere)) result = xray.mark(result, compId);
            } catch (e) {
              if (e instanceof MissingHelperError) e.stamp(compId, display(hbsPath));
              throw e;
            } finally {
              currentBase = savedBase;
              includeDepth--;
              sectionsAsMustache = savedSections;
            }
            return result;
          } as unknown as string
        );
      }
    }

    // A no-op `@partial-block` for the top-level render: a block partial viewed standalone (e.g.
    // dialog-content, whose template has `{{> @partial-block}}`) has no enclosing block, so it must
    // render an empty block rather than throw. Block invocations override this with the real body.
    let html: string;
    try {
      let template: Handlebars.TemplateDelegate;
      try {
        const main = await compileInput(templateSrc, componentId);
        template = env.template(templateSpec(main.key, main.input, compileOptionsOf(componentId)));
      } catch (e) {
        throw compileError(e, input.component, templateHbsPath ? display(templateHbsPath) : undefined);
      }
      html = template(data, {
        partials: { ...env.partials, "@partial-block": () => "" },
        // The render's image settings, for {{pd-image}} here and in every partial (data frames pass on).
        data: { pdImages: input.images },
      });
      if (xray?.wants(componentId, 0)) html = xray.mark(html, componentId);
    } catch (e) {
      if (e instanceof MissingHelperError) e.stamp(input.component, templateHbsPath ? display(templateHbsPath) : undefined);
      explainReadOnly(e, input.component);
      throw e;
    }

    // ---- Diagnostics (M4.9 / M4.9-finalise) ----
    const diagnostics: Diagnostic[] = [...dataDiagnostics.values()];
    for (const handle of unresolvedLinks) {
      diagnostics.push({
        kind: "LINK_UNRESOLVED", severity: "warning", source: "render",
        message: `link.${handle} names no pattern (Pattern Lab's link. paths, compat), so it gives nothing: use the handle of a `
          + `pattern, such as link.${[...handleMap!.keys()].find(h => !h.includes("~")) ?? "atoms-button"}`,
        ...(templateHbsPath ? { location: { file: display(templateHbsPath) } } : {}),
      });
    }
    for (const at of bareIds.values()) {
      diagnostics.push({
        kind: "BARE_ID",
        severity: "warning",
        source: "render",
        message: `{{id}} has no name and its data has no "id" field, so it gives "…-object-object": write {{id "name"}} `
          + `for an id of its own, or give the data an "id" field`,
        ...(templateHbsPath ? { location: { file: display(templateHbsPath), ...(at ? { line: at.line, column: at.column + 1 } : {}) } } : {}),
      });
    }

    // HTML content-model validation (fragment-scoped — no doctype/shell noise).
    // Validated once per distinct markup for the store (a component's markup is rendered for its detail, its preview
    // and its source view alike); each render gets diagnostics of its own.
    // `validateHtml: false` (pd build --skip-checks=html) leaves it out.
    const htmlMessages = options.validateHtml === false ? [] : store.once(`html ${html}`, () => htmlValidator.validateStringSync(html).results
      .flatMap(result => result.messages.map(msg => ({ message: msg.message, ruleId: msg.ruleId, line: msg.line, column: msg.column }))));
    for (const msg of htmlMessages) {
      diagnostics.push({
        kind: "HTML_INVALID",
        severity: "warning",
        source: "html",
        message: msg.message,
        // The specific html-validate rule (e.g. "element-permitted-content") — the granular rule id
        // the diagnostics graph keys its rule nodes on, distinct from the coarse "HTML_INVALID" kind.
        ...(msg.ruleId ? { ruleId: msg.ruleId } : {}),
        ...(msg.line != null ? { location: { line: msg.line, column: msg.column } } : {}),
      });
    }

    // Schema validation (M4.9). schemaPath comes from the discovery entry — no reconstruction.
    // A schema that doesn't parse is an error, never "no schema": that would turn every check below off unsaid.
    const schemaText = entry.schemaPath ? await store.textOr(entry.schemaPath, undefined) : undefined;
    // Parsed once for the store, and frozen: every render of the component shares it.
    const parsedSchema = schemaText === undefined ? undefined
      : store.once(`schema json ${entry.schemaPath}`, () => { const p = parseJson(schemaText); return p.ok ? { ...p, value: deepFreeze(p.value) } : p; });
    if (parsedSchema && !parsedSchema.ok) {
      diagnostics.push({
        kind: "SCHEMA_INVALID",
        severity: "error",
        source: "schema",
        message: `${basename(entry.schemaPath!)} is not valid JSON (${parsedSchema.reason}), so ${componentId} isn't checked against its schema until it's fixed`,
        location: { file: display(entry.schemaPath!), ...(parsedSchema.line !== undefined ? { line: parsedSchema.line, column: parsedSchema.column } : {}) },
      });
    }
    try {
      if (!parsedSchema?.ok) throw new Error("no schema");
      const schema = parsedSchema.value as {
        required?: string[];
        properties?: Record<string, ShapeNode>;
      };

      // The placement extensions, and the template of a schema that uses them (schema-extensions.ts).
      for (const p of checkSchemaExtensions(schema, templateSrc, {
        componentExists: id => discoveryMap.has(id),
        hasSchema: id => discoveryMap.get(id)?.schemaPath !== undefined,
      })) {
        diagnostics.push({
          kind: "SCHEMA_INVALID",
          severity: "error",
          source: "schema",
          message: p.message,
          path: p.path,
          location: { file: display(entry.schemaPath!) },
        });
      }

      // A field named like a helper this render has registered, that the template writes bare (schema-helper-names.ts).
      // Not the helpers that read their field when bare (READS_FIELD_WHEN_BARE).
      for (const p of checkSchemaHelperNames(schema, Object.keys(env.helpers).filter(h => !READS_FIELD_WHEN_BARE.has(h)), templateSrc)) {
        diagnostics.push({
          kind: "SCHEMA_INVALID",
          severity: "warning",
          source: "schema",
          message: p.message,
          path: p.path,
          location: { file: display(entry.schemaPath!) },
        });
      }

      for (const key of schema.required ?? []) {
        if (data[key] === undefined || data[key] === null) {
          diagnostics.push({
            kind: "UNFILLED_REQUIRED",
            severity: "error",
            source: "schema",
            message: `Required field "${key}" is absent in the merged data`,
            path: `#/properties/${key}`,
          });
        }
      }

      // Every depth: an object's properties and a list's items (shape-check.ts).
      for (const m of shapeMismatches(schema, data)) {
        diagnostics.push({
          kind: "SHAPE_MISMATCH",
          severity: "warning",
          source: "schema",
          message: shapeMismatchMessage(m),
          path: m.pointer,
        });
      }
    } catch { /* no schema, or one that doesn't parse (reported above) */ }

    // Tags read as objects while the sample data or the schema gives strings, or the reverse (tag-shape.ts).
    if (templateHbsPath) {
      diagnostics.push(...tagShapeProblems({
        template: templateSrc, templateFile: display(templateHbsPath), data,
        ...(entry.jsonPath ? { dataPath: entry.jsonPath } : {}),
        ...(parsedSchema?.ok && entry.schemaPath
          ? { schema: parsedSchema.value as object, schemaPath: entry.schemaPath, schemaFile: display(entry.schemaPath) } : {}),
      }));
    }

    // A data field a bare {{name}} never reads, since a helper of that name answers (helper-shadow.ts). A field the
    // schema declares is the schema check's error already (SCHEMA_INVALID), and not said twice.
    const schemaNamed = new Set(diagnostics.filter(d => d.kind === "SCHEMA_INVALID" && d.path)
      .map(d => /\/properties\/([^/]+)$/.exec(d.path!)?.[1]).filter((n): n is string => !!n));
    for (const s of helperShadows(templateSrc, data, Object.keys(env.helpers), new Set([...schemaNamed, ...READS_FIELD_WHEN_BARE]))) {
      diagnostics.push({
        kind: "HELPER_SHADOW",
        severity: "warning",
        source: "render",
        message: `{{${s.name}}} calls the helper "${s.name}", so the data's "${s.at}" is never read here: write {{this.${s.name}}} `
          + `to read the field, or give the field another name`,
        location: { file: display(entry.hbsPath), line: s.line, column: s.column },
      });
    }

    // A style attribute that sets more than custom properties (inline-style.ts): the template's own text.
    if (templateHbsPath) {
      for (const s of inlineStyles(templateSrc)) {
        diagnostics.push({
          kind: "INLINE_STYLE",
          severity: "warning",
          source: "render",
          message: `the style attribute sets ${s.declarations.join("; ")}, which ${s.declarations.length === 1 ? "isn't a custom property" : "aren't custom properties"}: `
            + `in a template, an inline style is the component's API and sets custom properties only (style="--name: value", read `
            + `by its stylesheet); move the rest into the stylesheet`,
          location: { file: display(templateHbsPath), line: s.line, column: s.column },
        });
      }
    }

    // Pattern Lab's body class (PatternLabCompat.bodyClass): the `bodyClass` of this render's data, for the preview.
    const bodyClass = patternLab?.bodyClass && typeof data.bodyClass === "string" && data.bodyClass.trim()
      ? data.bodyClass.trim() : undefined;
    const meta: RenderMeta | undefined = diagnostics.length > 0 || bodyClass
      ? { componentId, variant, ...(diagnostics.length ? { diagnostics } : {}), ...(bodyClass ? { bodyClass } : {}) }
      : undefined;

    return { html, document: buildDocument(html, options), ...(meta ? { meta } : {}) };
  };
};

function buildDocument(html: string, options: RendererOptions): string {
  const bodyAttr = options.defaultTheme ? ` data-theme="${options.defaultTheme}"` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body${bodyAttr}>
${html}
</body>
</html>`;
}
