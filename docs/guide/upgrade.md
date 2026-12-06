# Upgrading to 1.0

1.0 removes the names that changed before it. Each old name below stops working in 1.0. An old config key, `pd init`
flag or `partials/base` file fails with a message naming the new one. The old type names are gone, so TypeScript
reports them as missing. Rename them, and the project runs as before.

## Every rename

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

### The config

A config with `storefront` fails to load. The message names the key and each key under it by its new name:

```text
pattern-dump.config.ts: invalid config
  - storefront is now site: rename the key
  - storefront.pagesDir is now site.pagesDir
  - storefront.site is now site.globals
```

Rename `storefront` to `site`, and the `site` inside it to `globals`. Everything else under it keeps its name.

### `pd init`

`--storefront` and `--no-storefront` fail, naming `--with-site` and `--without-site`. `--site`, with a value or
without, fails naming `--styleguide <package>`, which makes a website on an existing style guide, and `--with-site`,
which writes a website beside a new design system.

### The page frame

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
