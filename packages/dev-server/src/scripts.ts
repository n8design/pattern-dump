// A behaviour script as it is served: its TypeScript entry point compiled once (esbuild, @pattern-dump/build)
// and kept until the watcher reports a change to it. The script route serves it, and documents stamp its
// URL with the hash of these same bytes, so a stamp changes exactly when the served script does, an import's
// change included.
import { compileScriptFile } from "@pattern-dump/build";
import { CLASSIC_SCRIPT, classicScriptUrl, scriptUrl } from "@pattern-dump/contracts";
import { containedFile } from "./contained-file.js";
import { escapeAttr } from "./http-utils.js";
import { contentHash } from "./content-hash.js";
import { scriptFor, type ServerState } from "./server-state.js";

/** No entry point `<id>.ts` in any scripts folder. */
export class ScriptMissing extends Error {}

/** The compiled script. Throws ScriptMissing when no folder has it, or the compile error. */
export function compiledScript(state: ServerState, scriptsDirs: readonly string[], scriptId: string, classic = false): Promise<string> {
  return scriptFor(state, classic ? `${CLASSIC_SCRIPT}${scriptId}` : scriptId).get(async () => {
    // The project's scripts first, then each package's — a project script replaces a package's. Each
    // entry point must be inside its scripts folder.
    let entryPoint: string | undefined;
    for (const d of scriptsDirs) { entryPoint = (await containedFile(d, `${scriptId}.ts`)) ?? undefined; if (entryPoint) break; }
    // Say what is missing. Compiling a path we know is absent would report it as an ENOENT
    // compile error inside the preview, naming neither the id nor where it was looked for.
    if (entryPoint === undefined) throw new ScriptMissing(scriptId);
    return compileScriptFile(entryPoint, classic ? "classic" : "module");
  });
}

/** The URL of one entry of a list of scripts (CLASSIC_SCRIPT marks a classic one): a full URL as written, an id's
 *  compiled script with its stamp from `versions` (keyed by the entry). */
export function scriptEntryUrl(entry: string, versions?: ReadonlyMap<string, string>): string {
  const classic = entry.startsWith(CLASSIC_SCRIPT);
  const src = classic ? entry.slice(CLASSIC_SCRIPT.length) : entry;
  if (src.includes("://")) return src;
  const v = versions?.get(entry);
  return classic ? classicScriptUrl(src, v) : scriptUrl(src, v);
}

/** Each script's stamp: the content hash of its compiled bytes. A script that is missing or doesn't compile
 *  gets none; its URL stays bare and the script route reports why. */
export async function scriptStamps(state: ServerState, scriptsDirs: readonly string[], ids: readonly string[]): Promise<Map<string, string>> {
  const stamps = new Map<string, string>();
  await Promise.all(ids.map(async entry => {
    const classic = entry.startsWith(CLASSIC_SCRIPT);
    const id = classic ? entry.slice(CLASSIC_SCRIPT.length) : entry;
    if (id.includes("://")) return;
    try { stamps.set(entry, contentHash(await compiledScript(state, scriptsDirs, id, classic))); } catch { /* no stamp */ }
  }));
  return stamps;
}

/** The `<script>` tag of one entry of a list of scripts: a module as `type="module"`, a classic one (CLASSIC_SCRIPT)
 *  with `defer`. Both are deferred, so modules and classic scripts run in the order listed, after the markup (#358). */
export function scriptTag(entry: string, versions?: ReadonlyMap<string, string>): string {
  const src = escapeAttr(scriptEntryUrl(entry, versions));
  return entry.startsWith(CLASSIC_SCRIPT) ? `<script defer src="${src}"></script>` : `<script type="module" src="${src}"></script>`;
}
