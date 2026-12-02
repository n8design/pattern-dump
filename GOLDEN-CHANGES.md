# Golden changes

The golden is test-bench's workbench, built by `pd build` with a fixed clock and the base path `/pd/`
(`scripts/golden/build.mjs`). Every pull request builds it twice in CI: at its base and at its head. When the two
differ, the check passes only if what the pull request adds to this file names every file that changed. Each entry
says what changed in the output and why, so a change nobody meant can't merge unnoticed.

## Writing an entry

Add a section for the pull request, newest first, and name each changed file by its path in the build, in
backticks. Files that change for one reason can share a line:

```md
## 2026-12-01: The Console's warning level

- `_pd/main.js`, `_pd/main.css`: the Console shows warnings apart from errors.
```

`api/version.json` is compared without `serverBundleMtime`, which changes with every build. An entry already on
the base doesn't count for a later pull request: each change is recorded by the pull request that makes it.

## 2026-12-02: The selected mark is the edge only

- `_pd/main.js`, `_pd/main.css`: the selected mark no longer sets the label's weight; `selected-label-reserve`,
  `--pd-font-weight-medium` and the type buttons' `data-label` go with it.

## 2026-12-02: One selected mark for choices

- `_pd/main.js`, `_pd/main.css`: the colour-vision types lose their opacity; the chosen type and the chosen theme
  chip carry one selected mark (an edge in the current colour, a medium-weight label). The type buttons carry
  `data-label`, which holds their width.

## 2026-12-02: The colour-vision simulation in every preview

- `_pd/main.js`, `_pd/main.css`: the simulation is set on the root (`data-cvd`), and one rule filters the single
  preview, every gallery tile and the full-page frame. Only the single preview was filtered.

## 2026-12-01: The workbench frame in dark

- `_pd/main.css`: the frame follows the system's light or dark setting (every colour token is `light-dark()`, the
  root is `color-scheme: light dark`); the previews keep `--pd-preview-scheme`. The new `--pd-border-control`
  (control edges) and `--pd-link-hover` tokens, the light `--pd-border-active` raised to 3:1, the run button
  restyled like the copy button, the dock facets muted by colour instead of opacity, `--pd-border-hover` removed.

## 2026-12-01: The style guide at the workbench root

- `api/overview/index.json`: new. test-bench sets no `shell.start`, so the root shows the style guide's overview:
  the text of `src/patterns/index.md` (new in test-bench, an introduction only) and the top folders in tree order,
  each with its `index.md` text and whether it has a folder page.
- `_pd/main.js`: the root renders that overview; a route loaded with a trailing slash (`/atoms/`) is the route
  without it; the crossfade writes at once in a hidden tab and catches an aborted View Transition. The tree is
  unchanged: the new `index.md` has no `order:`.

## 2026-11-30: The newest preview stays in the frame

- `_pd/main.js`: every write to the preview frame goes through one function, and a View Transition's write of an
  older document, run late, is dropped. The default preview fetched again after a change is not shown once a
  variant is picked. The documents the build writes are the same; only the shell's code changed (#171).

## 2026-11-30: A base layer for each source

- `_pd/main.js`: the route table the workbench bundles from contracts has the new prefix of a pattern package's base
  layer (`/_pd/base/`) and a reworded comment. test-bench's pattern package has no base layer of its own, so every
  preview still links `/_pd/base.css` alone, and no other file changed. Component pages are site output, which the
  golden doesn't build.

## 2026-11-29: Component pages, and the Nav Rail's status filters

- `_pd/main.js`: the Nav Rail has "Show deprecated" (on) and "Show removed" (off) beside "Show private", stored with
  the other filters; a deprecated or removed entry carries `data-status` and its status in words. test-bench has no
  such component, so no entry changes.
- `_pd/main.css`: the rules that hide a deprecated or removed entry while its filter is off, and the status's text
  styled as the "private" badge. Component pages are site output (`site.kiosk`), which the golden doesn't build:
  nothing else in the build changed.

## 2026-11-29: One private rule

- `_pd/main.js`: the workbench asks the private rule in contracts (`isPrivateNode`, `privateComponentIds`) instead of
  its own copy. The Nav Rail marks the same nodes as before; the component list behind navigation and Relationships
  now counts a component inside a private folder, or beneath a private component, as private. test-bench has
  neither, so nothing else in the build changed.

## 2026-11-28: The Audit tab refreshes after a stylesheet save

