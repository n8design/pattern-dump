# kiosk-bench

The fixture for component pages (`site.kiosk`): a few components, built by `pd build` with the starter's skin.

- `site/` holds the bench's own files: the config, one page, and four components. `atoms/swatch` is documented, with a
  schema and a variant of its own; `atoms/old-swatch` is deprecated; `atoms/gone` is removed; `templates/frame` is a
  full-width template, curated through `site.kiosk.components`.
- The skin is the starter's. `prepare.ts` copies it from `packages/cli/templates` before every run (the layouts,
  partials, styles, themes, the icon and the navigation script), so it is never committed and never drifts.
- `npm run e2e:kiosk` builds the site and tests the pages in Chromium: the examples' theme control, the navigation's
  fold and filters, a full-width example scaled to its column, and the data table's stacked form.

Component pages exist only in `pd build`, so the suite tests the built site only.
