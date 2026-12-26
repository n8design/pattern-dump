// @pattern-dump/config
// Load and validate pattern-dump.config (.ts/.json, TS wins). Shared config types.
import type { ShellBrandConfig, SwatchSlots, ThemeSwitch } from "@pattern-dump/contracts";
export type { ShellBrandConfig, SwatchSlots, ThemeSwitch };
export { ConfigError, configProblems, KIOSK_SLUG, sameHostWorkbenchPath, storefrontBasePath, suggest, validateConfig, withSourceDefaults } from "./validate.js";
export { withOwnManifest } from "./own-manifest.js";
export { manifestProblems } from "./manifest.js";

export interface AssetsConfig {
  /** Where assets live. Only 'central' (the default: one assets dir, served at /assets/) is supported
   *  so far; 'component-relative' is reserved, and the config check rejects it as not supported yet. */
  strategy?: "central" | "component-relative";
  /**
   * Asset directory (relative to project root), served at /assets/. Accepts an ARRAY of roots —
   * hTWOo needs `src/images` AND `src/fonts`. Each root is addressable by its basename under
   * /assets/ (`/assets/images/x` → `<src/images>/x`); a single root also mirrors 1:1
   * (`/assets/y` → `<dir>/y`). Relative refs in rendered markup (`../../images/icons.svg`) are
   * normalized to `/assets/…` by matching a root basename — depth-independent.
   */
  dir?: string | string[];
  /** Stylesheets to link in every preview document, before component CSS: a path relative to the
   *  assets dir, or a full URL (e.g. a web-font stylesheet), which is linked as it is. */
  css?: string[];
  /** Symbol images (one SVG per symbol in an asset root's `symbols/` folder, shown by `![Alt](#stem)` on a site page). */
  symbols?: SymbolsConfig;
}

export interface SymbolsConfig {
  /** The colour token `currentColor` becomes in a symbol's standalone file (`/_pd/symbols/<stem>.svg`), which has no
   *  text colour around it. Read from the document base layer like every token. Default: `"--color-text"`. */
  currentColor?: string;
}

export interface StylesConfig {
  /** Where styles live. Only 'parallel' (the default: a separate tree mirroring the patterns) is
   *  supported so far; 'co-located' is reserved, and the config check rejects it as not supported yet. */
  strategy?: "parallel" | "co-located";
  /** Source tree root; also the home for global/base/theme styles. */
  dir: string;
  /**
   * SCSS entry point(s) to compile for `classOwnerIndex` + CSS bucketing, relative to `dir`.
   * When set, ONLY these are compiled (one map per entry, first-writer-wins across them).
   * When absent, every non-underscore `.scss` under `dir` is compiled (the glob default).
   *
   * A single design-system bundle (e.g. `htwoo.scss`) is the intended shape: attribution is
   * source-map-mediated, so one bundle compile attributes every rule to its authoring partial.
   * Pointing at a tree with several overlapping bundles (e.g. `htwoo.scss` + `htwoo.min.scss` +
   * `style.scss`) compiles the same partials into multiple bundles and yields ambiguous, not
   * merely noisy, attribution — name the one design-system entry here.
   */
  entry?: string | string[];
  /**
   * Custom properties a component's rules may read with no declaration in any stylesheet or theme: ones a script
   * sets, or the site that uses the design system. Names, or a prefix ending in `*` (`"--dlg-*"`). Any other
   * property a component reads without a fallback and nothing declares is a warning on its Diagnostics tab and in
   * pd audit (PROPERTY_UNDECLARED).
   */
  allowProperties?: string[];
  /**
   * The DTCG file that describes the design tokens (the custom properties of the base layer and the themes on `:root`):
   * a path from the project's root. Default: `design.tokens.json` in `dir`, when it exists. `false`: none, as when the
   * file doesn't exist.
   */
  tokens?: string | false;
}

