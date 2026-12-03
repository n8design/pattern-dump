// What an installed pattern-dump offers a project as values: the names its types declare as importable values, and
// the names its runtime entry exports. They must be the same, or a project's import type-checks and then fails at
// runtime (1.0: the types offered validateConfig and others that only the config package has). verify-install.mjs
// runs this against the installed package.
//
//   node scripts/published-values.mjs <project>    print both lists for a project with pattern-dump installed
//
// TypeScript decides what counts as a value, as a project would meet it: a file imports every name the entry
// declares, by name, and uses each as a value; a name it refuses (a type, or one exported with `export type`) isn't
// one. A namespace import can't be used: it lets `export type` names through.

import { createRequire } from "node:module";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const OPTIONS = {
  module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, target: ts.ScriptTarget.ES2022,
  noEmit: true, skipLibCheck: true, types: [],
};

/** The value names the installed package declares and the ones its entry exports at runtime, each sorted. */
export async function publishedValues(project) {
  const pkg = join(project, "node_modules/pattern-dump");
  const entry = join(pkg, "dist/index.d.ts");
  let program = ts.createProgram([entry], OPTIONS);
  let checker = program.getTypeChecker();
  const names = checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(entry))).map(s => s.name);

  // Inside the project, so "pattern-dump" resolves as the project's own import does.
  const dir = await mkdtemp(join(project, ".pd-published-values-"));
  try {
    const consumer = join(dir, "consumer.mts");
    await writeFile(consumer, `import { ${names.map((n, i) => `${n} as v${i}`).join(", ")} } from "pattern-dump";\n`
      + names.map((_, i) => `void v${i};`).join("\n") + "\n");
    program = ts.createProgram([consumer], OPTIONS);
    const refused = new Set(ts.getPreEmitDiagnostics(program)
      .filter(d => d.file?.fileName === consumer && d.start !== undefined)
      .map(d => d.file.getLineAndCharacterOfPosition(d.start).line - 1));
    // The import line itself must compile: an error there would hide every name.
    if (refused.has(-1)) throw new Error("published-values: the import of pattern-dump's names doesn't compile");
    const declared = names.filter((_, i) => !refused.has(i)).sort();
    const runtime = Object.keys(await import(pathToFileURL(join(pkg, "dist/index.js")).href)).sort();
    return { declared, runtime, names: [...names].sort() };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { declared, runtime } = await publishedValues(process.argv[2] ?? ".");
  console.log(`declared: ${declared.join(", ")}\nruntime:  ${runtime.join(", ")}`);
}
