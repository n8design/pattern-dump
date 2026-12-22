// How the site's pages are read for a server, a build or a command: one set of options, so pd dev, pd build and the
// commands that build the project graph without a server (graph/standalone.ts) read the same model. Live (pd dev)
// shows drafts and scheduled pages; otherwise they are left out, as if their files weren't there. pd social shows
// scheduled pages and leaves drafts out (`scheduled: "show"`), so a scheduled page's card is ready on its day.

import { sameHostWorkbenchPath } from "@pattern-dump/config";
import type { ComponentTree, DiscoveryMap } from "@pattern-dump/contracts";
import type { PatternDirs } from "../pattern-dirs.js";
import { kioskModel } from "./kiosk/index.js";
import type { ResolvedConfig } from "../server-config.js";
import { layoutIndex } from "./layout-index.js";
import { readPages } from "./pages.js";
import { readSchema } from "./declared-values.js";
import { designFiles } from "./design-files.js";
import { SINCE_1_0 } from "./frontmatter-contract.js";

type Site = NonNullable<ResolvedConfig["storefront"]>;

/** The cache key and the reading of the site's pages for `today`, with the skin's layouts by name (tag and category
 *  pages are generated through them, terms.ts). */
export async function sitePagesRead(sf: Site, o: {
  /** The project's root (links.ts). */
  project: string;
  live: boolean; today: string; discoveryMap?: DiscoveryMap; scheduled?: "show";
  /** The component pages' sources (site.kiosk): given for pd build only, which writes them. */
  kiosk?: { patternDirs: PatternDirs; tree: () => Promise<ComponentTree> };
}): Promise<{
  key: string; read: () => ReturnType<typeof readPages>;
}> {
  const index = o.discoveryMap ? await layoutIndex(o.discoveryMap) : undefined;
  const layouts = index ? [...index.names] : undefined;
  // The layouts that declare a key the build reads since 1.0 themselves (frontmatter-contract.ts, SINCE_1_0): on their
  // pages it stays theirs. By key, each with its layouts' names.
  const layoutOwns = new Map<string, Set<string>>();
  for (const name of layouts ?? []) {
    const id = index!.idOf(name);
    const schema = id ? (await readSchema(o.discoveryMap!.get(id)?.schemaPath, designFiles(o.discoveryMap!))).schema : undefined;
    for (const key of Object.keys(SINCE_1_0)) {
      if (schema?.properties && Object.hasOwn(schema.properties, key)) layoutOwns.set(key, new Set([...layoutOwns.get(key) ?? [], name]));
    }
  }
  const pages = (): ReturnType<typeof readPages> => readPages(sf.pagesDir, {
      workbenchPath: sameHostWorkbenchPath(sf), drafts: o.live ? "show" : "leave-out", scheduled: o.live || o.scheduled === "show" ? "show" : "leave-out",
      today: o.today, categories: sf.categories, tags: sf.tags, authors: sf.authors, tagPages: sf.tagPages, categoryPages: sf.categoryPages, sources: sf.pages,
      project: o.project, ...(layouts ? { layouts: new Set(layouts) } : {}), ...(layoutOwns.size ? { layoutOwns } : {}),
    });
  return {
    key: JSON.stringify([o.today, layouts ?? null, [...layoutOwns].map(([k, v]) => [k, [...v]])]),
    read: async () => {
      const model = await pages();
      // The component pages, after the site's own (and its tag and category pages), checked against all of them.
      if (!sf.kiosk || !o.kiosk || !o.discoveryMap || !layouts || o.live || model.problems.length) return model;
      const { kiosk, problems } = await kioskModel({
        config: sf.kiosk, tree: await o.kiosk.tree(), discoveryMap: o.discoveryMap, patternDirs: o.kiosk.patternDirs,
        layouts: new Set(layouts), model,
      });
      model.problems.push(...problems);
      if (problems.length) return model;
      model.components = kiosk;
      for (const p of kiosk.pages.values()) model.pages.push({ route: p.route, title: p.title, layout: p.layout });
      return model;
    },
  };
}