export interface ThemesConfig {
  /** Directory of the project's own theme files (custom-property value-sets). Leave it out to use
   *  only the themes pattern packages provide, with `default` naming one of them. */
  dir?: string;
  /** Default theme name applied via data-theme on the preview body: a project theme or a package's. */
  default: string;
  /** Switch wiring: attribute toggle (default) or per-theme stylesheet swap. The project's setting wins over a
   *  pattern package's; without one, a package that asks for `stylesheet` gets it. */
  switch?: ThemeSwitch;
  /** The theme picker's order: these themes first, in this order, then every other theme sorted by name. A name no
   *  theme has is a warning, not an error. Without it, every theme is sorted by name. */
  order?: string[];
  /** A theme's name for people, by its file name: `{ dark: "Dark mode", hc: "High contrast" }`. The workbench's theme
   *  picker, its Tokens view and a component page's theme control show it. A pattern package's manifest can set
   *  the same key for its themes; the project's wins. A theme without one is named after its file ("high-contrast"
   *  reads "High contrast"); a name no theme has is a warning. */
  titles?: Record<string, string>;
  /** Swatch configuration for the left-rail theme picker. */
  swatch?: {
    /**
     * Ordered CSS custom-property names sampled per theme for the swatch strip.
     * Defaults to ['--bodyBackground', '--themePrimary', '--accent'].
     * Per-theme swatchSlots override is deferred.
     */
    slots: SwatchSlots;
  };
}

export interface ShellConfig {
  /** Brand slot rendered at the top of the left rail. */
  brand?: ShellBrandConfig;
  /** The component the workbench opens on at its root, by id (`layouts/home`, `atoms/button`), in pd dev and in the
   *  static build. One that doesn't exist stops pd dev and pd build at start. Without it, the root shows the whole
   *  style guide: `patterns/index.md` as its introduction, then the top folders with their `index.md` text. */
  start?: string;
  /** The space around a component in the Stage, in rem: the preview frame's own margin, so a component doesn't touch
   *  its edge. `0` for none. Layouts and partials, whole pages, get none. Default: 1. */
  inset?: number;
  /** The workbench's credit: one line at the foot of the Nav Rail, "Pattern Dump" and its version, linking to Pattern
   *  Dump's website. `false` leaves it out. Default: true. */
  credit?: boolean;
}

/** What `<meta name="generator">` names: Pattern Dump and its version (`"version"`), Pattern Dump alone (`"name"`), or
 *  nothing (`false`). */
export const GENERATOR_SETTINGS = ["version", "name", false] as const;
export type GeneratorSetting = (typeof GENERATOR_SETTINGS)[number];

/**
 * A Pattern Dump project config.
 *
 * RESOLUTION BASE — the one rule: every directory path in this config (`patternsDir`,
 * `styles.dir`, `themes.dir`, `assets.dir`, `scriptsDir`, `helpers`, …) resolves against the
 * **project root** (the `--root` dir), NOT against this file's location and NOT against the
 * invoking `cwd`. This holds even when the file is supplied via `--config` from outside the
 * root — which is what lets PD open a read-only project it does not own.
 */
/**
 * A pattern package named in the config: the npm name, or the name plus options.
 * - `exclude`: extra globs of the package's templates to hide.
 * - `styles: false`: leave the package's stylesheets out (its templates, data, themes, scripts and
 *   assets are still used), e.g. when the project compiles that CSS itself. A package reached only
 *   as another package's peer can be named here just to carry this option.
 */
export type PackageReference = string | { name: string; exclude?: string[]; styles?: boolean };

/** Checks `pd build` can be told to skip: `a11y`, the site pages' accessibility check (axe, and one main landmark and
 *  one <h1> per page), and `html`, the components' markup checked against HTML's content model (html-validate). Every
 *  check runs unless named. */
export const SKIPPABLE_CHECKS = ["a11y", "html"] as const;
export type SkippableCheck = (typeof SKIPPABLE_CHECKS)[number];