- `_pd/main.js`: an open Audit tab fetches the audit again on `css-link-swap`, so its style couplings follow a
  stylesheet save. It fetches once per change (by the messages' generation), the newest answer wins, and a
  refresh keeps the rollup on screen until the new one arrives. Nothing else in the build changed.

## 2026-11-28: Custom property findings in the audit, and inline styles as API only

- `api/graph.json`: the two `uses-property` edges from `class:df-button--primary` carry their fallbacks as written,
  `"fallback": "#2563eb"` (`--buttonPrimaryBackground`) and `"fallback": "#fff"` (`--buttonPrimaryText`). The edge
  to `--tb-accent` has none: `.tb-themed` reads it without one. No node or edge is added or removed.
- `api/component/atoms/theme-demo/index.json`: the `PROPERTY_UNDECLARED` message is the new one. It names the rule
  that reads `--tb-accent` without a fallback (`.tb-themed`) and suggests a fallback first. Nothing else changed.
- `api/component/atoms/contrast-fail/index.json`, `api/component/atoms/cvd-reference/index.json`,
  `api/component/atoms/font-demo/index.json`, `api/component/atoms/linker/index.json`,
  `api/component/atoms/white-noise/index.json`, `api/component/organisms/card/index.json`: each gains one
  `INLINE_STYLE` warning. Their templates have a `style` attribute that sets more than custom properties
  (`padding: 8px` on the card, `height: 60rem` on the linker, colours and fonts on the others). test-bench wrote
  them to test other things; they stay as they are.
- `api/audit.json`: the six `INLINE_STYLE` findings above (14 occurrences become 20) and their rule
  `render:INLINE_STYLE`. `style` gains `undeclared`, with one entry: `atoms/theme-demo` reads `--tb-accent` in
  `.tb-themed`. The other findings and style couplings are unchanged.
- `_pd/main.js`, `_pd/main.css`: the Audit tab lists the custom properties declared nowhere after the style
  couplings, with their total in muted text.

## 2026-11-28: Custom properties in the graph

- `api/graph.json`: the graph gains 6 `property` nodes, the 5 themes as stylesheet nodes with the source `theme`, 3
  `uses-property` edges (from `class:df-button--primary` to two button properties, and from `class:tb-themed` to
  `--tb-accent`) and 19 `declares` edges from the themes. No node or edge is removed or changed.
- `api/component/atoms/theme-demo/index.json`: a new `PROPERTY_UNDECLARED` warning. `.tb-themed` reads
  `--tb-accent`, which only `themes-bare/` declares, and test-bench's config reads `themes/`. Nothing else in the file
  changed.

## 2026-11-28: The workbench's query conditions in `em`

- `_pd/main.css`: the narrow layout's media query is (max-width: 56.25em) instead of 900px, and the Nav Rail's
  accessibility label switches at 9.375em and 5em instead of 150px and 80px. At the default 16 px text each
  is the same width as before; with a larger text size the breakpoints move with it.
- `_pd/main.js`: the workbench opens the Inspector on first load unless `matchMedia("(max-width: 56.25em)")` matches,
  the CSS's own query, instead of when `innerWidth` is over 900. The bundle gains `NARROW_QUERY` and `isNarrow`.

## 2026-11-28: Redirects from old `.html` files

- `_pd/main.js`: the workbench bundles `staticPathFor`, which gains one line: a path ending in `.html` is a file of
  that name (an old route such as `/how-to/old.html`). The workbench asks for no such path, so it behaves as before.

## 2026-11-28: ESLint 10

- `_pd/main.js`: three variables in the workbench bundle lose an initial value that no path read (`next` in the
  radio group keys, `ground` in the Stage frame's background, `address` in the frame links). Each is assigned on
  every path before it is read, so the workbench behaves as before.

## 2026-11-27: axe-core 4.14.1

- `_pd/axe-core.js`: the bundled axe-core is 4.14.1.
- `_pd/rule-tiers.json`: the component rule tiers name axe-core 4.14.1 and a new date; the rule lists are unchanged.
- `api/component/atoms/a11y-invalid/index.json`, `api/component/atoms/tbflat/tbflat-a/index.json`,
  `api/component/atoms/tbflat/tbflat-b/index.json`, `api/component/atoms/tbflat/tbflat-c/index.json`,
  `api/component/atoms/tbflat/tbflat-drift/index.json`, `api/component/atoms/tbflat/tbflat-sibling/index.json`: each
  accessibility finding's `helpUrl` points at the axe 4.14 rule pages instead of 4.11. Nothing else in them changed.

## 2026-11-25: Theme switching without a reload or a flicker

- `_pd/main.js`: a stylesheet theme switch keeps the current sheet until the new one has loaded, `data-theme` names
  the theme in effect in both modes, and the Stage fetches a preview with a picked theme baked in.

## Before the check

The golden was compared by hand until 2026-11-25. Five pull requests since 0.7.0 changed its output, each as
intended:

- #97 (0.8.0): code colours as named classes (`--pd-code-<kind>`, in `_pd/code.css`, linked by every page), the
  Console's warning level, and every variant as an audit entry of its own.
- #103 (0.9.0): the Relationships panel's style fields, four new test-bench fixtures, the project graph
  (`api/graph.json`), and the workbench's 0.9.0 interface.
- #106, #115, #117: the bundled routes of images beside a site's pages, social images and feeds.
