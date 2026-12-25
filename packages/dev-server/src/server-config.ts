// Resolved server configuration — every path and flag derived from PatternDumpConfig, once.
//
// PURE: path resolution and flag defaulting only, no I/O and no await. That is what makes it
// separable from the subsystem init that follows it in startDevServer (highlighter, renderer,
// hotreloader, sass tracker), which does have I/O and produces live objects.
//
// Everything is resolved against `cwd` — the ONE resolution base. PD reads foreign design systems
// whose config paths are relative to their own root, not to PD's, and `--root` may differ from
// `--config`; resolving in one place is what keeps that straight.

import { basename, join, resolve } from "@pattern-dump/contracts/path";
import type { ImageEncoding } from "@pattern-dump/build";
import { storefrontBasePath, type FeedPath, type PatternDumpConfig, type SiteFeeds, type SiteAuthor, type SiteCategory, type SiteOrganization, type SiteTermPages } from "@pattern-dump/config";
import { CLASSIC_SCRIPT, PD_HOSTS, type ThemeSwitch } from "@pattern-dump/contracts";
import type { PatternRoot } from "@pattern-dump/discovery";
import type { ResolvedPackage } from "./packages.js";
import { DEFAULT_DATES } from "./storefront/date-text.js";

/** One SCSS tree to attribute and bucket: the project's `styles.dir`, or a package's. */
export interface StyleRoot {
  readonly dir: string;
  /** Compile only these entries (absolute); absent → every non-partial file under `dir`. */
  readonly entries: string[] | undefined;
  /** Package name; absent for the project. */
  readonly source?: string;
  /** documentBase: paths (relative to `dir`) whose rules always go into the base layer. */
  readonly base?: readonly string[];
  /** The project's root (links.ts). */
  readonly projectRoot?: string;
  /** The DTCG file that describes this root's design tokens (tokens.ts): styles.tokens, a package's
   *  patternDump.styles.tokens, else `design.tokens.json` in `dir`. `named`: the config or manifest names it, so a
   *  missing file is said. Absent: styles.tokens is false. */
  readonly tokens?: { readonly file: string; readonly named: boolean };
}

/** The DTCG file's name in a styles folder, when the config doesn't name one (styles.tokens). */
export const DTCG_FILE = "design.tokens.json";

export interface ResolvedConfig {
  readonly port: number;
  readonly wsPort: number;
  readonly cwd: string;
  readonly config: PatternDumpConfig;

  /** Pattern packages in use, in precedence order (named first, then their peers). */
  readonly packages: ResolvedPackage[];
  /** Every patterns folder: the project's first, then each package's. Discovery reads all of them. */
  readonly patternRoots: PatternRoot[];
  /** The same folders as plain paths, for folder `index.md` lookups (project first). */
  readonly patternDirs: string[];
  /** Every SCSS tree: the project's first, then each package's. */
  readonly styleRoots: StyleRoot[];
  /** Global data folders, packages first so the project's data overrides theirs. */
  readonly dataDirs: string[];
  /** Helper modules or folders, packages first so a project helper can replace a package's. */
  readonly helperPaths: string[];
  /** Behaviour script folders, searched in order (project first). */
  readonly scriptsDirs: string[];

  /** The PROJECT's own patterns folder — what the watcher and `pd export` work on. */
  readonly patternsDir: string;
  /** The PROJECT's own styles folder. */
  readonly stylesDir: string;
  /** When set, compile only these SCSS entries for the class-owner index; when absent,
   *  buildAllStyleData falls back to the non-underscore glob. */
  readonly stylesEntries: string[] | undefined;
  /** styles.allowProperties: custom properties a component may read that nothing declares. */
  readonly allowProperties: readonly string[];
  /** Every theme folder, project first. */
  readonly themeDirs: string[];
  /** Each theme folder with the root it belongs to (`source` absent for the project) and that root's default theme, in
   *  the order of `themeDirs`. */
  readonly themeRoots: ReadonlyArray<{ dir: string; source?: string; default?: string }>;
  /** The first theme folder (the project's when it declares themes); null when no source has themes. */
  readonly themesDir: string | null;
  readonly defaultTheme: string | undefined;