export interface PatternDumpConfig {
  /** A JSON Schema for editors, as a JSON config may name one. Read by no part of Pattern Dump. */
  $schema?: string;
  sourceDir: string;
  patternsDir: string;
  outDir: string;
  styles: StylesConfig;
  themes?: ThemesConfig;
  /** Asset directory configuration. Served at /assets/. */
  assets?: AssetsConfig;
  /** Path to the scripts directory (relative to project root). requireScript bare ids resolve here. */
  scriptsDir?: string;
  /**
   * Project-level behaviour scripts loaded into EVERY preview (e.g. hTWOo's src/ts dialog, nav,
   * pivot, …). requireScript is per-component and cannot express "load these for every preview".
   * Each entry is a bare id resolved from `scriptsDir` (root-relative — the single resolution base)
   * or an absolute URL. Injected after markup, before the component's own requireScripts. Absent →
   * none (current behaviour).
   * `{ src, classic: true }` loads one as a classic script, not a module (#358): a script written for a classic page
   * (Pattern Lab's, a vendored library), which strict mode or module scope would break. A classic script from
   * `scriptsDir` is compiled as an iife. Modules and classic scripts run in the order listed.
   */
  globalScripts?: Array<string | { src: string; classic?: boolean }>;
  /**
   * Path to a project-level data directory (relative to the project root, the single resolution
   * base). Every `*.json` in it is deep-merged into one global context, applied BENEATH component
   * data: global → component defaults → variant → live. Component data always wins. Absent → no
   * global tier (current behaviour). Loaded once at startup — a config'd context merge, not a
   * pipeline; a `_data` edit needs a restart.
   */
  dataDir?: string;
  /**
   * Helpers for the project's template engine (Handlebars in 1.0): a directory of helper modules or a single module
   * file, relative to the project root (the single resolution base). Each module is either a registrar
   * (`module.exports = (Handlebars) => {…}`, the PatternLab/hTWOo shape) or a map of named functions.
   * Loaded once at startup; the renderer invokes them per render. Absent → core helpers only.
   */
  helpers?: string;
  /**
   * Render as Pattern Lab does, for a library migrating from it (#417), named by the engine it used there (its
   * `@pattern-lab/engine-*` dependency). `"pattern-lab-handlebars"`: an include gets only the data its caller gives
   * it, not its own `.json`, and a component preview puts its data's `bodyClass` on `<body>`.
   * `"pattern-lab-mustache"`: the same, and Mustache's name lookup (a name the current context lacks is looked up in
   * each enclosing one). A migration aid: `pd audit` lists each place that relies on it; switch it off once it lists
   * none. Absent → Pattern Dump's own rules. It covers the project's own components and those of every package that
   * doesn't declare its own: a package's `patternDump.compat` applies to its components, whatever the project sets.
   */
  compat?: "pattern-lab-handlebars" | "pattern-lab-mustache";
  /**
   * The always-injected document-base layer (M5-CSS-EXTERNAL §2.2: a preview links
   * closure + base + active theme). Names file or folder paths — e.g.
   * ['base/reset', 'base/root', 'base/font.base'] — relative to `styles.dir`; `"."` is the whole tree.
   *
   * When present and non-empty, PD links the compiled base layer (`/_pd/base.css`) into every
   * preview, BENEATH the component closure so it never overrides it. The layer holds:
   *  - every rule from a LISTED path, even one whose file belongs to a component (a component's
   *    `body` rule needed on every page, or a whole PatternLab stylesheet with `"."`);
   *  - the origin-unattributed rules — `:root`, `@font-face`, family-level classes with no single
   *    owning component — listed or not, so shared partials stay available.
   * Entries that match no file are reported at startup. Absent → not linked (a project whose classes
   * all attribute to components needs no shared layer). Class ownership is unchanged by listing: a
   * class still belongs to the component whose file authored it.
   */
  documentBase?: string[];
  /**
   * Global master switch for folder overview pages. Default: true.
   * A folder's index.md can set `overview: false` to suppress just that one folder.
   */
  overviews?: boolean;
  /** Shell chrome configuration (brand slot, future: shell tokens). */
  shell?: ShellConfig;
  /** How the site's pages, the site's feeds and the workbench name the tool that made them: `<meta name="generator">`
   *  and the feeds' `<generator>`. `"version"`: "Pattern Dump 1.2.0"; `"name"`: "Pattern Dump"; `false`: none. A
   *  generator tag of the site's own (its `partials/head` or `site.head`) wins. Default: `"version"`. */
  generator?: GeneratorSetting;
  /**
   * Pattern packages installed in this project, used ALONGSIDE its own patterns. Each package
   * describes itself with a `patternDump` field in its package.json (see PackageManifest); peer
   * dependencies that have one are followed. The project's own component wins when both define the
   * same handle. `{ name, exclude }` hides some of a package's templates (globs relative to its
   * patterns folder).
   */
  packages?: PackageReference[];
  /** Globs (relative to `patternsDir`) of the project's own templates to leave undiscovered. */
  exclude?: string[];
  /**
   * `pd build` — the static snapshot. `outDir` (relative to the root) defaults to the top-level
   * `outDir`; `basePath` is where the snapshot will be hosted ("/" at a domain root, "/docs/" under a
   * subpath) and defaults to "/". `audit: false` leaves the corpus audit out: it is not run, and the
   * workbench snapshot has no Audit tab. All three can be overridden on the command line. `skipChecks` names checks the
   * build leaves out (SKIPPABLE_CHECKS), for a quick local build: none by default, and the build report names each
   * one skipped. `--skip-checks` on the command line replaces it. `workbench: false` writes the site only:
   * for a site whose components come from a style guide package that publishes its own workbench, at
   * `site.workbenchUrl` (default: true). `outDir` and `basePath` are then not used. `graph: false` leaves the
   * project graph out of the workbench snapshot (`api/graph.json`, the same JSON as `pd graph --json`), for a project
   * whose structure shouldn't be published; `pd graph` works either way (default: true). `index: false` keeps the
   * workbench out of search engines: every HTML file `pd build` writes for it gets `noindex` (its pages, previews and
   * source views), and its `robots.txt` disallows everything under the base path (default: true; a site with
   * `index: false` keeps its workbench out too). `patternLabAddresses` forwards Pattern Lab's addresses of the
   * project's patterns to the workbench (`?p=<name>`, `patterns/<id>/<id>.rendered.html`, a folder's
   * `patterns/<id>/index.html`), so links to a style guide migrated from Pattern Lab keep working (default: on when
   * the project sets `compat`).
   */
  build?: {
    outDir?: string; basePath?: string; audit?: boolean; skipChecks?: SkippableCheck[]; workbench?: boolean; graph?: boolean; index?: boolean;
    patternLabAddresses?: boolean;
  };
  /** `pd dev`: `clearScreen: false` keeps what the terminal showed before it starts. By default pd dev clears the
   *  visible screen once at start, on a terminal only, and earlier output stays in the scrollback. `--clear-screen`
   *  and `--no-clear-screen` on the command line win over it. */
  dev?: { clearScreen?: boolean };
  /** How responsive image variants are encoded (WebP). Defaults: quality 75, effort 4. A site can override
   *  either in `site.images`. */
  images?: ImageSettings;
  /**
   * The MCP server (`pd dev`, and `pd mcp` over stdio): `host` is the name it answers on, at pd dev's port. Default:
   * `mcp.localhost`, so its address is `http://mcp.localhost:<port>/`. A name of its own: not the workbench's
   * (`localhost`, `127.0.0.1`, `pd.localhost`) nor the site's. `http://localhost:<port>/mcp` answers too, for a
   * client that doesn't resolve `*.localhost`.
   */
  mcp?: { host?: string };
  /** The website: real HTML pages, written from markdown, beside the workbench. */
  site?: SiteConfig;
}

