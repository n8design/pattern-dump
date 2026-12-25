# Configuration

Pattern Dump reads `pattern-dump.config.ts` from the project root, or `pattern-dump.config.json` if there
is no TypeScript file. `--config <path>` uses a file elsewhere.

**Every path in the config resolves against the project root**: the folder `pd` runs in, or `--root`.
Not against the config file's location, even when `--config` points outside the root.

The config is checked when it is loaded. A missing required option, an unknown option or a value of the
wrong type stops `pd` with a list of every problem, and a likely typo gets a suggestion:

```
[pd] Error: pattern-dump.config.json: invalid config
  - missing required "outDir" (found "outdir": did you mean "outDir"?)
```

```ts
import { defineConfig } from "pattern-dump";

export default defineConfig({
  sourceDir: "./src",
  patternsDir: "./src/patterns",
  outDir: "./dist",

  styles: { strategy: "parallel", dir: "./src/styles" },
  documentBase: ["base"],

  themes: {
    dir: "./themes",
    default: "light",
    switch: "attribute",
    swatch: { slots: ["--color-surface", "--color-primary", "--color-text"] },
  },

  assets: { strategy: "central", dir: "./assets" },

  scriptsDir: "./src/scripts",
  // globalScripts: ["<id>"],

  // packages: ["@acme/design-system"],

  shell: {
    brand: { title: "My Design System" },
  },
});
```

`defineConfig` only adds type checking; it returns the object unchanged.

## Reference

### Required

| Option | Type | Description |
|---|---|---|
| `outDir` | string | Default output folder, used by `pd build` when neither `--out` nor `build.outDir` is given |

### Source folders

