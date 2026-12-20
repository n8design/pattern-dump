// Pattern Lab's `?p=<name>` on the start page (build.patternLabAddresses): the workbench route the name forwards to,
// from /api/pattern-lab. Without the setting the route answers 404, and the start page opens as it would anyway.
import { PD_ROUTES, type PatternLabAddresses } from "@pattern-dump/contracts";

/** The route `?p=` in `search` forwards to, and the search without it; null without `?p=` or for a name not known. */
export async function patternLabRoute(search: string): Promise<{ route: string; search: string } | null> {
  const params = new URLSearchParams(search);
  const name = params.get("p");
  if (name === null) return null;
  try {
    const res = await fetch(PD_ROUTES.patternLab);
    if (!res.ok) return null;
    const { names } = await res.json() as PatternLabAddresses;
    if (!Object.hasOwn(names, name)) return null;
    params.delete("p");
    const rest = params.toString();
    return { route: names[name]!, search: rest ? `?${rest}` : "" };
  } catch {
    return null;
  }
}