/** How responsive image variants are encoded. */
export interface ImageSettings {
  /** WebP quality, a whole number from 1 to 100. Default: 75. */
  quality?: number;
  /** WebP effort, 0 (fastest) to 6 (smallest files). Default: 4. */
  effort?: number;
}

/** site.dates: the options of `Intl.DateTimeFormat` that write a day (DATE_OPTIONS). */
export type SiteDates = Pick<Intl.DateTimeFormatOptions, (typeof DATE_OPTIONS)[number]>;

/** The options of `Intl.DateTimeFormat` site.dates takes: those of a day. A time, its parts and a time zone are
 *  not among them (a page's date is a day). */
export const DATE_OPTIONS = ["dateStyle", "weekday", "era", "year", "month", "day", "calendar", "numberingSystem"] as const;

/** The website (`site`): its pages, where they are written and served, and the values every page shares. */
export interface SiteConfig {
  /** Folder of the pages, relative to the root. `index.md` is `/`, `guides/setup.md` is `/guides/setup/`.
   *  `pagesDir`, `patternsDir` and `outDir` are three separate folders: none is another, and none is inside
   *  another. */
  pagesDir: string;
  /** Where `pd build` writes the site, relative to the root. Its own folder, apart from the workbench
   *  snapshot, and separate from `pagesDir` and `patternsDir` (see `pagesDir`). */
  outDir: string;
  /** The host name `pd dev` serves the site on. Default: `live.localhost`. */
  host?: string;
  /**
   * Where the built workbench will be hosted: an absolute http(s) URL with no query or fragment, e.g.
   * `https://workbench.example.com/`, or, for a workbench on the site's own host, a path such as
   * `/workbench/` (then built with that base path, and its previews kept out of the site's
   * `robots.txt`; an absolute URL on `url`'s origin counts as the same host too). Loaded with exactly
   * one trailing slash, whether written with one or not; links from site pages to the workbench are
   * this value followed by a path. Used by `pd build` only: in `pd dev` those links always go to
   * `http://pd.localhost:<port>`, the workbench of the same process.
   */
  workbenchUrl?: string;
  /**
   * The site's address, such as `https://example.com/`: an absolute http(s) URL with no query or fragment; loaded
   * with exactly one trailing slash. It may have a path, such as `https://example.github.io/project/`: the site is
   * then published under that path (its base path), and every page, stylesheet, script and image it links is
   * served under it, in `pd dev` too. With it, pages get a canonical URL, Open Graph and JSON-LD, and `pd build`
   * writes a sitemap; without it they are left out, `pd build` says so once, and the site is served from `/`.
   */
  url?: string;
  /** The language of every page, as `<html lang>` takes it (a BCP 47 tag such as `de-AT`). Default: `en`. */
  lang?: string;
  /**
   * How a page's dates are written for its readers (`page.dateText`, an entry's `dateText` and the others), in the
   * style of `lang`: options of `Intl.DateTimeFormat` for a day, such as `{ day: "numeric", month: "short", year:
   * "numeric" }`. Default: `{ dateStyle: "long" }`, which is "November 1, 2026" in `en` and "1 November 2026" in
   * `en-GB`. A date is a day, so no time and no time zone: the day is written as it is, wherever the site is built.
   */
  dates?: SiteDates;
  /**
   * `false` keeps the whole site out of search engines (a staging site): every HTML file `pd build` writes for it
   * gets `noindex` (a workbench built with it too), `robots.txt` disallows everything, and there is no sitemap.
   * Default: `true`.
   */
  index?: boolean;
  /**
   * `true`: a page search engines see that has no description of its own (`description` or `seo.description`), so
   * that its meta description is the site's (`globals.description`), stops `pd build`, naming the page; so does a
   * component page (site.kiosk) whose meta description Pattern Dump made up from a template. Default: `false`, where
   * each such page is a warning in pd build. pd dev notes it either way.
   */
  requireDescription?: boolean;
  /**
   * The `<title>` of every page, such as `"{title} | {site}"`. `{title}` (required) is the page's `seo.title` when it
   * has one, else its `title`; `{site}` is the site's title (`globals.title`). A page whose title is the site's has it
   * once, and `seo.titleTemplate: false` keeps one page out. Only the `<title>`: og:title, JSON-LD, the social image
   * and listings keep `title`. Default: none, where a page's `<title>` is `title · site`, or its `seo.title` as written.
   */
  titleTemplate?: string;
  /**
   * X-ray: `true` puts `data-pd-xray="<component id>"` on the root element of each part of a site page, in pd dev and
   * pd build: the components a page places and the layout's direct includes. A component's `.md` changes that with
   * `xray: true` (marked wherever it is included) or `xray: false` (never); a private component is never marked. Each
   * page also gets the X-ray switch: the skin's `<button data-pd-xray-switch hidden>`, or the core's own, which frames
   * and names every marked part. It publishes the component names in the pages' markup. Default: off, and the pages are
   * as without it.
   */
  xray?: boolean;
  /** The image a page shows in link previews when it names none of its own: a raster image in the assets
   *  (PNG, JPEG, GIF or WebP), such as `/assets/images/share.png`. */
  image?: string;
  /**
   * Social images: each page without an `image` of its own gets a link-preview image rendered from this component of
   * the style guide, such as `{ component: "components/social-image" }`, at 1200 x 630 with the page's title. A folder
   * or page picks one of its variants with `socialImage`, or turns it off with `socialImage: false`. Off when absent.
   */
  socialImages?: { component: string };
  /** This site's image encoding, over the project's `images`. */
  images?: ImageSettings;
  /**
   * The site's own additions to every page's `<head>`, such as an analytics script or a search engine's verification
   * tag: a Handlebars file relative to the root, such as `./head.hbs`, rendered with `site` (plain Handlebars, without
   * Pattern Dump's helpers) and placed after the skin's `partials/head`. It is checked as `partials/head` is: only
   * `<meta>`, `<link>`, `<script>`, `<style>` and `<noscript>`, and none of the tags Pattern Dump writes itself.
   */
  head?: string;
  /**
   * Values every page of the site shares, such as its title or the line in its footer. Every layout gets
   * them as `site`; a page cannot set them. Which keys there are, and their types, is what the `site`
   * property of `partials/document`'s schema declares: they are checked against it, not inferred.
   *
   * One key is Pattern Dump's: `navigations`, named lists of links (a footer's, a sidebar's), each entry a
   * page, an external link or a group, nested to any depth. Their shape is fixed (SiteNavEntry) and
   * checked by Pattern Dump; the skin's schema only lists the names it uses.
   */
  globals?: Record<string, unknown> & { navigations?: Record<string, SiteNavEntry[]> };
  /**
   * The categories a page can be in (its `categories:`), by key: the only values a page may name, so a typo fails the
   * build. Independent of the folders, so a page changes category without changing its URL. A key is lowercase
   * letters, digits and hyphens. `aliases` are the category's old keys: a page that still names one builds, as the
   * category, with a note naming the page so it can be updated.
   */
  categories?: Record<string, SiteCategory>;
  /**
   * The organisation behind the site, for search engines: written as a JSON-LD `Organization` on the home page, which
   * every article names as its `publisher`. `url` defaults to `site.url`; `logo` is a raster image in the assets, as
   * `site.image` is; `profiles` are its pages elsewhere (JSON-LD `sameAs`). Only with `site.url`.
   */
  organization?: SiteOrganization;
  /**
   * The people a page can name as its author (`author: <key>`), by key: the only values a page may name. An article's
   * JSON-LD gets its author as a `Person`; a layout shows it through `page.author`.
   */
  authors?: Record<string, SiteAuthor>;
  /**
   * The tags a page can have (its `tags:`), by key, declared as categories are. Optional: without it every tag works,
   * labelled with its key. With it, it is the list, so a typo fails the build; an alias is an old key that still builds.
   */
  tags?: Record<string, SiteTag>;
  /**
   * A page per tag (`/tags/<key>/`) and an index of them (`/tags/`), each through the skin's `layouts/tag` and
   * `layouts/tags`. Left out: on when the skin has `layouts/tag`. `false`: off. `true` or an object: on, and a missing
   * layout is a problem. `path`: the URL segment (default `tags`); `title`: the index page's title (default "Tags");
   * `perPage`: each tag page's listing split into pages of that many.
   */
  tagPages?: boolean | SiteTermPages;
  /** A page per category and an index of them, as tagPages (`layouts/category`, `layouts/categories`; default path
   *  `categories`, title "Categories"). */
  categoryPages?: boolean | SiteTermPages;
  /**
   * Search with Pagefind: pd build indexes each page's own content and writes the index to `_pd/search/` in the site.
   * Pagefind is the project's own (`npm install --save-dev pagefind`). Left out: on when the project has Pagefind.
   * `true`: on, and a build without Pagefind stops. `false`: off. The search UI is a component of the skin's.
   */
  search?: boolean;
  /**
   * llms.txt (llmstxt.org): pd build writes one at the site's root, with the site's title and description and each
   * page's title, link and teaser, by collection; the same pages as the sitemap. Left out: on, unless `index` is
   * false. `false`: none.
   */
  llms?: boolean;
  /** pd build's checks of the site against its style guide. */
  checks?: SiteChecks;
  /**
   * Feeds: each folder whose index.md has `sort: date` gets one of its newest pages, and the site one across them,
   * at `<folder>/feed.xml` and `/feed.xml`. Needs `url`, as the sitemap does; none with `index: false`. Left out:
   * off. `true`: on, with the defaults. An object: on, with its settings. A folder's index.md turns its own feed off
   * with `feed: false`, or sets its `limit` and `path` under `feed:`.
   */
  feeds?: boolean | SiteFeeds;
  /**
   * Folders of another tool's finished files (a Pattern Lab or Storybook build, favicons, a font provider's CSS),
   * each published at a route of the site, unchanged: `pd build` copies them byte for byte into the site's output,
   * after its own files, and checks none of them, and `pd dev` serves them from disk. A mounted file that would take
   * the place of a file the site writes, or of another mount's, stops the build. So does a missing folder, which pd
   * build never makes: the other tool's build runs first.
   */
  mounts?: SiteMount[];
  /**
   * Generated documentation pages: one per curated component, and an overview of them, written by `pd build` as pages
   * of the site, through the skin's layouts `component` and `components`. A component is curated by `kiosk: true` in
   * its `.md` (or a folder's `index.md`, for everything beneath it; `kiosk: false` opts one out), or by
   * `components` here. Private components never get a page. Left out, there are none.
   */
  kiosk?: SiteKiosk;
  /**
   * Pages from markdown files outside `pagesDir`, such as a package's CHANGELOG.md: each file is a page of the site at
   * its `route`, as if it were the file in `pagesDir` that route names (`/changelog/core/` is `changelog/core.md`), so
   * navigation `page:` entries, folder rules and `childLayout` take it as they take that file. The entry is the page's
   * front matter: the file itself has none. A file of the pages folder at the same route stops the build. Its dates
   * come from the file's own git history.
   */
  pages?: SitePage[];
}

