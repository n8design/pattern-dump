// The comparison helpers (lt, gt, lte, gte) and ifCond (#241): two numbers, or two strings that are numbers ("9",
// "10"), compare as numbers; anything else as JavaScript compares it. ifCond's operators each work as written, and
// one it doesn't know is an error naming it, never the else branch without a word.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRenderer } from "../src/index.js";
import { save } from "../../../test-support/save.js";

let tmp = "";
let render: ReturnType<typeof createRenderer>;
/** One component per template, each rendered with `data`: the answer is its text. */
let n = 0;
const templates = new Map<string, string>();
const yesNo = (cond: string) => `{{#if ${cond}}}yes{{else}}no{{/if}}`;
const ifCond = (a: string, op: string, b: string) => `{{#ifCond ${a} "${op}" ${b}}}yes{{else}}no{{/ifCond}}`;
const DATA = { nine: 9, ten: 10, zero: 0, one: 1, nil: null, empty: "", zeroText: "0", nineText: "9", tenText: "10", apple: "apple", banana: "banana", t: true, f: false };

/** Register a template; its answer comes from `answer`. */
const as = (src: string): string => { const id = `atoms/c${n++}`; templates.set(id, src); return id; };
const answer = async (id: string): Promise<string> => (await render({ component: id, data: DATA })).html.trim();

const CASES: Array<[label: string, id: string, expected: string]> = [];
for (const [helper, [nums, texts, words]] of Object.entries({
  lt: ["yes", "yes", "yes"], gt: ["no", "no", "no"], lte: ["yes", "yes", "yes"], gte: ["no", "no", "no"],
})) {
  CASES.push([`${helper} with numbers`, as(yesNo(`(${helper} nine ten)`)), nums]);
  CASES.push([`${helper} with numeric strings, as numbers ("9" against "10")`, as(yesNo(`(${helper} nineText tenText)`)), texts]);
  CASES.push([`${helper} with plain strings, as strings`, as(yesNo(`(${helper} apple banana)`)), words]);
}
CASES.push(["lte and gte with two equal numeric strings", as(`${yesNo(`(lte "10" ten)`)} ${yesNo(`(gte tenText "10")`)}`), "yes yes"]);
for (const [op, [nums, texts, words]] of Object.entries({
  "<": ["yes", "yes", "yes"], ">": ["no", "no", "no"], "<=": ["yes", "yes", "yes"], ">=": ["no", "no", "no"],
})) {
  CASES.push([`ifCond ${op} with numbers`, as(ifCond("nine", op, "ten")), nums]);
  CASES.push([`ifCond ${op} with numeric strings, as numbers`, as(ifCond("nineText", op, "tenText")), texts]);
  CASES.push([`ifCond ${op} with plain strings`, as(ifCond("apple", op, "banana")), words]);
}
for (const [op, expected] of Object.entries({ "==": "yes", "===": "yes", "!=": "no", "!==": "no" })) {
  CASES.push([`ifCond ${op} with the same value`, as(ifCond("nine", op, "nine")), expected]);
}
CASES.push(["ifCond == compares as written: 9 and \"9\" differ", as(ifCond("nine", "==", "nineText")), "no"]);
// Other values compare as JavaScript's own <, >, <= and >= do, as before 1.0.
CASES.push(["null against 0, as JavaScript compares it", as(`${yesNo("(gte nil zero)")} ${yesNo("(lte nil zero)")} ${yesNo("(lt nil zero)")} ${ifCond("nil", ">=", "zero")}`), "yes yes no yes"]);
CASES.push(["true against 1, as JavaScript compares it", as(`${yesNo("(gte t one)")} ${yesNo("(lte t one)")} ${yesNo("(gt t one)")}`), "yes yes no"]);
CASES.push(["a number against a numeric string, as numbers", as(`${yesNo("(lt nine tenText)")} ${yesNo("(gte nineText nine)")}`), "yes yes"]);
CASES.push(["\"\" against \"0\": two strings, \"\" first", as(`${yesNo("(lt empty zeroText)")} ${yesNo("(gte empty zeroText)")}`), "yes no"]);
CASES.push(["ifCond && and ||", as(`${ifCond("t", "&&", "f")} ${ifCond("t", "||", "f")}`), "no yes"]);
const UNKNOWN = as(ifCond("nine", "=>", "ten"));

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "pd-comparisons-"));
  for (const [id, src] of templates) {
    const name = id.split("/")[1]!;
    await mkdir(join(tmp, "atoms", name), { recursive: true });
    await save(join(tmp, "atoms", name, `${name}.hbs`), src);
  }
  render = createRenderer({ patternsDir: tmp });
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

describe("comparisons", () => {
  for (const [label, id, expected] of CASES) {
    it(label, async () => { expect(await answer(id)).toBe(expected); });
  }

  it("an operator ifCond doesn't know is an error that names it", async () => {
    await expect(render({ component: UNKNOWN, data: DATA })).rejects.toThrow(`ifCond: unknown operator "=>"`);
  });
});
