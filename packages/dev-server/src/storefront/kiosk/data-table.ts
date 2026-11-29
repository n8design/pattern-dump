// What a component accepts, for its page's Data section (FEAT-KIOSK decision 5, BACKLOG "A schema component"): its
// schema as rows (name, type, required, default, allowed values, description; nested objects and list items as rows
// under their parent; the x-pd- extensions in plain words), else the sample data of its data file and its variants'.

import type { DiscoveryMap } from "@pattern-dump/contracts";
import { designFiles } from "../design-files.js";
import { partLink, type PartLink, type PartLinkDeps } from "./part-link.js";

/** A note in plain words, with a link to a component where the extension names one. */
export type RowNote = { text: string; link?: PartLink };

export interface SchemaRow {
  /** The field's path: `title`, `author.name`, `items[].label`. */
  name: string;
  depth: number;
  type: string;
  required: boolean;
  /** The default as JSON, when the schema gives one. */
  default: string | null;
  /** An enum's values as JSON. */
  values: string[];
  description: string | null;
  notes: RowNote[];
}

export type ComponentData =
  | { kind: "schema"; file: string; rows: SchemaRow[]; notes: RowNote[] }
  | { kind: "sample"; file: string | null; columns: Array<{ name: string; data: Record<string, unknown> }>; keys: string[] };

type Prop = Record<string, unknown>;
const isObj = (v: unknown): v is Prop => typeof v === "object" && v !== null && !Array.isArray(v);
const typeText = (p: Prop): string => {
  const t = p["type"];
  if (Array.isArray(t)) return t.join(" or ");
  if (typeof t === "string") return t === "array" && isObj(p["items"]) && typeof p["items"]["type"] === "string" ? `list of ${p["items"]["type"]}` : t === "array" ? "list" : t;
  return p["enum"] ? "one of the values" : "any";
};

function notesOf(p: Prop, deps: PartLinkDeps & { discoveryMap: DiscoveryMap }): RowNote[] {
  const notes: RowNote[] = [];
  const component = p["x-pd-component"] ?? (isObj(p["items"]) ? p["items"]["x-pd-component"] : undefined);
  if (typeof component === "string") {
    const each = isObj(p["items"]) && p["items"]["x-pd-component"] === component;
    notes.push(deps.discoveryMap.has(component)
      ? { text: each ? "Each entry is a" : "It is a", link: partLink(component, deps) }
      : { text: `${each ? "Each entry is" : "It is"} the component ${component}` });
  }
  const image = p["x-pd-image"];
  if (isObj(image) && Array.isArray(image["widths"])) notes.push({ text: `An image from the assets, written in the widths ${image["widths"].join(", ")}` });
  if (p["contentMediaType"] === "text/markdown") notes.push({ text: "Markdown" });
  if (typeof p["x-pd-region"] === "string") notes.push({ text: `Goes into the region ${p["x-pd-region"]}` });
  if (typeof p["x-pd-view"] === "string") notes.push({ text: `Listed through the view ${p["x-pd-view"]}` });
  if (typeof p["x-pd-card"] === "string") notes.push({ text: `Each entry is shown as a ${p["x-pd-card"]}` });
  if (isObj(p["x-pd-query"])) notes.push({ text: "A query: Pattern Dump fills it with the pages it lists" });
  if (p["x-pd-toc"] === true) notes.push({ text: "The table of contents" });
  return notes;
}

function rowsOf(props: Prop, required: readonly string[], prefix: string, depth: number,
  deps: PartLinkDeps & { discoveryMap: DiscoveryMap }): SchemaRow[] {
  const rows: SchemaRow[] = [];
  for (const [key, raw] of Object.entries(props)) {
    if (!isObj(raw)) continue;
    const name = `${prefix}${key}`;
    rows.push({
      name, depth, type: typeText(raw), required: required.includes(key),
      default: raw["default"] !== undefined ? JSON.stringify(raw["default"]) : null,
      values: Array.isArray(raw["enum"]) ? raw["enum"].map(v => JSON.stringify(v)) : [],
      description: typeof raw["description"] === "string" ? raw["description"] : null,
      notes: notesOf(raw, deps),
    });
    if (isObj(raw["properties"])) rows.push(...rowsOf(raw["properties"], strings(raw["required"]), `${name}.`, depth + 1, deps));
    const items = raw["items"];
    if (isObj(items) && isObj(items["properties"])) rows.push(...rowsOf(items["properties"], strings(items["required"]), `${name}[].`, depth + 1, deps));
  }
  return rows;
}
const strings = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

const fileName = (path: string | undefined): string | null => path ? path.split(/[\\/]/).at(-1)! : null;

export async function dataOf(id: string, schema: Record<string, unknown> | undefined, variantIds: readonly string[], discoveryMap: DiscoveryMap,
  deps: PartLinkDeps): Promise<ComponentData> {
  const entry = discoveryMap.get(id);
  const d = { ...deps, discoveryMap };
  if (schema && isObj(schema["properties"])) {
    return { kind: "schema", file: fileName(entry?.schemaPath)!, rows: rowsOf(schema["properties"], strings(schema["required"]), "", 0, d), notes: [] };
  }
  const files = designFiles(discoveryMap);
  const read = async (path: string | undefined): Promise<Record<string, unknown> | null> => {
    if (!path) return null;
    const v = await files.data(path).catch(() => null);
    return isObj(v) ? v : null;
  };
  const columns: Array<{ name: string; data: Record<string, unknown> }> = [];
  const base = await read(entry?.jsonPath);
  if (base) columns.push({ name: "Default", data: base });
  for (const vid of variantIds) {
    const own = await read(discoveryMap.get(vid)?.jsonPath);
    if (own) columns.push({ name: vid.slice(id.length + 1), data: own });
  }
  return { kind: "sample", file: base ? fileName(entry?.jsonPath) : null, columns, keys: [...new Set(columns.flatMap(c => Object.keys(c.data)))] };
}