/** One of site.pages. */
export interface SitePage {
  /** The markdown file, relative to the project's root like every path in the config, such as "../core/CHANGELOG.md". */
  from: string;
  /** The page's route: starts and ends with "/", such as "/changelog/core/". Its folder needs an `index.md` in
   *  `pagesDir`, as every page's does. */
  route: string;
  /** The page's title, as `title:` in a page's front matter. */
  title: string;
  /** The page's layout, as `layout:` in a page's front matter. Default: its folder's `childLayout`, else `page`. */
  layout?: string;
  /** How many levels the file's headings move down, 1 to 5, capped at h6: with 1, `#` is an <h2>, so the layout's
   *  title is the page's only <h1>. Default: none. */
  headingOffset?: number;
}

/** site.kiosk: where the component pages go, how they are grouped, and which components get one. */
export interface SiteKiosk {
  /** The overview's route, which each page's sits under: starts and ends with "/", such as "/components/". A page's
   *  route is the path, then the component's slug (its name, the id's last segment, unless `slug:` in its `.md` or
   *  `slugs` here says otherwise). */
  path: string;
  /** The groups the overview and the navigation show, in this order: each holds the components it lists by id and
   *  those under its folders (component id prefixes, such as "atoms" or "organisms/cards"); readers see the title,
   *  never a folder name. A component's `kiosk-section:` in its `.md` places it when no section here holds it, in a
   *  section of that title after these. A component in more than one section stops the build; one in none is
   *  listed last, under "Components" (with sections here, a warning names it). Without any section, that is the
   *  only group. Each group lists its pages A to Z. */
  sections?: SiteKioskSection[];
  /** More components to curate, by id, beside the `kiosk: true` in `.md` files: for a design system whose files
   *  can't be changed, such as a pattern package. */
  components?: string[];
  /** A slug per component id, for a component whose `.md` can't carry `slug:` (a pattern package's). */
  slugs?: Record<string, string>;
  /** The design system's name in the generated meta descriptions: the overview's ("Browse 42 {product} components,
   *  including …") and a component page's without a description or lead of its own. Default: site.globals.title. */
  product?: string;
  /** What follows those generated descriptions after a colon, as written: what the components are, such as "pure
   *  HTML and CSS components for SharePoint." Default: none, and the description ends with a full stop. */
  descriptionSuffix?: string;
}