All three are optional. A site whose components, skin and styles all come from [pattern packages](pattern-packages.md)
names none of them, and the folders don't have to exist. A project that is a pattern package itself (its
`package.json` has a `patternDump` field) takes every folder its config leaves out from there, and a folder named in
both must be the same ([pattern-packages.md](pattern-packages.md#making-a-package)).

| Option | Type | Default | Description |
|---|---|---|---|
| `sourceDir` | string | `./src` | The project's source folder |
| `patternsDir` | string | `<sourceDir>/patterns` | Where components live. Every `.hbs` below it is a component ([authoring.md](authoring.md#components)) |
| `styles` | object | `{ dir: "<sourceDir>/styles" }` | See [styles](#styles) |

### styles

| Option | Type | Description |
|---|---|---|
| `styles.strategy` | `"parallel"` | Optional. Styles live in a separate tree mirroring the patterns, the only layout supported so far |
| `styles.dir` | string | The SCSS tree |
| `styles.entry` | string or string[] | Compile only these files (relative to `styles.dir`). Without it, every `.scss` not starting with `_` is compiled. Name one design-system bundle here rather than several overlapping ones |
| `styles.allowProperties` | string[] | Custom properties a component may read with no declaration in any stylesheet or theme: ones a script sets, or the site that uses the design system. Names, or a prefix ending in `*` (`"--dlg-*"`). Any other, read without a fallback, is a `PROPERTY_UNDECLARED` warning on the component and in `pd audit` ([authoring.md](authoring.md#custom-properties)) |
| `styles.tokens` | string or `false` | The DTCG file that describes the design tokens, from the project's root. Default: `design.tokens.json` in `styles.dir`, when it exists. `false`: none ([authoring.md](authoring.md#design-tokens)) |

### documentBase

`string[]`, relative to `styles.dir`. Turns on the base layer, which is linked beneath the component styles.
Without it, no base layer is linked, unless a pattern package used with its styles names a `styles.documentBase` of
its own, which turns the layer on too.

- **Each source has a base layer of its own:** your project's at `/_pd/base.css`, a pattern package's at
  `/_pd/base/<package name>.css`. A site page links the base layer of the skin (the source of the site's `page`
  layout), of every source with no components, and of every source whose components the page renders (its layout and
  what that includes, the components it places, and the owners of the classes its markup uses), with the sources whose
  base declares a custom property those components read, unless the skin's base declares it too. So a design system's base reaches only a page that shows one
  of its components. The skin's comes last, the others in cascade order, packages first. A component page and their
  overview link only the sources their layout and what they place come from, so the design system's base never reaches
  them.
- **An example shows the design system alone.** Its preview links the base layer of its component's source, of the
  sources of what it includes, and of every source whose base declares a custom property its stylesheets read. It
  never links the site skin's (the source of the site's `page` layout), unless the component is the skin's own. A
  source with no components (a package of tokens and resets) is linked in every example. So a project that is skin
  and design system at once keeps its base in its examples.

- **Listed files and folders always go into the base layer**, even a file that would otherwise belong
  to a component. List `00-base` for resets and `:root` defaults, a component's file when its rules
  are needed on every page (a `body` rule in a hero, say), or `"."` to make the whole styles tree
  global, as PatternLab's single stylesheet was.
- **Rules no component owns join it too**, listed or not: shared partials whose rules no single
  component owns stay available on every preview.
- **`pd dev` checks the list at startup.** An entry that matches no file is a warning, usually a typo.
  One line reports the rules that are in the base layer without being listed, so you can see what
  is global, and `BASE-LAYER.generated.md` in Pattern Dump's scratch folder (the path is in that
  line) lists every such file with its rule count.

```ts
documentBase: ["00-base", "03-organisms/hero"],
```

### themes

| Option | Type | Description |
|---|---|---|
| `themes.dir` | string | Optional. Folder of your own `<name>.theme.scss` files. Leave it out to use only the themes your pattern packages provide |
| `themes.default` | string | The theme previews start with: one of yours or a package's. `pd dev` warns when it matches no theme |
| `themes.switch` | `"attribute"` (default) or `"stylesheet"` | How themes switch, over a pattern package's setting; see [themes.md](themes.md#switching) |
| `themes.order` | list of strings | The theme picker's order: these themes first, the rest sorted by name; see [themes.md](themes.md#order) |
| `themes.titles` | object | Each theme's name for people, by its file name, such as `{ hc: "High contrast" }`, over a pattern package's; see [themes.md](themes.md#titles) |
| `themes.swatch.slots` | string[] | Custom properties shown as colour swatches for your own themes in the theme picker (a package's themes show the default ones). Default: `["--bodyBackground", "--themePrimary", "--accent"]` |

### assets

| Option | Type | Description |
|---|---|---|
| `assets.strategy` | `"central"` | Optional. Assets live in their own folder, the only layout supported so far |
| `assets.dir` | string or string[] | Served at `/assets/`. With several folders, each is served under its folder name (`/assets/images/…`). References that start with a folder's name, relative (`../../images/x.svg`) or root-absolute (`/images/x.svg`), are rewritten to `/assets/images/x.svg` in markup and in `url()` in your compiled CSS. If two folders share a name (a project's `images` and a package's `images`), the first one listed wins and the other is not served; `pd dev` warns about it and `pd build` leaves it out. Your own folders come before packages' |
| `assets.symbols.currentColor` | string | The colour token `currentColor` becomes in a symbol image's standalone file (`/_pd/symbols/<name>.svg`), which has no text colour around it. Default `"--color-text"`. It must be declared in the document base layer |
| `assets.css` | string[] | Stylesheets linked into every preview before the component styles: a path relative to the assets folder, or a full URL such as a web-font stylesheet |

### images

How the site's images are encoded as WebP variants ([Site: Images](storefront.md#images)).

| Option | Type | Default | Description |
|---|---|---|---|
| `images.quality` | number | `75` | WebP quality, a whole number from 1 to 100 |
| `images.effort` | number | `4` | Encoding effort, a whole number from 0 (fastest) to 6 (smallest files) |

### Scripts

| Option | Type | Description |
|---|---|---|
| `scriptsDir` | string | Folder of behaviour scripts (`<id>.ts`), loaded with `requireScript` ([authoring.md](authoring.md#behaviour-scripts)) |
| `globalScripts` | list | Scripts loaded into every preview: an id from `scriptsDir`, or a full URL. They load after the markup and before a component's own scripts. `{ src: "<id or URL>", classic: true }` loads one as a classic script, see [Classic scripts](authoring.md#classic-scripts) |

### Data and helpers

| Option | Type | Description |
|---|---|---|
| `dataDir` | string | Every `*.json` in this folder is merged into one global data object, beneath each component's own data. Reloaded while `pd dev` runs |
| `helpers` | string | A Handlebars helper module or a folder of them. A module either exports a function that receives `Handlebars` and registers helpers (the PatternLab form), or exports named functions. A changed helper module reloads while `pd dev` runs; a change to a file it imports asks for a restart. A helper named like a built-in replaces it, with a warning; the built-in stays available as `pd-<name>` ([authoring.md](authoring.md#helpers)) |
| `compat` | string | Render as Pattern Lab does, for a library migrating from it: `"pattern-lab-handlebars"` or `"pattern-lab-mustache"`, by the project's `@pattern-lab/engine-*`. An include gets only its caller's data, the data's `bodyClass` goes on a preview's `<body>`, and with Mustache a name is looked up in the data around it. `pd audit` lists what relies on it; remove the setting once it lists none. A package that declares its own `compat` keeps it for its components ([authoring.md](authoring.md#pattern-labs-rules)) |

### Workbench

| Option | Type | Description |
|---|---|---|
| `overviews` | boolean | Folder gallery pages. Default `true`; a folder's `index.md` can turn off its own with `overview: false` |
| `shell.brand.title` | string | Title at the top of the Nav Rail, and the browser tab's title (with the component or folder in front on its route: "Button · My Design System", "Atoms · My Design System"), in `pd dev` and in a `pd build` snapshot. Default: "Pattern Dump" |
| `shell.brand.logo` | string or `{ light, dark }` | Image shown instead of the title; `{ light, dark }` switches with the colour scheme |
| `shell.brand.logoAlt` | string | Alternative text for the logo |
| `shell.brand.href` | string | Makes the brand a link |
| `shell.start` | string | The component the workbench opens on at its root, by id (`layouts/home`). One that doesn't exist stops `pd dev` and `pd build`. Without it, the root shows the whole style guide: the text of `src/patterns/index.md`, then each top-level folder with its `index.md` text and a link to its folder page |
| `shell.credit` | boolean | One line at the foot of the Nav Rail, under the connection status: "Pattern Dump" and its version, linking to [pattern-dump.design](https://pattern-dump.design/). Default `true`; `false` leaves it out. The site gets no credit from it |
| `generator` | `"version"`, `"name"` or `false` | How the site's pages, its feeds and the workbench name the tool that built them, in `<meta name="generator">` and the feeds' `<generator>`: "Pattern Dump 1.2.0" (`"version"`, the default), "Pattern Dump" (`"name"`) or not at all (`false`). A generator tag of the site's own wins ([storefront.md](storefront.md#search-engines-and-link-previews)) |
| `dev.clearScreen` | boolean | `pd dev` clears the terminal once when it starts. Default `true`; `false` keeps what it showed. `--no-clear-screen` and `--clear-screen` override it ([cli.md](cli.md#pd-dev)) |

### Pattern packages

| Option | Type | Description |
|---|---|---|
| `packages` | array | Pattern packages from `node_modules` used next to your own patterns: a package name, or `{ name, exclude, styles }`: `exclude` hides some of its templates (globs relative to its patterns folder), `styles: false` leaves out its stylesheets. See [pattern-packages.md](pattern-packages.md) |
| `exclude` | string[] | Globs, relative to `patternsDir`, of your own templates to leave out |

### build

Defaults for `pd build`; the command line overrides each, except `build.workbench`, `build.index` and `build.patternLabAddresses`, which have no flag. See
[static-build.md](static-build.md).

| Option | Type | Default | Description |
|---|---|---|---|
| `build.outDir` | string | `outDir`, then `dist` | Output folder, relative to the root. Replaced as a whole once a build has passed every check; a build that stops leaves it as it was |
| `build.basePath` | string | `/` | Where the site will be hosted, such as `/docs/` |
| `build.audit` | boolean | `true` | Include the corpus audit and the Audit tab |
| `build.workbench` | boolean | `true` | `false` writes the site only: for a site whose components come from a style guide package that publishes its own workbench, at `site.workbenchUrl`. `outDir` and the base path are then not used, and there must be a site |
| `build.patternLabAddresses` | boolean | `true` with `compat`, else `false` | Forwards Pattern Lab's addresses of the project's patterns (`?p=<name>`, `patterns/<id>/<id>.rendered.html`, a folder's `patterns/<id>/index.html`) to the workbench, so links to a style guide migrated from Pattern Lab keep working ([static-build.md](static-build.md#keeping-pattern-labs-addresses)) |
| `build.index` | boolean | `true` | `false` keeps the workbench out of search engines: every HTML file `pd build` writes for it gets `noindex` (its pages, previews and source views), and its `robots.txt` disallows everything under the base path. A site with `index: false` keeps its workbench out too ([static-build.md](static-build.md#keeping-it-out-of-search-engines)) |

### site

A website of real HTML pages, written from markdown, beside the workbench. Before 0.8.0 this object was called
`storefront`, and `site.globals` was `storefront.site`. Since 1.0 a config with the old names fails, naming the new
one for each key ([Upgrading to 1.0](upgrade.md#to-10)). `pd dev` serves it on its own
host and the workbench on `pd.localhost`, both from `/`; `pd build` writes it to its own folder. A page
renders with the layout `layouts/<name>` from your patterns (`layout:` in its frontmatter, `page` when
it has none). `site.pagesDir`, `patternsDir` and `site.outDir` must be three separate folders:
none of them is another, and none is inside another. Pages, frontmatter, skins and building are described
in [Site](storefront.md).

| Option | Type | Default | Description |
|---|---|---|---|
| `site.pagesDir` | string | required | Folder of the pages, relative to the root. `index.md` is `/`, `guides/setup.md` is `/guides/setup/` |
| `site.outDir` | string | required | Where `pd build` writes the site, relative to the root. Its own folder, apart from the workbench snapshot |
| `site.host` | string | `live.localhost` | The host name `pd dev` serves the site on. A bare name, with no scheme, port or path |
| `site.workbenchUrl` | string | (none; `pd build` needs it when it builds the workbench) | Where the built workbench will be hosted: an absolute http(s) URL with no query or fragment, such as `https://workbench.example.com/`, or a path such as `/workbench/` for a workbench on the site's own host (see [Site](storefront.md#building)). A trailing slash is added if it has none. Links from site pages to the workbench start with it. With `build.workbench: false` it can be left out: the pages then link to no workbench, and a `pattern:` link stops the build. Used by `pd build` only: in `pd dev` they always go to `http://pd.localhost:<port>` |
| `site.head` | string | (none) | A Handlebars file of the site's, such as `./head.hbs`, rendered with `site` into every page's head after the skin's `partials/head` ([Site](storefront.md#skins)) |
| `site.url` | string | (none) | The site's address, such as `https://example.com/`: an absolute http(s) URL with no query or fragment (loaded with one trailing slash). It may have a path, such as `https://example.github.io/project/`: the site is then published under it, in `pd dev` too ([Site](storefront.md#publishing-under-a-path)). With it, pages get canonical URLs, Open Graph and JSON-LD, and `pd build` writes `sitemap.xml`; without it, those are left out ([Site](storefront.md#search-engines-and-link-previews)) |
| `site.lang` | string | `en` | The language of every page, for `<html lang>`: a language tag such as `de-AT`. It also decides how dates are written for readers: `en` writes "November 1, 2026", `en-GB` "1 November 2026" ([Site](storefront.md#dates-as-text)) |
| `site.dates` | object | `{ dateStyle: "long" }` | How dates are written for readers, in the style of `site.lang`: options of `Intl.DateTimeFormat` for a day (`dateStyle`, `weekday`, `era`, `year`, `month`, `day`, `calendar`, `numberingSystem`), such as `{ day: "numeric", month: "short", year: "numeric" }`. A time or a time zone is a config problem ([Site](storefront.md#dates-as-text)) |
| `site.index` | boolean | `true` | `false` keeps the whole site out of search engines, for a staging site: every HTML file `pd build` writes `noindex` (a workbench built with it too), `robots.txt` disallows everything, no sitemap |
| `site.requireDescription` | boolean | `false` | `true` stops `pd build` on a page search engines see whose meta description is the site's, because it has no description and no paragraph of prose, and on a component page whose meta description Pattern Dump made up from a template; `false` warns. See [Titles and descriptions for search engines](storefront.md#titles-and-descriptions-for-search-engines) |
| `site.titleTemplate` | string | none | Every page's `<title>`, such as `"{title} \| {site}"`: `{title}` (required) is the page's `seo.title` or `title`, `{site}` the site's title. A page whose title is the site's gets it once; `seo.titleTemplate: false` keeps a page out. Only the `<title>` changes. See [Titles and descriptions for search engines](storefront.md#titles-and-descriptions-for-search-engines) |
| `site.xray` | boolean | `false` | X-ray: `data-pd-xray="<component id>"` on the root element of each part of a site page, in `pd dev` and `pd build`, and a switch that frames and names each part. It publishes the component names in the pages' markup. See [X-ray markers](storefront.md#x-ray-markers) and [the X-ray switch](storefront.md#the-x-ray-switch) |
| `site.image` | string | (none) | The link-preview image of every page that names none: a PNG, JPEG, GIF or WebP file in the assets, such as `/assets/images/share.png` |
| `site.socialImages` | object | (none) | `{ component: "components/social-image" }`: each page without an `image` of its own gets a link-preview image rendered from that component, at 1200 x 630 with the page's title. Off when absent ([Site](storefront.md#social-images)) |
| `site.images` | object | (none) | The site's own `quality` and `effort` for its images, over `images` (above) |
| `site.categories` | object | (none) | The categories a page's `categories:` may name, by key (lowercase letters, digits and hyphens): `{ guides: { label: "Guides", description: "…", aliases: ["how-to"] } }`. `label` is required; `aliases` are old keys kept after a rename. Independent of the folders, so a page changes category without changing its URL ([Site](storefront.md#categories)) |
| `site.organization` | object | (none) | The organisation behind the site, for search engines: `{ name, url?, logo?, profiles? }`. `name` is required; `url` defaults to `site.url`; `logo` is a raster image in the assets; `profiles` are absolute http(s) URLs. A JSON-LD `Organization` on the home page, every article's `publisher`. Needs `site.url` ([Site](storefront.md#authors-and-the-organisation)) |
| `site.authors` | object | (none) | The people a page's `author:` may name, by key (lowercase letters, digits and hyphens): `{ julie: { name: "Julie Turner", url: "https://julieturner.net/" } }`. `name` is required. An article's JSON-LD `author`, and `page.author` for its layout ([Site](storefront.md#authors-and-the-organisation)) |
| `site.tags` | object | (none) | The tags a page's `tags:` may name, declared as categories are: `{ css: { label: "CSS", aliases: ["styles"] } }`. Without it any tag works, labelled with its key ([Site](storefront.md#tags)) |
| `site.tagPages` | boolean or object | on when the skin has `layouts/tag` | A page per tag at `/tags/<key>/` and an index at `/tags/`. `false`: off; `true` or `{ path, title, perPage }`: on, and a missing layout is a problem; `perPage` splits each tag page's listing into pages ([Site](storefront.md#tag-and-category-pages)) |
| `site.categoryPages` | boolean or object | on when the skin has `layouts/category` | The same for categories, at `/categories/` |
| `site.search` | boolean | on when the project has Pagefind | Search: `pd build` indexes every page's own content with Pagefind into `_pd/search/`. `true`: a build without Pagefind stops; `false`: off ([Site](storefront.md#search)) |
| `site.feeds` | boolean or object | off | Feeds: each folder whose `index.md` has `sort: date` gets one, and the site one across them, at `feed.xml`. Needs `site.url`. `true` or `{ format, limit, collections, site, path, author }`; an Atom feed (the default format) needs `author.name` ([Site](storefront.md#feeds)) |
| `site.mounts` | list of `{ from, to, sitemap }` | (none) | Folders of another tool's finished files, each published at a route, byte for byte: `from` is a folder relative to the root, `to` a route that starts and ends with `/`, `sitemap: true` puts the folder's `.html` files in the sitemap, but for one whose robots meta tag says `noindex` or `none`. A mounted file in the place of the site's own, or of another mount's, a missing folder and a link out of the folder each stop `pd build`. Two mounts at one route, and a mount at the path of a workbench on the site's own host, are config problems ([Site](storefront.md#mounts)) |
| `site.pages` | list of `{ from, route, title, layout, headingOffset }` | (none) | Markdown files outside `site.pagesDir`, such as a package's changelog, each a page at `route`. `from` is the file, relative to the root; `title` and `layout` are its front matter, and the file has none; `headingOffset` (1 to 5) moves its headings down. The page counts as the file its route names in `site.pagesDir`. Two entries at one route are a config problem ([Site](storefront.md#pages-from-files-outside-the-pages-folder)) |
| `site.kiosk` | `{ path, sections?, components?, slugs?, product?, descriptionSuffix? }` | (none) | Component pages: `pd build` writes a documentation page for every curated component, and an overview, at `path`. `sections` (`{ title, folders?, components? }`) group them by purpose; without them, one "Components" list, A to Z. `product` (default `site.globals.title`) and `descriptionSuffix` word the meta descriptions Pattern Dump writes for them ([Site](storefront.md#component-pages)) |
| `site.llms` | boolean | `true` (`false` with `index: false`) | `pd build` writes `llms.txt` at the site's root: the site's title and description and each page's title, link and teaser, by collection ([Site](storefront.md#search-engines-and-link-previews)). `false`: none |
| `site.checks.classes` | `"warning"`, `"error"` or `"off"` | `"warning"` | The class check: a class on a page that no component or style of the style guide defines is listed in the report, stops the build, or isn't checked ([Site](storefront.md#the-class-check)) |
| `site.checks.allowClasses` | list of strings | `[]` | Classes a page may carry anyway: names, or a prefix ending in `*` (`"chart-*"`) |
| `site.checks.allowProperties` | list of strings | `[]` | Custom properties JavaScript sets, which the skin's `var()` may read with no definition in CSS: names, or a prefix ending in `*` (`"--chart-*"`). Any other `var()` without a fallback and without a definition stops the build ([Site](storefront.md#custom-properties-nothing-defines)) |
| `site.globals` | object | (none) | Values every page shares, such as the site's title or footer line. Every layout gets them as `site`, and a page cannot set them. Their keys and types are what the `site` property of `partials/document`'s schema declares, and they are checked against it. One key is Pattern Dump's: `navigations`, named lists of links ([Site](storefront.md#declared-navigations)) |

## When changes take effect

`pd dev` picks up edits to components, docs, styles, themes, scripts, global data, assets and helper modules
while it runs, in the project and in linked pattern packages. Restart it after changing
`pattern-dump.config.ts`, a file a helper module imports, or an installed pattern package. When a data or
helper file fails to load, the last good version stays in use, and the problem is shown in the terminal and
on the open pages until the file is fixed. The full list is in
[pattern-packages.md](pattern-packages.md#what-reloads-and-what-needs-a-restart).
