// render()'s shape check (SHAPE_MISMATCH): each value the merged data holds where the schema declares a type has that
// type, at every depth: an object's `properties` and a list's `items` (#425). Before, only the top level was compared.
// A list is JSON's array, not an object (typeof [] is "object"), so it is told apart first. A value of the wrong type
// is reported and not looked into. The same mismatch in many items of a list is one finding, at the first, with the
// count. Tuple `items` (an array of schemas), `$ref` and the combinators are not followed.

export interface ShapeNode {
  type?: string | string[];
  properties?: Record<string, ShapeNode>;
  items?: ShapeNode | ShapeNode[];
}

export interface ShapeMismatch {
  /** The field's path in the data: `title`, `author.name`, `items[1].title`. */
  field: string;
  /** The schema's place for it, as a JSON pointer: `#/properties/items/items/properties/title`. */
  pointer: string;
  expected: string[];
  got: string;
  /** How many values at this schema place have the wrong type (more than one only inside a list). */
  count: number;
}

const isNode = (n: unknown): n is ShapeNode => typeof n === "object" && n !== null && !Array.isArray(n);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function shapeMismatches(schema: ShapeNode, data: Record<string, unknown>): ShapeMismatch[] {
  const found = new Map<string, ShapeMismatch>();
  const walk = (node: unknown, val: unknown, field: string, pointer: string): void => {
    if (val === undefined || val === null || !isNode(node)) return;
    if (node.type) {
      const expected = Array.isArray(node.type) ? node.type : [node.type];
      const got = Array.isArray(val) ? "array" : typeof val;
      const json = got === "number" ? (Number.isInteger(val) ? "integer" : "number") : got;
      if (!expected.includes(json) && !expected.includes(got)) {
        const seen = found.get(pointer);
        if (seen) seen.count++;
        else found.set(pointer, { field, pointer, expected, got, count: 1 });
        return;
      }
    }
    if (isNode(node.properties) && isRecord(val)) {
      for (const [key, def] of Object.entries(node.properties)) {
        walk(def, val[key], field ? `${field}.${key}` : key, `${pointer}/properties/${key}`);
      }
    }
    if (isNode(node.items) && Array.isArray(val)) {
      val.forEach((item, i) => walk(node.items, item, `${field}[${i}]`, `${pointer}/items`));
    }
  };
  // The root is the data itself, always an object: only its properties are compared.
  for (const [key, def] of Object.entries(isNode(schema.properties) ? schema.properties : {})) {
    walk(def, data[key], key, `#/properties/${key}`);
  }
  return [...found.values()];
}

/** The finding's message: the top level reads as it always has; a repeated one in a list says how many more. */
export function shapeMismatchMessage(m: ShapeMismatch): string {
  const more = m.count > 1 ? ` (and in ${m.count - 1} more item${m.count === 2 ? "" : "s"} of the list)` : "";
  return `Field "${m.field}" expected ${m.expected.join(" | ")} but got ${m.got}${more}`;
}
