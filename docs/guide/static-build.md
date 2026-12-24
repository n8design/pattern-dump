# Static build: `pd build`

`pd build` writes the Pattern Dump workbench as **plain files** that any static host can serve: GitHub
Pages, Netlify, a CDN, nginx, an internal file share behind a web server. Node is needed only to build;
nothing runs on the server afterwards.

Use it to publish a design system for people who should browse it without installing anything.

---

## Quick start

```bash
npx pd build                      # writes ./dist, to be served at a domain root
cd dist && python3 -m http.server 8080
# open http://localhost:8080/
```

Serve the folder over HTTP. Opening `index.html` from disk (`file://`) does not work: the pages load
their data with `fetch`, which browsers block for local files.

---

## What you get

Everything the live workbench (`pd dev`) shows, frozen at build time:

| Area | In the static build |
|---|---|
| Nav Rail | Full tree, search, the filters (**Show private**, **Show packages**), theme and accessibility pickers |
| Stage | Every component and every variant, viewport sizes, the variants gallery, folder galleries |
| Themes | Previews are built with the **default theme**; every other theme still switches in the browser. The full-page preview's **Open in a new tab** opens the preview in the default theme |
| Inspector | Docs, Relationships, **Audit** (labelled "Snapshot from …"; can be [left out](#leaving-the-audit-out)) |
| Console | Source (Handlebars, data, schema), rendered HTML, Diagnostics (including the rendered a11y check, which runs in the browser) |
| Links | Deep links and page reloads work on every host: each route has its own `index.html` |

What is **not** there, because there is no server:

- **Live reload.** The status bar at the bottom of the Nav Rail reads *Static build · \<date\>* instead of
  *Connected*. Rebuild to update.
- **Live audit.** The Audit tab shows the result from build time, not the current state.

---

## Options

Every option can be given on the command line or as a project default in `pattern-dump.config.ts`.
The command line wins.

| Command line | Config | Default | What it does |
|---|---|---|---|
| `--out <dir>` | `build.outDir` | `outDir`, then `dist` | Output folder: `--out` relative to the current folder, the config's keys to the project root. **Replaced as a whole once the build has passed every check**; a build that stops leaves it as it was. |
| `--base <path>` | `build.basePath` | `/` | Where the site will be hosted: `/` at a domain root, or a subpath such as `/docs/htwoo/` |
| `--no-audit` / `--audit` | `build.audit` | `true` | Include the corpus audit |
| `--check-workers <n>` | (none) | cores less one, at most 8 | Threads that check the site's pages for accessibility |
| `--skip-checks=a11y,html` | `build.skipChecks` | none | [Leave a check out](#leaving-a-check-out) |
| `--root <path>` | (none) | current folder | Build another project |
| `--config <path>` | (none) | `pattern-dump.config.ts` in the root | Use a config file outside the root |

```ts
// pattern-dump.config.ts
export default defineConfig({
  // …
  build: { outDir: "site", basePath: "/docs/htwoo/", audit: false },
});
```

### Hosting under a subpath

Build with the same subpath the site will be served under, including the surrounding slashes:

```bash
npx pd build --base /docs/htwoo/
```

Every link, stylesheet, script and data file inside the build then points under `/docs/htwoo/`. A
build made for one base path does not work under another. Rebuild when the address changes.

A project with a site whose workbench is on the site's own host (`site.workbenchUrl` a
path such as `/workbench/`, [Site](storefront.md#building)) must build the workbench for that
path; another base path is an error. When the site itself is at its host's root, the build's note about
copying the workbench's `robots.txt` rule then doesn't appear: the site's own `robots.txt` carries it. With
the site under a path, the note still appears, since that `robots.txt` isn't at the host's root.

### Keeping it out of search engines

By default search engines may index the workbench's pages, not its previews: `robots.txt` disallows
`<base path>preview/`, and each preview carries a robots `noindex` tag. The source views (the rendered markup and the
data the workbench's HTML and Data views show, under `<base path>source/`) have no `<head>`, so their first line is
that tag; `robots.txt` leaves them open, since a crawler that may not fetch a page never reads its `noindex`. The
workbench leaves the tag out when it shows a view, so its own pages stay indexable. `build.index: false` keeps the
whole workbench out, for a style guide that shouldn't show up in search results:

```ts
build: { index: false },
```

Every HTML file the build writes for the workbench then says `<meta name="robots" content="noindex">`: its pages, its
previews and its source views.
`robots.txt` disallows everything under the base path. Under a subpath, crawlers read `robots.txt` only at the host's
root, so the build's note names the rule to add there.

### Keeping Pattern Lab's addresses

A style guide migrated from Pattern Lab has links to its old addresses: `?p=atoms-button` on the start page,
`patterns/<id>/<id>.rendered.html`, a folder's `patterns/<id>/index.html`. With `compat` in the config, `pd build`
forwards each of them to the workbench's page for the same pattern, so those links keep working
([Pattern Lab's rules](authoring.md#pattern-labs-rules)). Set `build.patternLabAddresses: true` to keep them once
`compat` is gone, or `false` to leave them out.

| Pattern Lab's address | Goes to |
|---|---|
| `?p=<full id>`, `?p=<short name>` (`atoms-buttons-button`, `atoms-button`) | The component's page |
| `?p=<full id>-<variant>`, `?p=<short name>-<variant>` | The component's page, at the variant |
| `?p=viewall-<folder>`, `?p=<folder>` (`viewall-atoms-buttons`) | The folder's page |
| `?p=all` | The start page |
| `patterns/<full id>/<full id>.rendered.html`, `.markup-only.html` | The preview |
| `patterns/<folder>/index.html` | The folder's page |

A full id is the template's top folder, the folder under it and its name, joined by `-`; deeper folders are left
out, as in Pattern Lab. Names with order prefixes (`00-atoms-01-buttons-00-button`) answer with and without them.
Only the project's own patterns get addresses, since a package's old links are its own style guide's. When two
templates share a full id (`button-wide.hbs` beside `button~wide.json`), that id is left out, and the build says so.
`?p=` is read by the workbench itself; the other addresses are pages that forward, which any static host serves.

### Leaving the audit out

```bash
npx pd build --no-audit
```

The corpus audit is then **not run at all**, no audit file is written, and the
site has **no Audit tab**. Visitors who last had the Audit tab open land on Docs. Per-component
diagnostics in the Console are unaffected.

With `build: { audit: false }` as the project default, `npx pd build --audit` includes it for a single
build.

### Leaving a check out

`pd build` checks everything by default: it is the build CI runs and a site is published from, so nothing goes out
unchecked because a flag was forgotten. For a quick local build, a check can be left out by name:

```bash
npx pd build --skip-checks=a11y,html
```

| Name | The check |
|---|---|
| `a11y` | The accessibility of the site's pages: axe's rules that jsdom decides, and one main landmark and one `<h1>` per page |
| `html` | Each component's markup against HTML's content model (html-validate). Skipped, the workbench's Diagnostics tab and the Audit tab show no HTML findings |

The build's last line names what it did not check:

```
[pd build] NOT CHECKED: the accessibility of the site's pages (a11y), the components' markup against HTML's content model (html), as asked (--skip-checks or build.skipChecks)
```

`build: { skipChecks: ["a11y"] }` sets it for the project; `--skip-checks=` (empty) runs every check for one build.
`--browser` checks accessibility in Chromium, so it can't be combined with skipping it.

The accessibility check spreads the pages over worker threads (`--check-workers <n>`; by default the cores less one,
at most 8, within a quarter of the memory). The findings, and their order in the report, are the same with any number.

---

## Hosting

The output is ordinary static files. Two things matter on every host:

1. **Serve the folder at the base path you built for.**
2. **Serve `index.html` for a folder request** (`/docs/htwoo/atoms/button/` → `…/atoms/button/index.html`).
   Every static host does this by default.

No rewrite rules are needed, and none should send unknown paths to the shell.

### GitHub Pages

Publish the build folder (for example with a GitHub Action that runs `npx pd build` and uploads the
folder). A repository site lives under `/<repository>/`, so build with that base:

```bash
npx pd build --base /my-design-system/
```

The build includes an empty `.nojekyll` file. Keep it: without it GitHub Pages runs Jekyll, which drops
every folder starting with `_`, including `_pd/`, where the workbench itself lives.

### Netlify, Vercel, Cloudflare Pages

Set the build command to `npx pd build` and the publish directory to `dist` (or your `--out`). Sites
on their own domain use the default base `/`.

### nginx

```nginx
location /docs/htwoo/ {
    alias /var/www/htwoo-site/;
    try_files $uri $uri/ =404;
}
```

Build with `--base /docs/htwoo/`.

### A quick local server

```bash
cd dist && python3 -m http.server 8080          # built for /
```

For a subpath build, serve the folder under that subpath. The Pattern Dump repository has a tiny file
server for exactly this:

```bash
node apps/dev-ui/e2e/static-server.mjs --dir dist --base /docs/htwoo/ --port 8080
# open http://localhost:8080/docs/htwoo/
```

---

## Build output

```
dist/
  index.html                          shell pages, one per route
  atoms/index.html                    a folder gallery
  atoms/button/index.html             a component
  atoms/button/variants/index.html    the variants gallery
  api/graph.json                      the project graph, as `pd graph --json` gives it
  api/tree.json  themes.json  config.json  version.json  audit.json
  api/component/<id>/index.json       component details (default variant)
  api/component/<id>/~<variant>.json  … per variant
  api/overview/<folder>/index.json    folder galleries
  preview/<id>/index.html             preview documents (default theme baked in)
  preview/<id>~<variant>/index.html   … per variant, at the address pd dev serves it
  source/<id>/rendered.html           highlighted rendered HTML (and data.html, per variant)
  _pd/                                the workbench (main.js, main.css), component and theme CSS, scripts
  _pd/symbols/<name>.svg              each symbol image as a file of its own (also in the site's output)
  assets/                             the project's asset folders, as served by pd dev
  .nojekyll
```

`api/graph.json` is the one file in `api/` that a script can rely on, path included: versioned (`version: 1`), its
fields only added to within 1.x, and a removal or rename raises the version. The other `api/` files feed the
workbench, and their shapes may change.

When the build finishes it prints a summary:

```
[pd build] 259 components → 1668 files, 19.7 MB in 55080 ms
[pd build] /path/to/dist  (served from /docs/htwoo/)
[pd build]   not built: 500 /source/atoms/loading/shimmer-theming-support/rendered: Render error: …
```

**"not built"** lines list what the build could not write as it is: mostly components that fail to render, and
also any other address that didn't answer, an asset folder hidden by another of the same name, and a workbench
route it left out. They are findings about the design system, not build errors. The build still succeeds, and the static site shows those components the
same way `pd dev` does. Fix the template and rebuild.

---

## Using pattern packages

A project that uses [pattern packages](pattern-packages.md) (for example hTWOo
next to your own patterns) builds exactly the same way. The packages' components, styles, themes and
assets are all included, and **Show packages** works in the static site.

---

## With a site

A project with a [site](storefront.md) gets a second folder from the same build,
`site.outDir`, with one page per markdown file and its own copy of everything those pages use. The
workbench snapshot is written exactly as it would be without one. Deploy each folder to its own host:

```
[pd build] 8 components → 69 files, 1.0 MB in 983 ms
[pd build] /path/to/dist  (served from /)
[pd build] site: 4 pages → 14 files in /path/to/site  (served from /)
[pd build]   note: guides/setup.md: heading "Main" is #main-1, because the layout uses id="main"
```

The site is served at `site.url`: the root of its host, or a path under it, which the second line
names ([Site](storefront.md#publishing-under-a-path)). Unlike a component that fails to render in the
workbench, a problem on a site page fails the build, and then neither folder is written: each is replaced
only once every check has passed, so a build that stops leaves both as they were.

**"note"** lines are about pages that were built as they are: nothing is left out for them. A heading's
anchor that the layout already uses as an id (`## Main` against `<main id="main">`) gets the next free
suffix, `main-1`, and the note says so; `pd dev` prints the same line.

---

## How it works

`pd build` starts the dev server internally (without live reload or a file watcher), requests every
route the workbench uses, and saves each response as a file. Two adjustments are made, and only these:

- **Base path.** Root-relative Pattern Dump URLs inside HTML, CSS and JSON gain the base path.
- **Shell pages.** Each route gets a copy of the workbench page that says it is running from a static
  build (`window.__pd`), so it reads the saved files instead of the server's routes.

Because every file comes from the same code `pd dev` serves, the static site cannot show anything
different from the live workbench at the time of the build.

How a live URL maps to a file (for example `/api/component/atoms/button?variant=ghost` →
`api/component/atoms/button/~ghost.json`) is defined once, as `staticPathFor` in
`@pattern-dump/contracts`, and used by both the build and the workbench. A preview's address is the same in `pd dev`
and the build (`/preview/atoms/button~ghost/` → `preview/atoms/button~ghost/index.html`); see
[Preview addresses](authoring.md#preview-addresses).

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Blank page, errors about `fetch` or CORS | The build was opened from disk. Serve the folder over HTTP. |
| Page loads without styling; `_pd/…` returns 404 | Built for a different base path than it is served from: rebuild with `--base` matching the address. On GitHub Pages, check that `.nojekyll` was published. |
| A preview shows a second workbench inside it | The host rewrites missing files to `index.html` (a "single-page app" setting), so a component that failed to render gets the workbench page as its preview. Turn the rewrite off; every route already has its own page. |
| The site shows old content | Rebuild. The site is a snapshot; nothing updates on its own. |
| `pd build: --out … overlaps …` | The output folder would overwrite files Pattern Dump reads: its folders, or the config file, which `--config` can put outside the root. Choose a separate folder such as `dist`. The same holds for `site.outDir`. |
| `pd build: --out … is in a node_modules folder` | Emptying the output folder would remove installed packages. Choose a folder outside every `node_modules`, such as `dist`. The same holds for `site.outDir`. |
| `pd build: site.workbenchUrl is /workbench/, so the workbench must be built for /workbench/` | The workbench is linked at that path on the site's host. Set `build.basePath` (or `--base`) to the same path. |
| `[pd] Error: unknown command "build"` | The installed Pattern Dump predates `pd build`: update the `pattern-dump` dependency. |
| Build is slow on a large design system | Most time goes into per-component checks. `--no-audit` skips the corpus audit; the rest scales with the number of components and variants (about 20 s for hTWOo's 261 components). |
