// A schema field named like a registered helper that the template reads with a bare `{{name}}`: that mustache calls
// the helper `name` whenever one is registered, so it never shows the field. Only a bare one-name mustache does
// (helper-shadow.ts, bareCalls): a field read as an argument (`{{#if icon}}`, `{{icon icon}}`) or by a path
// (`{{this.id}}`) is read as it should be, and isn't flagged. Every property name is checked, at any depth
// (`properties`, and `items` with theirs: inside `{{#each}}` an item's fields are read by their bare names too),
// against every helper the render environment has: Handlebars' own, Pattern Dump's, and the project's. Checked at
// render, beside the placement extensions, so it shows on its component in the workbench, as a warning.

/** One problem, with the JSON pointer of the property it is about. */
export interface SchemaHelperNameProblem { path: string; message: string }

import { bareCalls } from "./helper-shadow";

const HELPER_NAME = "is the name of a registered helper";
type Prop = Record<string, unknown>;
const isObject = (v: unknown): v is Prop => typeof v === "object" && v !== null && !Array.isArray(v);

/** Every property of `schema`, at any depth, whose name is one of `helpers` and that `template` writes as a bare
 *  `{{name}}`. */
export function checkSchemaHelperNames(schema: unknown, helpers: Iterable<string>, template: string): SchemaHelperNameProblem[] {
  const bare = new Set(bareCalls(template).map(c => c.name));
  const names = new Set([...helpers].filter(h => bare.has(h)));
  const problems: SchemaHelperNameProblem[] = [];
  const walk = (node: Prop, path: string): void => {
    if (isObject(node["properties"])) {
      for (const [name, prop] of Object.entries(node["properties"])) {
        const at = `${path}/properties/${name}`;
        if (names.has(name)) {
          problems.push({ path: at, message: `"${name}" ${HELPER_NAME}, so {{${name}}} in the template calls the helper, not this field: write {{this.${name}}}, or give the field another name` });
        }
        if (isObject(prop)) walk(prop, at);
      }
    }
    if (isObject(node["items"])) walk(node["items"], `${path}/items`);
  };
  if (isObject(schema)) walk(schema, "#");
  return problems;
}

/** Whether a diagnostic's message is one of `checkSchemaHelperNames`' problems. */
export const isHelperNameProblem = (message: string): boolean => message.includes(`" ${HELPER_NAME}, so {{`);