/** One group of site.kiosk.sections. */
export interface SiteKioskSection {
  title: string;
  /** Component id prefixes: every component beneath them. */
  folders?: string[];
  /** Component ids, so a section can cut across folders. A section lists folders, components or both. */
  components?: string[];
}

/** A folder published at a route of the site (site.mounts). */
export interface SiteMount {
  /** The folder, relative to the project's root like every path in the config, such as "../docs/htwoo-core". */
  from: string;
  /** The route it is published at, before the site's path: starts and ends with "/", such as "/htwoo-core/"; "/"
   *  publishes the folder's files at the site's root. */
  to: string;
  /** `true`: every .html file of the folder is in the sitemap, an index.html by its folder's URL, but for one whose
   *  robots meta tag says `noindex` or `none`. Default: false. */
  sitemap?: boolean;
}

/** A feed's file name: one for a feed in one format, one per format for a feed in both (default feed.xml, and
 *  rss.xml for the RSS one beside an Atom one). */
export type FeedPath = string | { atom: string; rss: string };

/** site.feeds as an object. */
export interface SiteFeeds {
  /** Atom 1.0 (the default), RSS 2.0, or both. */
  format?: "atom" | "rss" | "both";
  /** What an entry carries: the page's summary (its description, else its first paragraph). */
  content?: "summary";
  /** The newest pages each feed lists. Default: 20. */
  limit?: number;
  /** Only these folders' feeds (their paths, such as "articles"), each with `sort: date` on its index.md. Default:
   *  every such folder. */
  collections?: string[];
  /** The site's feed, across the collections' feeds. Default: true. */
  site?: boolean;
  /** The site feed's file name, at the site's root: such as "index.xml" for a feed that is there already. */
  path?: FeedPath;
  /** Who writes the site. An Atom feed needs a name; RSS gives it as each item's dc:creator. */
  author?: { name: string; url?: string };
}