  /** Asset roots, each addressable by basename under /assets/; the first also mirrors 1:1. */
  readonly assetRoots: string[];
  readonly assetRootNames: string[];
  /** The first asset root, for single-root consumers. */
  readonly assetsDir: string | null;
  readonly assetsCss: string[];
  /** The colour token `currentColor` becomes in a symbol's standalone file (assets.symbols.currentColor). */
  readonly symbolsCurrentColor: string;

  readonly scriptsDir: string | null;
  /** Bare ids/URLs loaded into every preview (the project behaviour layer). */
  readonly globalScripts: string[];
  /** Prepend globalScripts to a component's own requireScripts, deduped, so they load first. */
  withGlobalScripts(own: string[] | undefined): string[];

  /** How image variants are encoded: `images` from the config over the defaults (quality 75, effort 4). */
  readonly images: ImageEncoding;
  /** The host the MCP server answers on (config `mcp.host`, default mcp.localhost), lowercase. */
  readonly mcpHost: string;
  /** The storefront, when the project has one: its folders resolved against the root, and the host
   *  `pd dev` serves it on. null without a `site` block — every host then serves the workbench. */
  readonly storefront: {
    readonly pagesDir: string;
    readonly outDir: string;
    readonly host: string;
    readonly site: Record<string, unknown> | undefined;
    readonly workbenchUrl: string | undefined;
    /** storefront.image: the link-preview image of every page that names none (a /assets/… path). */
    readonly image: string | undefined;
    /** storefront.socialImages.component: the component social images are rendered from; undefined when off. */
    readonly socialImages: { readonly component: string } | undefined;
    /** storefront.url: the site's address, with one trailing slash; undefined when it is not set. */
    readonly url: string | undefined;
    /** The path the site is published under: storefront.url's path, "/" at a host's root or with no url. pd dev
     *  serves the site under it too; every reference its pages and stylesheets make gets it (base-path.ts). */
    readonly basePath: string;
    /** storefront.lang, for <html lang>: "en" unless set. */
    readonly lang: string;
    /** storefront.dates: how dates are written for readers, in the style of `lang`; { dateStyle: "long" } unless set. */
    readonly dates: Intl.DateTimeFormatOptions;
    /** How the site's image variants are encoded: the project's `images`, with `storefront.images` over it. */
    readonly images: ImageEncoding;
    /** storefront.index: false keeps the whole site out of search engines. */
    readonly index: boolean;
    /** site.requireDescription: a page search engines see with the site's description for its own stops pd build. */
    readonly requireDescription: boolean;
    /** site.titleTemplate: the <title> of every page, such as "{title} | {site}"; undefined for `title · site`. */
    readonly titleTemplate: string | undefined;
    /** site.xray: X-ray markers on the site's pages (storefront/xray.ts). */
    readonly xray: boolean;
    /** storefront.head, resolved against the root: the site's own head additions (a Handlebars file). */
    readonly head: string | undefined;
    /** storefront.head as the config writes it, for messages. */
    readonly headName: string | undefined;
    /** storefront.categories: what a page's `categories:` may name. */
    readonly categories: Readonly<Record<string, SiteCategory>> | undefined;
    /** storefront.tags: what a page's `tags:` may name; any tag when left out. */
    readonly tags: Readonly<Record<string, SiteCategory>> | undefined;
    /** site.authors: what a page's `author:` may name. */
    readonly authors: Readonly<Record<string, SiteAuthor>> | undefined;
    /** site.organization: the JSON-LD Organization on the home page, the publisher of every article. */
    readonly organization: SiteOrganization | undefined;
    /** storefront.tagPages and storefront.categoryPages, as the config writes them (terms.ts reads them). */
    readonly tagPages: boolean | SiteTermPages | undefined;
    readonly categoryPages: boolean | SiteTermPages | undefined;
    /** storefront.llms: pd build writes llms.txt; false for a site with index: false. */
    readonly llms: boolean;
    /** storefront.checks, with its defaults: the class check warns, nothing is allowed beyond the built-in lists. */
    readonly checks: { readonly classes: "warning" | "error" | "off"; readonly allowClasses: readonly string[]; readonly allowProperties: readonly string[] };
    /** storefront.search as the config writes it (search.ts reads it). */
    readonly search: boolean | undefined;
    /** storefront.feeds with its defaults; undefined when feeds are off. */
    readonly feeds: FeedConfig | undefined;
    /** storefront.mounts (mounts.ts): each folder resolved against the root, as the config names it, its route, and
     *  whether its pages are in the sitemap. Empty without mounts. */
    readonly mounts: readonly SiteMountConfig[];
    /** site.pages (storefront/pages.ts): the markdown files outside pagesDir that are pages, each resolved against the
     *  root. Empty without any. */
    readonly pages: readonly SitePageSource[];
    /** site.kiosk (storefront/kiosk/): the component pages; undefined when there are none. */
    readonly kiosk: KioskConfig | undefined;
  } | null;

