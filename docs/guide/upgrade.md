# Upgrading

## To 1.2

Every 1.x release keeps a 1.0 project working as it is. 1.2 adds pagination (see
[Pagination](storefront.md#pagination)); a project uses it by changing its own layouts.

### Paging tag and category pages

A tag or category page now gets its own listing: `page.children`, and `page.listing` through a view. `perPage` in
`site.tagPages` or `site.categoryPages` splits that listing into pages. A layout that lists the pages through a query
(`page.pages` with `tags: same`, as the 1.0 and 1.1 starter's do) keeps working unchanged, but a query is never
paged: with `perPage` set, that layout is a problem.

To page a starter project's tag pages, change `layouts/tag` (and `layouts/category` the same way):

1. In `tag.schema.json`, replace the `pages` query under `page` with the listing and its pages' links:

   ```json
   "listing": { "description": "Every published page with the tag, newest first", "x-pd-view": "list" },
   "pagination": { "description": "This page's number and the links to the others" }
   ```

2. In `tag.hbs`, show the listing and the links:

   ```hbs
   {{> partials-term-listing content=page.listing pagination=page.pagination }}
   ```

3. In `tag.json`, the sample, rename `page.pages.listing` to `page.listing` and drop `page.pages.entries`.
4. Copy `partials/pagination` (its `.hbs`, `.json` and `.md`) and `styles/partials/pagination.scss` from a new starter
   (`pd init --with-site`), and add `{{#if pagination}}{{#with pagination}}{{> partials-pagination }}{{/with}}{{/if}}`
   to `partials/term-listing` after the pages.
5. Set `perPage` in the config: `site: { tagPages: { perPage: 20 } }`.

A folder's listing is paged with `perPage: 20` on its `index.md`. For the starter's `layouts/listing`, declare
`"pagination": {}` under `page` in its schema and pass `pagination=page.pagination` to `partials/term-listing`.

### Lists with `compat: "pattern-lab-mustache"`

With `compat: "pattern-lab-mustache"`, a list in a component's or variant's data is now merged item by item over
the same list in the data beneath it, as Pattern Lab merges data. Before 1.2 it replaced that list. A component
whose list copied the global list's items to change one value now gives the same output and can drop the copied
values. A component whose shorter list was meant to show fewer items now also shows the global list's further
items: to keep the shorter list, give it a name the global data doesn't use. `pd audit` lists each place that relies
on the merge under "list merge". Projects without `compat`, and with `"pattern-lab-handlebars"`, are unchanged.

## To 1.0

1.0 removes the names that changed before it. Each old name below stops working in 1.0. An old config key, `pd init`
flag or `partials/base` file fails with a message naming the new one. The old type names are gone, so TypeScript
reports them as missing. Rename them, and the project runs as before.

### Every rename

| Where | Old name | New name |
|---|---|---|
| Config | `storefront` | `site` |
| Config | `storefront.site` | `site.globals` |
| Config types | `StorefrontConfig` | `SiteConfig` |
| Config types | `StorefrontChecks`, `StorefrontTermPages`, `StorefrontTag`, `StorefrontCategory`, `StorefrontNavEntry` | `SiteChecks`, `SiteTermPages`, `SiteTag`, `SiteCategory`, `SiteNavEntry` |
| Config types | `PatternDumpConfig["storefront"]` | `PatternDumpConfig["site"]`, with its globals as `site.globals` |
| Config | `site.feeds.author.uri` | `site.feeds.author.url` |
| `pd init` | `--storefront` | `--with-site` |
| `pd init` | `--no-storefront` | `--without-site` |
| `pd init` | `--site <package>` | `--styleguide <package>` |
| Skin | `partials/base` | `partials/document` |

#### The config

A config with `storefront` fails to load. The message names the key and each key under it by its new name:

```text
pattern-dump.config.ts: invalid config
  - storefront is now site: rename the key
  - storefront.pagesDir is now site.pagesDir
  - storefront.site is now site.globals
```

Rename `storefront` to `site`, and the `site` inside it to `globals`. Everything else under it keeps its name.

#### `pd init`

`--storefront` and `--no-storefront` fail, naming `--with-site` and `--without-site`. `--site`, with a value or
without, fails naming `--styleguide <package>`, which makes a website on an existing style guide, and `--with-site`,
which writes a website beside a new design system.

#### The page frame

The frame every layout fills is `partials/document`. A project that has `partials/base` and no `partials/document`
fails every site page with `partials/base is now partials/document: rename the file`. Rename the component's files and
its stylesheet, and the include in every layout:

| Before | After |
|---|---|
| `src/patterns/partials/base/base.hbs` (and `.json`, `.md`, `.schema.json`) | `src/patterns/partials/document/document.hbs` (and the others) |
| `src/styles/partials/base.scss` | `src/styles/partials/document.scss` |
| `{{#> partials-base }} … {{/partials-base}}` | `{{#> partials-document }} … {{/partials-document}}` |

The base layer, `documentBase`, `src/styles/base/` and the base path keep their names: they are not the frame.

A skin that comes from a pattern package is renamed in that package; a site on it upgrades both together.