/** site.checks: what pd build checks the site's classes and custom properties against. */
export interface SiteChecks {
  /**
   * A class on a page that no component or style of the style guide defines: `"warning"` (the default) lists it in
   * the report, `"error"` stops the build, `"off"` skips the check.
   */
  classes?: "warning" | "error" | "off";
  /** Classes a page may carry anyway: names, or a prefix ending in `*` (`"chart-*"`). */
  allowClasses?: string[];
  /** Custom properties JavaScript sets, which a skin's var() may read without a definition in CSS: names, or a prefix
   *  ending in `*` (`"--chart-*"`). */
  allowProperties?: string[];
}

/** site.tagPages and site.categoryPages as an object. */
export interface SiteTermPages {
  /** The pages' first URL segment: lowercase letters, digits and hyphens. */
  path?: string;
  /** The index page's title. */
  title?: string;
  /** Splits each term page's listing (`page.children`, `page.listing`) into pages of this many: page 2 on at
   *  `/<path>/<key>/page/<n>/`. A whole number from 1 to 1000. A layout's queries are never paged. */
  perPage?: number;
}

/** The organisation behind the site (`site.organization`). */
export interface SiteOrganization {
  name: string;
  /** Its address; default `site.url`. */
  url?: string;
  /** A raster image in the assets, such as "/assets/images/logo.png". */
  logo?: string;
  /** Its profiles elsewhere, as absolute http(s) URLs. */
  profiles?: string[];
}