  readonly overviewsEnabled: boolean;
  /** Inject the compiled base layer (/_pd/base.css) beneath every preview's closure. Only when
   *  documentBase is declared and non-empty — absent means not linked. */
  readonly documentBaseEnabled: boolean;
  /** 'stylesheet' links ONLY the active theme (correct for bare-`:root` theme sets like hTWOo's,
   *  which collide when all are linked); 'attribute' (default) links all and toggles [data-theme]. */
  readonly themeSwitch: ThemeSwitch;
  /** themes.order: the picker's order (themes.ts orderThemeNames); empty without it. */
  readonly themeOrder: readonly string[];
  /** Each theme's name for people (themes.titles): the packages' first, the project's over them. */
  readonly themeTitles: Readonly<Record<string, string>>;
  /** Where the theme switch came from, when the project's setting and a pattern package's differ: one line each, for
   *  the terminal (surfacing.ts). Empty when they agree or only one says. */
  readonly themeSwitchNotes: readonly string[];
  /** Swatch properties for the PROJECT's themes (config.themes.swatch.slots). */
  readonly swatchSlots: string[];
  /** Swatch properties for a pattern package's themes, which the project config does not describe. */
  readonly packageSwatchSlots: string[];
}

/**
 * Asset roots hidden by an earlier root with the same folder name. `/assets/<name>/…` is served from
 * the FIRST root called `<name>` (the project's come first), so a later one is never reachable, not
 * even for files only it has. `pd dev` warns about these, and `pd build` leaves them out.
 */
export function shadowedAssetRoots(assetRoots: readonly string[]): { root: string; by: string }[] {
  const first = new Map<string, string>();
  const shadowed: { root: string; by: string }[] = [];
  for (const root of assetRoots) {
    const by = first.get(basename(root));
    if (by === undefined) first.set(basename(root), root);
    else if (by !== root) shadowed.push({ root, by });
  }
  return shadowed;
}

/** site.globals.title, when it is a text. */
const globalTitle = (globals: Record<string, unknown> | undefined): string | undefined =>
  typeof globals?.["title"] === "string" && globals["title"].trim() !== "" ? globals["title"].trim() : undefined;

/** site.kiosk with its defaults. */
export interface KioskConfig {
  readonly path: string;
  readonly sections: readonly { readonly title: string; readonly folders: readonly string[]; readonly components: readonly string[] }[];
  readonly components: readonly string[];
  readonly slugs: Readonly<Record<string, string>>;
  /** site.kiosk.product, else site.globals.title; undefined when neither is set. */
  readonly product: string | undefined;
  readonly descriptionSuffix: string | undefined;
}

