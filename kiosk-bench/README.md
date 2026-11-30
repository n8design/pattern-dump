# kiosk-bench

The fixture for component pages (`site.kiosk`), in htwoo.io's shape: the design system and the site's skin are
different roots, so what one's base layer or themes reach is tested from both sides.

- `site/` is the design system and the site: the config, two pages, and five components. `atoms/swatch` is documented,
  with a schema and a variant of its own; `atoms/old-swatch` is deprecated, and its lead starts with a heading;
  `atoms/gone` is removed; `atoms/sheet` is a closed dialog; `templates/frame` is a full-width template, curated
  through `site.kiosk.components`. Its two themes are bare `:root` sets switched by stylesheet, as hTWOo's are, and
  paint the ground under every example; its base layer (`src/styles/base`) has no ground and a bare, sized `p`. A
  regular page links it only when it renders one of its components (`pages/swatches.md` does, `pages/index.md` doesn't),
  and links the skin's last. Its tokens are `--ds-*`, apart from the skin's.
- `skin/` is the site's skin as a pattern package (`pd-kiosk-skin`, a `file:` dependency): the starter's layouts,
  partials, styles and navigation script, which `prepare.ts` copies from `packages/cli/templates` before every run
  (never committed, so they never drift), and a base layer and theme of its own (`src/styles/document`, `themes`). Its
  colours are the system theme's (`colors.scss`, copied too), so its pages follow the viewer's light or dark.
- `npm run e2e:kiosk` builds the site and tests the pages in Chromium: the examples' theme control and its themes, which
  base layer reaches an example and which the page, the navigation's fold and filters, a full-width example scaled to
  its column, and the data table's stacked form.

Component pages exist only in `pd build`, so the suite tests the built site only.