/** A person a page can name as its author (`site.authors.<key>`). */
export interface SiteAuthor {
  name: string;
  /** Their page, an absolute http(s) URL. */
  url?: string;
}

/** A declared tag (`site.tags.<key>`): the same shape as a category. */
export type SiteTag = SiteCategory;

/** A declared category (`site.categories.<key>`). */
export interface SiteCategory {
  label: string;
  description?: string;
  /** Old keys of this category, kept after a rename. */
  aliases?: string[];
}

/**
 * One entry of a declared navigation (`site.globals.navigations.<name>`):
 * - a page, by its path in the pages folder (`"guides/setup.md"`), labelled with its title unless `label`;
 * - a page that is a parent too: `children` is a list of entries, or `"folder"` on a folder's `index.md`, which
 *   lists the folder's pages in navigation order, one level deep (a subfolder is its `index.md`);
 * - an external link: `href` is `https:`, `http:` or `mailto:`, or a path from the site's root (`/feed.xml`);
 * - a group: a `label` and its `children`, entries of any of these kinds.
 */
export type SiteNavEntry =
  | { page: string; label?: string }
  | { page: string; label?: string; children: SiteNavEntry[] | "folder" }
  | { href: string; label: string }
  | { label: string; children: SiteNavEntry[] };

/**
 * What a project writes: the config, where `sourceDir`, `patternsDir` and `styles` may be left out (a site whose
 * patterns and styles all come from pattern packages has none of its own). `validateConfig` fills them in
 * (`withSourceDefaults`), so everything that reads a loaded config gets all three.
 */
export type PatternDumpConfigInput = Omit<PatternDumpConfig, "sourceDir" | "patternsDir" | "styles">
  & Partial<Pick<PatternDumpConfig, "sourceDir" | "patternsDir" | "styles">>;

/**
 * Type checking for a config file; the object is returned unchanged. It fills in no defaults: what the config leaves
 * out is left out, so a folder the project's own package.json names (withOwnManifest) is not taken for one the config
 * names too. `validateConfig` fills the defaults, after the manifest's folders are in.
 */
export function defineConfig(config: PatternDumpConfigInput): PatternDumpConfigInput {
  return config;
}