/** One of site.pages: `file` resolved against the root, `name` as the config writes it (for messages). */
export interface SitePageSource {
  readonly name: string; readonly file: string; readonly route: string; readonly title: string;
  readonly layout?: string; readonly headingOffset?: number;
}
/** One of site.mounts, resolved: `from` against the root, `name` as the config writes it (for messages). */
export interface SiteMountConfig { readonly name: string; readonly from: string; readonly to: string; readonly sitemap: boolean }

/** site.feeds, with its defaults (Atom, 20 pages, every dated collection, the site feed at feed.xml). */
export interface FeedConfig {
  readonly format: "atom" | "rss" | "both";
  readonly limit: number;
  /** Only these folders' feeds, by path ("articles"); undefined: every folder with sort: date. */
  readonly collections: readonly string[] | undefined;
  readonly site: boolean;
  /** The site feed's file name, or one per format for a feed in both. */
  readonly path: FeedPath | undefined;
  readonly author: { readonly name: string; readonly url?: string } | undefined;
}

function feedConfig(feeds: boolean | SiteFeeds | undefined): FeedConfig | undefined {
  if (feeds === undefined || feeds === false) return undefined;
  const o = feeds === true ? {} : feeds;
  return { format: o.format ?? "atom", limit: o.limit ?? 20, collections: o.collections, site: o.site !== false,
    path: o.path, author: o.author };
}

const DEFAULT_SWATCH_SLOTS = ["--bodyBackground", "--themePrimary", "--accent"];

