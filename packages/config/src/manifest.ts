// A pattern package's `patternDump` field (PackageManifest in contracts), checked as the config is (#242). A field
// Pattern Dump knows with the wrong type is an error now: after 1.0 a new refusal could only be a warning. A field it
// doesn't know is a warning with "did you mean", never an error: a package written for a later 1.x, with a field this
// version doesn't have yet, must still load.

import { suggest } from "./validate.js";

type Kind = "string" | "strings" | "string-or-strings" | "theme-switch" | "compat" | "theme-titles" | "global-scripts";
interface Shape { keys: Record<string, Kind | Shape>; required?: string[] }

const MANIFEST: Shape = {
  keys: {
    patterns: "string", data: "string", helpers: "string", assets: "strings", scripts: "string",
    globalScripts: "global-scripts", exclude: "strings", compat: "compat",
    styles: { keys: { dir: "string", entry: "string-or-strings", documentBase: "strings", tokens: "string" }, required: ["dir"] },
    themes: { keys: { dir: "string", default: "string", switch: "theme-switch", titles: "theme-titles" }, required: ["dir"] },
  },
};

const WANTED: Record<Kind, string> = {
  "string": "a string", "strings": "a list of strings", "string-or-strings": "a string or a list of strings",
  "theme-switch": `"attribute" or "stylesheet"`, "compat": `"pattern-lab-handlebars" or "pattern-lab-mustache"`,
  "theme-titles": `an object of each theme's title by its file name, such as { "dark": "Dark mode" }`,
  "global-scripts": `a list of script ids or URLs, each one written as { "src": "legacy-menu", "classic": true } to load it as a classic script`,
};
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): boolean => Array.isArray(v) && v.every(x => typeof x === "string");
const fits: Record<Kind, (v: unknown) => boolean> = {
  "string": v => typeof v === "string", "strings": isStrings, "string-or-strings": v => typeof v === "string" || isStrings(v),
  "theme-switch": v => v === "attribute" || v === "stylesheet",
  "compat": v => v === "pattern-lab-handlebars" || v === "pattern-lab-mustache",
  "theme-titles": v => isObject(v) && Object.values(v).every(t => typeof t === "string" && t.trim() !== ""),
  "global-scripts": v => Array.isArray(v) && v.every(x => typeof x === "string"
    || (isObject(x) && typeof x["src"] === "string" && (x["classic"] === undefined || typeof x["classic"] === "boolean"))),
};

/**
 * The problems of a `patternDump` field. `who` names it in each line: `pattern package "@acme/ui"`, or the project's own
 * package.json. `errors`: a field it knows with the wrong type, or a missing required one; `warnings`: a field it
 * doesn't know, with the nearest known name.
 */
export function manifestProblems(manifest: unknown, who: string, o: {
  /** A project's own field, which the config completes (own-manifest.ts): no field is required in it. */
  partial?: boolean;
} = {}): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  if (!isObject(manifest)) {
    errors.push(`${who}: "patternDump" must be an object of the package's folders, such as { "patterns": "patterns" }`);
    return { errors, warnings };
  }
  const walk = (value: Record<string, unknown>, shape: Shape, at: string): void => {
    for (const key of o.partial ? [] : shape.required ?? []) {
      if (value[key] === undefined) errors.push(`${who}: "${at}${key}" is required in "${at.slice(0, -1)}"`);
    }
    for (const [key, v] of Object.entries(value)) {
      const want = shape.keys[key];
      if (want === undefined) {
        const near = suggest(key, Object.keys(shape.keys));
        warnings.push(`${who}: "${at}${key}" is not a field Pattern Dump reads, so it is ignored${near ? `: did you mean "${at}${near}"?` : ""}`);
        continue;
      }
      if (typeof want === "string") {
        if (!fits[want](v)) errors.push(`${who}: "${at}${key}" must be ${WANTED[want]}, not ${JSON.stringify(v)}`);
      } else if (!isObject(v)) {
        errors.push(`${who}: "${at}${key}" must be an object, such as { "dir": "${key}" }, not ${JSON.stringify(v)}`);
      } else {
        walk(v, want, `${at}${key}.`);
      }
    }
  };
  walk(manifest, MANIFEST, "patternDump.");
  return { errors, warnings };
}