export function resolveServerConfig(
  config: PatternDumpConfig,
  cwd: string,
  opts: { port?: number; wsPort?: number } = {},
  packages: ResolvedPackage[] = [],
): ResolvedConfig {
  const port   = opts.port   ?? Number(process.env["PD_PORT"]    ?? 4000);
  const wsPort = opts.wsPort ?? Number(process.env["PD_WS_PORT"] ?? (port + 1));

  const patternsDir   = resolve(cwd, config.patternsDir);
  const stylesDir     = resolve(cwd, config.styles.dir);
  const stylesEntries = config.styles.entry
    ? (Array.isArray(config.styles.entry) ? config.styles.entry : [config.styles.entry])
        .map(e => resolve(stylesDir, e))
    : undefined;

  const inPackage = (p: ResolvedPackage, rel: string): string => join(p.dir, rel);
  const asList = <T>(v: T | T[] | undefined): T[] => v === undefined ? [] : Array.isArray(v) ? v : [v];

  const patternRoots: PatternRoot[] = [
    { dir: patternsDir, projectRoot: cwd, ...(config.exclude?.length ? { exclude: config.exclude } : {}) },
    ...packages.filter(p => p.manifest.patterns).map(p => ({
      dir: inPackage(p, p.manifest.patterns!), source: p.name, projectRoot: cwd, ...(p.exclude.length ? { exclude: p.exclude } : {}),
    })),
  ];
  const styleRoots: StyleRoot[] = [
    { dir: stylesDir, entries: stylesEntries, base: config.documentBase, projectRoot: cwd,
      ...(config.styles.tokens === false ? {} : { tokens: typeof config.styles.tokens === "string"
        ? { file: resolve(cwd, config.styles.tokens), named: true } : { file: join(stylesDir, DTCG_FILE), named: false } }) },
    ...packages.filter(p => p.manifest.styles && p.styles).map(p => {
      const dir = inPackage(p, p.manifest.styles!.dir);
      const entries = asList(p.manifest.styles!.entry).map(e => resolve(dir, e));
      const named = p.manifest.styles!.tokens;
      return { dir, entries: entries.length ? entries : undefined, source: p.name, base: p.manifest.styles!.documentBase, projectRoot: cwd,
        tokens: named ? { file: inPackage(p, named), named: true } : { file: join(dir, DTCG_FILE), named: false } };
    }),
  ];

  // Themes from every source — the project's folder first, so its theme wins a name clash. Components
  // built on a package need that package's themes even when the project adds its own.
  const themePackages = packages.filter(p => p.manifest.themes);
  const themeDirs = [
    ...(config.themes?.dir ? [resolve(cwd, config.themes.dir)] : []),
    ...themePackages.map(p => inPackage(p, p.manifest.themes!.dir)),
  ];
  // The project's own setting wins. Without one, 'stylesheet' as soon as a package needs it: its bare `:root` sets
  // collide when all are linked, while [data-theme]-scoped sets work in either mode.
  const own = config.themes?.switch;
  const packageSwitches = themePackages.flatMap(p => p.manifest.themes!.switch ? [{ name: p.name, value: p.manifest.themes!.switch }] : []);
  const themeSwitch: ThemeSwitch = own ?? (packageSwitches.some(p => p.value === "stylesheet") ? "stylesheet" : "attribute");
  const themeSwitchNotes = own === undefined ? [] : packageSwitches.filter(p => p.value !== own).map(p =>
    `themes.switch is "${own}", and the pattern package ${p.name} asks for "${p.value}": the project's setting is used`);

  const assetRoots = [
    ...asList(config.assets?.dir).map(d => resolve(cwd, d)),
    ...packages.flatMap(p => (p.manifest.assets ?? []).map(a => inPackage(p, a))),
  ];

  // `{ src, classic: true }` is a classic script (#358): CLASSIC_SCRIPT before its id or URL, as every list of scripts
  // carries it.
  const scriptEntry = (s: string | { src: string; classic?: boolean }): string =>
    typeof s === "string" ? s : s.classic ? `${CLASSIC_SCRIPT}${s.src}` : s.src;
  const globalScripts = [...new Set([
    ...packages.flatMap(p => (p.manifest.globalScripts ?? []).map(scriptEntry)),
    ...(config.globalScripts ?? []).map(scriptEntry),
  ])];
  const scriptsDirs = [
    ...(config.scriptsDir ? [resolve(cwd, config.scriptsDir)] : []),
    ...packages.filter(p => p.manifest.scripts).map(p => inPackage(p, p.manifest.scripts!)),
  ];
  // The defaults the step 4 recon measured with: WebP quality 75, effort 4.
  const images: ImageEncoding = { quality: 75, effort: 4, ...config.images };
  const documentBaseEnabled = (Array.isArray(config.documentBase) && config.documentBase.length > 0)
    || packages.some(p => p.styles && (p.manifest.styles?.documentBase?.length ?? 0) > 0);

  return {
    port, wsPort, cwd, config,
    packages,
    patternRoots,
    patternDirs: patternRoots.map(r => r.dir),
    styleRoots,
    dataDirs: [
      ...packages.filter(p => p.manifest.data).map(p => inPackage(p, p.manifest.data!)),
      ...(config.dataDir ? [resolve(cwd, config.dataDir)] : []),
    ],
    helperPaths: [
      ...packages.filter(p => p.manifest.helpers).map(p => inPackage(p, p.manifest.helpers!)),
      ...(config.helpers ? [resolve(cwd, config.helpers)] : []),
    ],
    scriptsDirs,
    patternsDir,
    stylesDir,
    stylesEntries,
    allowProperties: config.styles.allowProperties ?? [],
    themeDirs,
    themeRoots: [
      ...(config.themes?.dir ? [{ dir: resolve(cwd, config.themes.dir), ...(config.themes.default !== undefined ? { default: config.themes.default } : {}) }] : []),
      ...themePackages.map(p => ({ dir: inPackage(p, p.manifest.themes!.dir), source: p.name,
        ...(p.manifest.themes!.default !== undefined ? { default: p.manifest.themes!.default } : {}) })),
    ],
    themesDir: themeDirs[0] ?? null,
    defaultTheme: config.themes?.default ?? themePackages[0]?.manifest.themes?.default,
    assetRoots,
    assetRootNames: assetRoots.map(r => basename(r)),
    assetsDir:      assetRoots[0] ?? null,
    assetsCss:      config.assets?.css ?? [],
    symbolsCurrentColor: config.assets?.symbols?.currentColor ?? "--color-text",
    scriptsDir:     scriptsDirs[0] ?? null,
    globalScripts,
    withGlobalScripts: (own) => [...new Set([...globalScripts, ...(own ?? [])])],
    mcpHost: (config.mcp?.host ?? PD_HOSTS.mcp).toLowerCase(),
    storefront: config.site ? {
      pagesDir: resolve(cwd, config.site.pagesDir),
      outDir: resolve(cwd, config.site.outDir),
      host: (config.site.host ?? PD_HOSTS.storefront).toLowerCase(),
      site: config.site.globals,
      workbenchUrl: config.site.workbenchUrl,
      image: config.site.image,
      socialImages: config.site.socialImages,
      url: config.site.url,
      basePath: storefrontBasePath(config.site),
      lang: config.site.lang ?? "en",
      dates: config.site.dates ?? DEFAULT_DATES,
      index: config.site.index !== false,
      requireDescription: config.site.requireDescription === true,
      titleTemplate: config.site.titleTemplate,
      xray: config.site.xray === true,
      images: { ...images, ...config.site.images },
      head: config.site.head !== undefined ? resolve(cwd, config.site.head) : undefined,
      headName: config.site.head,
      categories: config.site.categories,
      tags: config.site.tags,
      authors: config.site.authors,
      organization: config.site.organization,
      tagPages: config.site.tagPages,
      categoryPages: config.site.categoryPages,
      search: config.site.search,
      llms: config.site.index !== false && config.site.llms !== false,
      feeds: feedConfig(config.site.feeds),
      mounts: (config.site.mounts ?? []).map(m => ({ name: m.from, from: resolve(cwd, m.from), to: m.to, sitemap: m.sitemap === true })),
      pages: (config.site.pages ?? []).map(p => ({ name: p.from, file: resolve(cwd, p.from), route: p.route, title: p.title,
        ...(p.layout !== undefined ? { layout: p.layout } : {}), ...(p.headingOffset !== undefined ? { headingOffset: p.headingOffset } : {}) })),
      kiosk: config.site.kiosk ? {
        path: config.site.kiosk.path, sections: (config.site.kiosk.sections ?? []).map(s => ({ title: s.title, folders: s.folders ?? [], components: s.components ?? [] })),
        components: config.site.kiosk.components ?? [], slugs: config.site.kiosk.slugs ?? {},
        product: config.site.kiosk.product?.trim() ?? globalTitle(config.site.globals),
        descriptionSuffix: config.site.kiosk.descriptionSuffix?.trim(),
      } : undefined,
      checks: {
        classes: config.site.checks?.classes ?? "warning",
        allowClasses: config.site.checks?.allowClasses ?? [],
        allowProperties: config.site.checks?.allowProperties ?? [],
      },
    } : null,
    images,
    overviewsEnabled:    config.overviews !== false,
    documentBaseEnabled,
    themeSwitch,
    themeOrder:          config.themes?.order ?? [],
    // A theme name the project and a package share is the project's theme, as is its title; between packages, the
    // first one's, as its theme is (themeDirs).
    themeTitles:         Object.assign({}, ...[...themePackages].reverse().map(p => p.manifest.themes!.titles ?? {}), config.themes?.titles ?? {}),
    themeSwitchNotes,
    swatchSlots:         config.themes?.swatch?.slots ?? DEFAULT_SWATCH_SLOTS,
    packageSwatchSlots:  DEFAULT_SWATCH_SLOTS,
  };
}
