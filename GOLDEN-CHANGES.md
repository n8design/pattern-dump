# Golden changes

The golden is test-bench's workbench, built by `pd build` with a fixed clock and the base path `/pd/`
(`scripts/golden/build.mjs`). Every pull request builds it twice in CI: at its base and at its head. When the two
differ, the check passes only if what the pull request adds to this file names every file that changed. Each entry
says what changed in the output and why, so a change nobody meant can't merge unnoticed.

## Writing an entry

Add a section for the pull request, newest first, and name each changed file by its path in the build, in
backticks. Files that change for one reason can share a line:

```md
## 2026-12-20: Pattern Lab's addresses

- `_pd/main.js`: the workbench reads Pattern Lab's `?p=<name>` on its start page and goes to the route it names
  (#457). test-bench sets no `compat`, so it writes no Pattern Lab addresses, and `api/pattern-lab.json` isn't built.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: each shell page's `?v=` stamp of `_pd/main.js`, which changes with it.

## 2026-12-01: The Console's warning level

- `_pd/main.js`, `_pd/main.css`: the Console shows warnings apart from errors.
```

`api/version.json` is compared without `serverBundleMtime`, which changes with every build. An entry already on
the base doesn't count for a later pull request: each change is recorded by the pull request that makes it.

## 2026-12-25: X-ray markers

- `_pd/main.js`: the audit summary the workbench builds (buildAuditRollup, shared with pd audit) passes on the
  components X-ray can't mark (#509); the workbench shows nothing new.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: each
  workbench page links `_pd/main.js` by its new hash; nothing else changes.

## 2026-12-24: whether a component sets a status

- `api/overview/atoms/baseless-2/index.json`, `api/overview/atoms/index.json`,
  `api/overview/atoms/tbflat/index.json`, `api/overview/atoms/widgets/index.json`, `api/overview/kit/index.json`,
  `api/overview/layouts/index.json`, `api/overview/molecules/index.json`, `api/overview/organisms/index.json`,
  `api/overview/pages/index.json`, `api/tree.json`: each component in the tree and in a folder's overview gains
  statusSet beside its status (#360); its status is unchanged.
- `api/component/atoms/a11y-invalid/index.json`, `api/component/atoms/anotherentry/index.json`,
  `api/component/atoms/asset-demo/index.json`, `api/component/atoms/audit-clean/index.json`,
  `api/component/atoms/badge/~info.json`, `api/component/atoms/badge/~warning.json`,
  `api/component/atoms/badge/index.json`, `api/component/atoms/baseless-2/baseless-3/index.json`,
  `api/component/atoms/baseless-2/index.json`, `api/component/atoms/baseless/index.json`,
  `api/component/atoms/broken-template/index.json`, `api/component/atoms/button/~disabled.json`,
  `api/component/atoms/button/~secondary.json`, `api/component/atoms/button/index.json`,
  `api/component/atoms/chip/~danger.json`, `api/component/atoms/chip/~save.json`,
  `api/component/atoms/chip/index.json`, `api/component/atoms/contrast-fail/index.json`,
  `api/component/atoms/cvd-reference/index.json`, `api/component/atoms/data-global/index.json`,
  `api/component/atoms/data-invalid/index.json`, `api/component/atoms/data-override/index.json`,
  `api/component/atoms/dual/index.json`, `api/component/atoms/dynpartial-demo/index.json`,
  `api/component/atoms/fixture-chip/index.json`, `api/component/atoms/font-demo/index.json`,
  `api/component/atoms/global-script-demo/index.json`, `api/component/atoms/grounded/index.json`,
  `api/component/atoms/helper-demo/index.json`, `api/component/atoms/html-invalid/index.json`,
  `api/component/atoms/icon/index.json`, `api/component/atoms/input/~email.json`,
  `api/component/atoms/input/~text.json`, `api/component/atoms/input/index.json`,
  `api/component/atoms/linker/index.json`, `api/component/atoms/md-specimen/index.json`,
  `api/component/atoms/pkg-class-use/index.json`, `api/component/atoms/plain-css/index.json`,
  `api/component/atoms/preview-full/index.json`, `api/component/atoms/ql-nested/index.json`,
  `api/component/atoms/responsive-demo/index.json`, `api/component/atoms/schema-guard/index.json`,
  `api/component/atoms/style-mix/index.json`, `api/component/atoms/summary-invalid/index.json`,
  `api/component/atoms/symbol-demo/index.json`, `api/component/atoms/tb-block-caller/index.json`,
  `api/component/atoms/tb-block/index.json`, `api/component/atoms/tb-guarded-block/index.json`,
  `api/component/atoms/tb-guarded-caller/index.json`, `api/component/atoms/tb-root-list/index.json`,
  `api/component/atoms/tb-root-reader/index.json`, `api/component/atoms/tb-tag-block/index.json`,
  `api/component/atoms/tbflat/tbflat-a/index.json`, `api/component/atoms/tbflat/tbflat-b/index.json`,
  `api/component/atoms/tbflat/tbflat-base/index.json`, `api/component/atoms/tbflat/tbflat-c/index.json`,
  `api/component/atoms/tbflat/tbflat-drift/index.json`, `api/component/atoms/tbflat/tbflat-sibling/index.json`,
  `api/component/atoms/tbflat/tbflat-wrap/index.json`, `api/component/atoms/theme-demo/index.json`,
  `api/component/atoms/toggle-demo/~alt.json`, `api/component/atoms/toggle-demo/index.json`,
  `api/component/atoms/white-noise/index.json`, `api/component/atoms/widgets/spinner/index.json`,
  `api/component/kit/fixture-card/index.json`, `api/component/layouts/article-shell/index.json`,
  `api/component/molecules/coupled/index.json`, `api/component/molecules/field/index.json`,
  `api/component/molecules/media/index.json`, `api/component/organisms/buttonbar/index.json`,
  `api/component/organisms/card/index.json`, `api/component/organisms/toolbar/index.json`,
  `api/component/pages/homepage/index.json`, `api/component/pages/vh-fill/index.json`: each component's and variant's
  detail gains statusSet beside its status (#360); nothing else changes.

## 2026-12-24: theme titles

- `_pd/main.js`: the theme picker and the Tokens view name a theme by its title when `/api/themes` carries one
  (#493). test-bench sets no `themes.titles`, so `api/themes.json` and the tokens answer don't change.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: every
  workbench page links `_pd/main.js` by its content hash.

## 2026-12-24: a folder's overview names its index.md problems

- `_pd/main.js`, `_pd/main.css`: the workbench shows a folder index.md's problems above the folder's text when pd
  dev's overview answer carries them (#487). A static build stops on such problems, so its overview answers carry
  none, and no answer of the build changes.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: every
  workbench page links `_pd/main.js` and `_pd/main.css` by their content hash.

## 2026-12-24: the full-page preview's own address

- `_pd/main.js`, `_pd/main.css`: the full-page dialog sets the link to the preview it shows, and styles it with the
  close button (#485).
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: every
  workbench page carries the shell, whose full-page dialog now has the link beside its close button, and links
  `_pd/main.js` and `_pd/main.css` by their content hash.

## 2026-12-24: source views say noindex

- `source/atoms/a11y-invalid/rendered.html`, `source/atoms/anotherentry/rendered.html`,
  `source/atoms/asset-demo/rendered.html`, `source/atoms/audit-clean/rendered.html`,
  `source/atoms/badge/data~info.html`, `source/atoms/badge/data~warning.html`, `source/atoms/badge/rendered.html`,
  `source/atoms/badge/rendered~info.html`, `source/atoms/badge/rendered~warning.html`,
  `source/atoms/baseless-2/baseless-3/rendered.html`, `source/atoms/baseless-2/rendered.html`,
  `source/atoms/baseless/rendered.html`, `source/atoms/button/data.html`, `source/atoms/button/data~disabled.html`,
  `source/atoms/button/data~secondary.html`, `source/atoms/button/rendered.html`,
  `source/atoms/button/rendered~disabled.html`, `source/atoms/button/rendered~secondary.html`,
  `source/atoms/chip/data.html`, `source/atoms/chip/data~danger.html`, `source/atoms/chip/rendered.html`,
  `source/atoms/chip/rendered~danger.html`, `source/atoms/chip/rendered~save.html`,
  `source/atoms/contrast-fail/rendered.html`, `source/atoms/cvd-reference/data.html`,
  `source/atoms/cvd-reference/rendered.html`, `source/atoms/data-global/rendered.html`,
  `source/atoms/data-invalid/data.html`, `source/atoms/data-invalid/rendered.html`,
  `source/atoms/data-override/data.html`, `source/atoms/data-override/rendered.html`,
  `source/atoms/dual/rendered.html`, `source/atoms/dynpartial-demo/rendered.html`,
  `source/atoms/fixture-chip/data.html`, `source/atoms/fixture-chip/rendered.html`,
  `source/atoms/font-demo/rendered.html`, `source/atoms/global-script-demo/rendered.html`,
  `source/atoms/grounded/rendered.html`, `source/atoms/helper-demo/rendered.html`,
  `source/atoms/html-invalid/rendered.html`, `source/atoms/icon/rendered.html`, `source/atoms/input/data.html`,
  `source/atoms/input/data~email.html`, `source/atoms/input/data~text.html`, `source/atoms/input/rendered.html`,
  `source/atoms/input/rendered~email.html`, `source/atoms/input/rendered~text.html`,
  `source/atoms/linker/rendered.html`, `source/atoms/md-specimen/rendered.html`,
  `source/atoms/pkg-class-use/rendered.html`, `source/atoms/plain-css/rendered.html`,
  `source/atoms/preview-full/rendered.html`, `source/atoms/ql-nested/rendered.html`,
  `source/atoms/responsive-demo/data.html`, `source/atoms/responsive-demo/rendered.html`,
  `source/atoms/schema-guard/data.html`, `source/atoms/schema-guard/rendered.html`,
  `source/atoms/style-mix/rendered.html`, `source/atoms/summary-invalid/rendered.html`,
  `source/atoms/symbol-demo/rendered.html`, `source/atoms/tb-block-caller/rendered.html`,
  `source/atoms/tb-block/rendered.html`, `source/atoms/tb-guarded-block/rendered.html`,
  `source/atoms/tb-guarded-caller/rendered.html`, `source/atoms/tb-root-list/data.html`,
  `source/atoms/tb-root-list/rendered.html`, `source/atoms/tb-root-reader/rendered.html`,
  `source/atoms/tb-tag-block/data.html`, `source/atoms/tb-tag-block/rendered.html`,
  `source/atoms/tbflat/tbflat-a/rendered.html`, `source/atoms/tbflat/tbflat-b/rendered.html`,
  `source/atoms/tbflat/tbflat-base/rendered.html`, `source/atoms/tbflat/tbflat-c/rendered.html`,
  `source/atoms/tbflat/tbflat-drift/rendered.html`, `source/atoms/tbflat/tbflat-sibling/rendered.html`,
  `source/atoms/tbflat/tbflat-wrap/rendered.html`, `source/atoms/theme-demo/rendered.html`,
  `source/atoms/toggle-demo/data~alt.html`, `source/atoms/toggle-demo/rendered.html`,
  `source/atoms/toggle-demo/rendered~alt.html`, `source/atoms/white-noise/rendered.html`,
  `source/atoms/widgets/spinner/rendered.html`, `source/kit/fixture-card/rendered.html`,
  `source/layouts/article-shell/rendered.html`, `source/molecules/coupled/rendered.html`,
  `source/molecules/field/data.html`, `source/molecules/field/rendered.html`, `source/molecules/media/data.html`,
  `source/molecules/media/rendered.html`, `source/organisms/buttonbar/data.html`,
  `source/organisms/buttonbar/rendered.html`, `source/organisms/card/data.html`,
  `source/organisms/card/rendered.html`, `source/organisms/toolbar/data.html`,
  `source/organisms/toolbar/rendered.html`, `source/pages/homepage/data.html`, `source/pages/homepage/rendered.html`,
  `source/pages/vh-fill/rendered.html`:
  each source view gains one first line, `<meta name="robots" content="noindex">` (#489); nothing else in
  it changes.
- `_pd/main.js`: the workbench leaves a source view's robots tag out when it shows the view (#489).
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`:
  every workbench page links `_pd/main.js` by its content hash.

## 2026-12-24: front-matter keys Pattern Dump doesn't read

- `_pd/main.js`: the contracts it bundles know the new diagnostic kind (`FRONTMATTER_UNREAD`, #359). test-bench's
  .md files use no key Pattern Dump doesn't read, so no component's answer changes.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: every workbench
  page links `_pd/main.js` by its content hash.

## 2026-12-22: The generator tag and the workbench credit

The workbench names Pattern Dump as its generator, and its Nav Rail credits it (#472). test-bench sets neither
`generator` nor `shell.credit`, so both are on, with the golden build's version.
- `_pd/main.js`, `_pd/main.css`: the credit line at the foot of the Nav Rail.
- `api/config.json`: the credit's text and link.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tb-tag-block/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: each
  shell page's `<meta name="generator">`, and its `?v=` stamps of `_pd/main.js` and `_pd/main.css`, which change with
  them.

## 2026-12-20: A class after a Handlebars block in a tag

test-bench has a new fixture, `atoms/tb-tag-block`. Its button writes `df-button`, a class of `atoms/button`, right
after an `{{#if}}` in the tag (#451).
- `atoms/tb-tag-block/index.html`, `preview/atoms/tb-tag-block/index.html`,
  `api/component/atoms/tb-tag-block/index.json`, `source/atoms/tb-tag-block/rendered.html`,
  `source/atoms/tb-tag-block/data.html`: the new component's page, preview, data and source views.
- `api/graph.json`: its node, and its `borrows` edge to `class:df-button`. The edge is what this fixture guards.
- `api/tree.json`, `api/overview/atoms/index.json`, `api/audit.json`: the new component in the tree, the atoms
  overview and the audit.

## 2026-12-16: Pattern Lab compatibility

- `_pd/main.js`: the audit's rollup, which the workbench's Audit view builds too, passes on what relies on Pattern
  Lab compatibility. test-bench doesn't set `compat`, so its Audit view is unchanged.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`, `organisms/buttonbar/index.html`,
  `organisms/card/index.html`, `organisms/index.html`, `organisms/toolbar/index.html`, `pages/homepage/index.html`,
  `pages/index.html`, `pages/vh-fill/index.html`: the workbench pages load `_pd/main.js` by its content hash, which
  changed.

## 2026-12-15: No theme row without themes

- `_pd/main.js`, `_pd/main.css`: the Nav Rail hides the theme row when the project has no themes. test-bench has
  themes, so its row is unchanged.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`, `atoms/asset-demo/index.html`,
  `atoms/audit-clean/index.html`, `atoms/badge/index.html`, `atoms/badge/variants/index.html`,
  `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`, `atoms/baseless/index.html`,
  `atoms/broken-template/index.html`, `atoms/button/index.html`, `atoms/button/variants/index.html`,
  `atoms/chip/index.html`, `atoms/chip/variants/index.html`, `atoms/contrast-fail/index.html`,
  `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`, `atoms/data-invalid/index.html`,
  `atoms/data-override/index.html`, `atoms/dual/index.html`, `atoms/dynpartial-demo/index.html`,
  `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`, `atoms/global-script-demo/index.html`,
  `atoms/grounded/index.html`, `atoms/helper-demo/index.html`, `atoms/html-invalid/index.html`, `atoms/icon/index.html`,
  `atoms/index.html`, `atoms/input/index.html`, `atoms/input/variants/index.html`, `atoms/linker/index.html`,
  `atoms/md-specimen/index.html`, `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`,
  `atoms/preview-full/index.html`, `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`,
  `atoms/schema-guard/index.html`, `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`,
  `atoms/symbol-demo/index.html`, `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`,
  `atoms/tb-guarded-block/index.html`, `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`,
  `atoms/tb-root-reader/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`, `organisms/buttonbar/index.html`,
  `organisms/card/index.html`, `organisms/index.html`, `organisms/toolbar/index.html`, `pages/homepage/index.html`,
  `pages/index.html`, `pages/vh-fill/index.html`: the stamps on `_pd/main.js` and `_pd/main.css` change with them.

## 2026-12-12: Variants counted apart in the audit

- `_pd/main.js`: the Audit tab shows variants apart from components, "Components" and "Variants".
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`, `atoms/asset-demo/index.html`,
  `atoms/audit-clean/index.html`, `atoms/badge/index.html`, `atoms/badge/variants/index.html`,
  `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`, `atoms/baseless/index.html`,
  `atoms/broken-template/index.html`, `atoms/button/index.html`, `atoms/button/variants/index.html`,
  `atoms/chip/index.html`, `atoms/chip/variants/index.html`, `atoms/contrast-fail/index.html`,
  `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`, `atoms/data-invalid/index.html`,
  `atoms/data-override/index.html`, `atoms/dual/index.html`, `atoms/dynpartial-demo/index.html`,
  `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`, `atoms/global-script-demo/index.html`,
  `atoms/grounded/index.html`, `atoms/helper-demo/index.html`, `atoms/html-invalid/index.html`, `atoms/icon/index.html`,
  `atoms/index.html`, `atoms/input/index.html`, `atoms/input/variants/index.html`, `atoms/linker/index.html`,
  `atoms/md-specimen/index.html`, `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`,
  `atoms/preview-full/index.html`, `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`,
  `atoms/schema-guard/index.html`, `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`,
  `atoms/symbol-demo/index.html`, `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`,
  `atoms/tb-guarded-block/index.html`, `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`,
  `atoms/tb-root-reader/index.html`, `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`,
  `atoms/tbflat/tbflat-b/index.html`, `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`,
  `atoms/tbflat/tbflat-drift/index.html`, `atoms/tbflat/tbflat-sibling/index.html`,
  `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`, `atoms/toggle-demo/index.html`,
  `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`, `atoms/widgets/index.html`,
  `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`, `kit/index.html`,
  `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`, `organisms/buttonbar/index.html`,
  `organisms/card/index.html`, `organisms/index.html`, `organisms/toolbar/index.html`, `pages/homepage/index.html`,
  `pages/index.html`, `pages/vh-fill/index.html`: the stamp on `_pd/main.js` changes with it.

## 2026-12-11: One value column without a dark scheme

- `_pd/main.js`: the token view labels the one value column of a project without themes "Value". test-bench has
  themes, so its view is unchanged.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  stamp on `_pd/main.js` changes with it.

## 2026-12-11: Used by ids break after a slash

- `_pd/main.js`, `_pd/main.css`: the token view sets a Used by id in whole segments, with a break point after each
  slash.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  stamps on `_pd/main.js` and `_pd/main.css` change with them.

## 2026-12-11: Base styles under a token's Used by

- `api/tokens.json`: every token has `usedByBase`, the base styles that read it in a rule of no class (none in
  test-bench, so each is empty).
- `_pd/main.js`: the token view lists them under Used by.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  stamp on `_pd/main.js` changes with it.

## 2026-12-11: The Site folder in every project

- `_pd/main.js`: the Nav Rail groups `layouts/`, `partials/` and `views/` under Site whether or not the project has a
  `site` block (test-bench has no `site` block and a `layouts/` folder).
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `changed _tokens/index.html`, `changed
  atoms/a11y-invalid/index.html`, `changed atoms/anotherentry/index.html`, `changed atoms/asset-demo/index.html`,
  `changed atoms/audit-clean/index.html`, `changed atoms/badge/index.html`, `changed atoms/badge/variants/index.html`,
  `changed atoms/baseless-2/baseless-3/index.html`, `changed atoms/baseless-2/index.html`, `changed
  atoms/baseless/index.html`, `changed atoms/broken-template/index.html`, `changed atoms/button/index.html`, `changed
  atoms/button/variants/index.html`, `changed atoms/chip/index.html`, `changed atoms/chip/variants/index.html`,
  `changed atoms/contrast-fail/index.html`, `changed atoms/cvd-reference/index.html`, `changed
  atoms/data-global/index.html`, `changed atoms/data-invalid/index.html`, `changed atoms/data-override/index.html`,
  `changed atoms/dual/index.html`, `changed atoms/dynpartial-demo/index.html`, `changed
  atoms/fixture-chip/index.html`, `changed atoms/font-demo/index.html`, `changed atoms/global-script-demo/index.html`,
  `changed atoms/grounded/index.html`, `changed atoms/helper-demo/index.html`, `changed
  atoms/html-invalid/index.html`, `changed atoms/icon/index.html`, `changed atoms/index.html`, `changed
  atoms/input/index.html`, `changed atoms/input/variants/index.html`, `changed atoms/linker/index.html`, `changed
  atoms/md-specimen/index.html`, `changed atoms/pkg-class-use/index.html`, `changed atoms/plain-css/index.html`,
  `changed atoms/preview-full/index.html`, `changed atoms/ql-nested/index.html`, `changed
  atoms/responsive-demo/index.html`, `changed atoms/schema-guard/index.html`, `changed atoms/style-mix/index.html`,
  `changed atoms/summary-invalid/index.html`, `changed atoms/symbol-demo/index.html`, `changed
  atoms/tb-block-caller/index.html`, `changed atoms/tb-block/index.html`, `changed atoms/tb-guarded-block/index.html`,
  `changed atoms/tb-guarded-caller/index.html`, `changed atoms/tb-root-list/index.html`, `changed
  atoms/tb-root-reader/index.html`, `changed atoms/tbflat/index.html`, `changed atoms/tbflat/tbflat-a/index.html`,
  `changed atoms/tbflat/tbflat-b/index.html`, `changed atoms/tbflat/tbflat-base/index.html`, `changed
  atoms/tbflat/tbflat-c/index.html`, `changed atoms/tbflat/tbflat-drift/index.html`, `changed
  atoms/tbflat/tbflat-sibling/index.html`, `changed atoms/tbflat/tbflat-wrap/index.html`, `changed
  atoms/theme-demo/index.html`, `changed atoms/toggle-demo/index.html`, `changed
  atoms/toggle-demo/variants/index.html`, `changed atoms/white-noise/index.html`, `changed atoms/widgets/index.html`,
  `changed atoms/widgets/spinner/index.html`, `changed index.html`, `changed kit/fixture-card/index.html`, `changed
  kit/index.html`, `changed layouts/article-shell/index.html`, `changed layouts/index.html`, `changed
  molecules/coupled/index.html`, `changed molecules/field/index.html`, `changed molecules/index.html`, `changed
  molecules/media/index.html`, `changed organisms/buttonbar/index.html`, `changed organisms/card/index.html`, `changed
  organisms/index.html`, `changed organisms/toolbar/index.html`, `changed pages/homepage/index.html`, `changed
  pages/index.html`, `changed pages/vh-fill/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  stamp on `_pd/main.js` changes with it.

## 2026-12-11: A preview's height rounded up

- `_pd/main.js`: the galleries size a tile by the preview's height rounded up (`previewHeight`).
- `preview/atoms/a11y-invalid/index.html`, `preview/atoms/anotherentry/index.html`,
  `preview/atoms/asset-demo/index.html`, `preview/atoms/audit-clean/index.html`, `preview/atoms/badge/index.html`,
  `preview/atoms/badge~info/index.html`, `preview/atoms/badge~warning/index.html`,
  `preview/atoms/baseless-2/baseless-3/index.html`, `preview/atoms/baseless-2/index.html`,
  `preview/atoms/baseless/index.html`, `preview/atoms/broken-template/index.html`, `preview/atoms/button/index.html`,
  `preview/atoms/button~disabled/index.html`, `preview/atoms/button~secondary/index.html`,
  `preview/atoms/chip/index.html`, `preview/atoms/chip~danger/index.html`, `preview/atoms/chip~save/index.html`,
  `preview/atoms/contrast-fail/index.html`, `preview/atoms/cvd-reference/index.html`,
  `preview/atoms/data-global/index.html`, `preview/atoms/data-invalid/index.html`,
  `preview/atoms/data-override/index.html`, `preview/atoms/dual/index.html`,
  `preview/atoms/dynpartial-demo/index.html`, `preview/atoms/fixture-chip/index.html`,
  `preview/atoms/font-demo/index.html`, `preview/atoms/global-script-demo/index.html`,
  `preview/atoms/grounded/index.html`, `preview/atoms/helper-demo/index.html`,
  `preview/atoms/html-invalid/index.html`, `preview/atoms/icon/index.html`, `preview/atoms/input/index.html`,
  `preview/atoms/input~email/index.html`, `preview/atoms/input~text/index.html`, `preview/atoms/linker/index.html`,
  `preview/atoms/md-specimen/index.html`, `preview/atoms/pkg-class-use/index.html`,
  `preview/atoms/plain-css/index.html`, `preview/atoms/preview-full/index.html`, `preview/atoms/ql-nested/index.html`,
  `preview/atoms/responsive-demo/index.html`, `preview/atoms/schema-guard/index.html`,
  `preview/atoms/style-mix/index.html`, `preview/atoms/summary-invalid/index.html`,
  `preview/atoms/symbol-demo/index.html`, `preview/atoms/tb-block-caller/index.html`,
  `preview/atoms/tb-block/index.html`, `preview/atoms/tb-guarded-block/index.html`,
  `preview/atoms/tb-guarded-caller/index.html`, `preview/atoms/tb-root-list/index.html`,
  `preview/atoms/tb-root-reader/index.html`, `preview/atoms/tbflat/tbflat-a/index.html`,
  `preview/atoms/tbflat/tbflat-b/index.html`, `preview/atoms/tbflat/tbflat-base/index.html`,
  `preview/atoms/tbflat/tbflat-c/index.html`, `preview/atoms/tbflat/tbflat-drift/index.html`,
  `preview/atoms/tbflat/tbflat-sibling/index.html`, `preview/atoms/tbflat/tbflat-wrap/index.html`,
  `preview/atoms/theme-demo/index.html`, `preview/atoms/toggle-demo/index.html`,
  `preview/atoms/toggle-demo~alt/index.html`, `preview/atoms/white-noise/index.html`,
  `preview/atoms/widgets/spinner/index.html`, `preview/kit/fixture-card/index.html`,
  `preview/layouts/article-shell/index.html`, `preview/molecules/coupled/index.html`,
  `preview/molecules/field/index.html`, `preview/molecules/media/index.html`,
  `preview/organisms/buttonbar/index.html`, `preview/organisms/card/index.html`,
  `preview/organisms/toolbar/index.html`, `preview/pages/homepage/index.html`, `preview/pages/vh-fill/index.html`,
  `api/component/atoms/a11y-invalid/index.json`, `api/component/atoms/anotherentry/index.json`,
  `api/component/atoms/asset-demo/index.json`, `api/component/atoms/audit-clean/index.json`,
  `api/component/atoms/badge/~info.json`, `api/component/atoms/badge/~warning.json`,
  `api/component/atoms/badge/index.json`, `api/component/atoms/baseless-2/baseless-3/index.json`,
  `api/component/atoms/baseless-2/index.json`, `api/component/atoms/baseless/index.json`,
  `api/component/atoms/broken-template/index.json`, `api/component/atoms/button/~disabled.json`,
  `api/component/atoms/button/~secondary.json`, `api/component/atoms/button/index.json`,
  `api/component/atoms/chip/~danger.json`, `api/component/atoms/chip/~save.json`,
  `api/component/atoms/chip/index.json`, `api/component/atoms/contrast-fail/index.json`,
  `api/component/atoms/cvd-reference/index.json`, `api/component/atoms/data-global/index.json`,
  `api/component/atoms/data-invalid/index.json`, `api/component/atoms/data-override/index.json`,
  `api/component/atoms/dual/index.json`, `api/component/atoms/dynpartial-demo/index.json`,
  `api/component/atoms/fixture-chip/index.json`, `api/component/atoms/font-demo/index.json`,
  `api/component/atoms/global-script-demo/index.json`, `api/component/atoms/grounded/index.json`,
  `api/component/atoms/helper-demo/index.json`, `api/component/atoms/html-invalid/index.json`,
  `api/component/atoms/icon/index.json`, `api/component/atoms/input/~email.json`,
  `api/component/atoms/input/~text.json`, `api/component/atoms/input/index.json`,
  `api/component/atoms/linker/index.json`, `api/component/atoms/md-specimen/index.json`,
  `api/component/atoms/pkg-class-use/index.json`, `api/component/atoms/plain-css/index.json`,
  `api/component/atoms/preview-full/index.json`, `api/component/atoms/ql-nested/index.json`,
  `api/component/atoms/responsive-demo/index.json`, `api/component/atoms/schema-guard/index.json`,
  `api/component/atoms/style-mix/index.json`, `api/component/atoms/summary-invalid/index.json`,
  `api/component/atoms/symbol-demo/index.json`, `api/component/atoms/tb-block-caller/index.json`,
  `api/component/atoms/tb-block/index.json`, `api/component/atoms/tb-guarded-block/index.json`,
  `api/component/atoms/tb-guarded-caller/index.json`, `api/component/atoms/tb-root-list/index.json`,
  `api/component/atoms/tb-root-reader/index.json`, `api/component/atoms/tbflat/tbflat-a/index.json`,
  `api/component/atoms/tbflat/tbflat-b/index.json`, `api/component/atoms/tbflat/tbflat-base/index.json`,
  `api/component/atoms/tbflat/tbflat-c/index.json`, `api/component/atoms/tbflat/tbflat-drift/index.json`,
  `api/component/atoms/tbflat/tbflat-sibling/index.json`, `api/component/atoms/tbflat/tbflat-wrap/index.json`,
  `api/component/atoms/theme-demo/index.json`, `api/component/atoms/toggle-demo/~alt.json`,
  `api/component/atoms/toggle-demo/index.json`, `api/component/atoms/white-noise/index.json`,
  `api/component/atoms/widgets/spinner/index.json`, `api/component/kit/fixture-card/index.json`,
  `api/component/layouts/article-shell/index.json`, `api/component/molecules/coupled/index.json`,
  `api/component/molecules/field/index.json`, `api/component/molecules/media/index.json`,
  `api/component/organisms/buttonbar/index.json`, `api/component/organisms/card/index.json`,
  `api/component/organisms/toolbar/index.json`, `api/component/pages/homepage/index.json`,
  `api/component/pages/vh-fill/index.json`: the preview's height script posts `previewHeight(document)`, the root's
  box rounded up when it is taller than `scrollHeight`, so a frame never ends a fraction of a pixel short of its
  content. The component answers carry the same preview document.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  stamp (`?v=`) of `_pd/main.js`.

## 2026-12-11: Colour-vision simulation in Safari

- `_pd/main.js`, `_pd/main.css`: in Safari, Achromatopsia uses `grayscale()`, and the colour-vision panel says which
  types leave a preview that scrolls, or has fixed or animated parts, in its own colours.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  stamps (`?v=`) of `_pd/main.js` and `_pd/main.css`.

## 2026-12-10: Settings in the browser are per project

- `_pd/main.js`: the workbench keeps its settings under a key per project, moves the old key's settings once, and
  doesn't apply a stored theme the project doesn't have.
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  shell's `window.__pd` names the project (`"project":"test-bench"`), the key the workbench keeps its settings under.

## 2026-12-10: The workbench's files are never kept by a browser

- `_pd/main.js`: the Auto colour label's markup reads "Auto"; the script adds "(dark)" or "(light)".
- `_tokens/index.html`, `atoms/a11y-invalid/index.html`, `atoms/anotherentry/index.html`,
  `atoms/asset-demo/index.html`, `atoms/audit-clean/index.html`, `atoms/badge/index.html`,
  `atoms/badge/variants/index.html`, `atoms/baseless-2/baseless-3/index.html`, `atoms/baseless-2/index.html`,
  `atoms/baseless/index.html`, `atoms/broken-template/index.html`, `atoms/button/index.html`,
  `atoms/button/variants/index.html`, `atoms/chip/index.html`, `atoms/chip/variants/index.html`,
  `atoms/contrast-fail/index.html`, `atoms/cvd-reference/index.html`, `atoms/data-global/index.html`,
  `atoms/data-invalid/index.html`, `atoms/data-override/index.html`, `atoms/dual/index.html`,
  `atoms/dynpartial-demo/index.html`, `atoms/fixture-chip/index.html`, `atoms/font-demo/index.html`,
  `atoms/global-script-demo/index.html`, `atoms/grounded/index.html`, `atoms/helper-demo/index.html`,
  `atoms/html-invalid/index.html`, `atoms/icon/index.html`, `atoms/index.html`, `atoms/input/index.html`,
  `atoms/input/variants/index.html`, `atoms/linker/index.html`, `atoms/md-specimen/index.html`,
  `atoms/pkg-class-use/index.html`, `atoms/plain-css/index.html`, `atoms/preview-full/index.html`,
  `atoms/ql-nested/index.html`, `atoms/responsive-demo/index.html`, `atoms/schema-guard/index.html`,
  `atoms/style-mix/index.html`, `atoms/summary-invalid/index.html`, `atoms/symbol-demo/index.html`,
  `atoms/tb-block-caller/index.html`, `atoms/tb-block/index.html`, `atoms/tb-guarded-block/index.html`,
  `atoms/tb-guarded-caller/index.html`, `atoms/tb-root-list/index.html`, `atoms/tb-root-reader/index.html`,
  `atoms/tbflat/index.html`, `atoms/tbflat/tbflat-a/index.html`, `atoms/tbflat/tbflat-b/index.html`,
  `atoms/tbflat/tbflat-base/index.html`, `atoms/tbflat/tbflat-c/index.html`, `atoms/tbflat/tbflat-drift/index.html`,
  `atoms/tbflat/tbflat-sibling/index.html`, `atoms/tbflat/tbflat-wrap/index.html`, `atoms/theme-demo/index.html`,
  `atoms/toggle-demo/index.html`, `atoms/toggle-demo/variants/index.html`, `atoms/white-noise/index.html`,
  `atoms/widgets/index.html`, `atoms/widgets/spinner/index.html`, `index.html`, `kit/fixture-card/index.html`,
  `kit/index.html`, `layouts/article-shell/index.html`, `layouts/index.html`, `molecules/coupled/index.html`,
  `molecules/field/index.html`, `molecules/index.html`, `molecules/media/index.html`,
  `organisms/buttonbar/index.html`, `organisms/card/index.html`, `organisms/index.html`,
  `organisms/toolbar/index.html`, `pages/homepage/index.html`, `pages/index.html`, `pages/vh-fill/index.html`: the
  shell links its script and stylesheets with `?v=<content hash>`, so a browser that kept an earlier build's copy
  fetches the new one.

## 2026-12-09: Comments name the reason, not a person or plan

- `_pd/main.css`: the workbench's stylesheet keeps its block comments, and those no longer name a person or an
  internal document. No rule changes.

## 2026-12-07: A template's compile error names its file

- `api/component/atoms/broken-template/index.json`, `api/audit.json`: test-bench's broken template's RENDER_ERROR
  starts with the template's file, line and 1-based column, and the detail gives that location too (#327).
- `_pd/main.js`: the Diagnostics tab adds no location to a RENDER_ERROR, whose message already says where.

## 2026-12-07: One preview address in pd dev and the build

- `preview/atoms/badge/~info.html`, `preview/atoms/badge/~warning.html`, `preview/atoms/button/~disabled.html`,
  `preview/atoms/button/~secondary.html`, `preview/atoms/chip/~danger.html`, `preview/atoms/chip/~save.html`,
  `preview/atoms/input/~email.html`, `preview/atoms/input/~text.html`, `preview/atoms/toggle-demo/~alt.html`: gone. Each
  variant's preview is now at the address pd dev serves it, `/preview/<id>~<variant>/`.
- `preview/atoms/badge~info/index.html`, `preview/atoms/badge~warning/index.html`,
  `preview/atoms/button~disabled/index.html`, `preview/atoms/button~secondary/index.html`,
  `preview/atoms/chip~danger/index.html`, `preview/atoms/chip~save/index.html`, `preview/atoms/input~email/index.html`,
  `preview/atoms/input~text/index.html`, `preview/atoms/toggle-demo~alt/index.html`: new, the same documents except
  that `data-component-id` names the variant (`atoms/chip~danger`), as its address and the graph do.
- `api/component/atoms/badge/~info.json`, `api/component/atoms/badge/~warning.json`,
  `api/component/atoms/button/~disabled.json`, `api/component/atoms/button/~secondary.json`,
  `api/component/atoms/chip/~danger.json`, `api/component/atoms/chip/~save.json`,
  `api/component/atoms/input/~email.json`, `api/component/atoms/input/~text.json`,
  `api/component/atoms/toggle-demo/~alt.json`: the `document` names the variant in `data-component-id` too.
- `_pd/main.js`: `previewUrl` writes the path form (`/preview/<id>~<variant>/`, `?theme=` its one parameter), and
  `staticPathFor` maps a preview to its folder's `index.html`.

## 2026-12-06: Theme values shared, theme names labelled

- `_pd/main.js`: the Tokens view and the Inspector's Tokens tab show a value several themes share once, under all
  their names (#306); the theme picker and both Tokens views name each theme by the label rule ("Teams dark").
- `_pd/main.css`: in the Inspector's Tokens tab a theme's name takes at most half the row, so a long merged name
  wraps instead of squeezing the value.

## 2026-12-06: The view claims' follow-ups

- `_pd/main.js`: only the latest read of the tokens draws the Tokens view or its error (#295); a variant pick keeps
  a refresh on its way from the component's own gallery (#296), and puts back the tab title and the Tokens link
  when it cancels another view's navigation (#297).
- `_pd/main.css`, `_pd/main.js`: the Audit tab's "Open the tokens" is an action on its own line after the
  sentence, with the 24px target of the Audit tab's other links.
- `api/audit.json`: test-bench has its own DTCG file, which describes no token, so the audit lists a
  `TOKEN_UNDESCRIBED` finding per token instead of one note (#313).

## 2026-12-06: The workbench's view claims

- `_pd/main.js`: a response that arrives after a later navigation is dropped (#189), a variant picked meanwhile
  keeps its preview, data and diagnostics while the component's view still applies, and a tree change resolves the
  route again (#190).

## 2026-12-06: The code block's header and footer

- `api/component/atoms/md-specimen/index.json`: the specimen's docs write each code block as a figure with its
  label (a language's name, and a title from the fence's `title=`) and the copy button in a header row; the specimen
  gains a titled block and one with neither language nor title.
- `_pd/code.css`: a code block's neutral layout (header row, code, footer row), in the `pd-code` layer.
- `_pd/shiki.css`: the workbench's code block is one surface, its rows and code on the block's ground.
- `_pd/main.css`: the workbench's label and copy button sit in the header row instead of over the code; the copy
  status region is out of sight.
- `_pd/main.js`: every copy button in the workbench says "Copied" in a status region as well as on the button.

## 2026-12-06: The workbench's polish

- `_pd/main.js`: the panel buttons are named Inspector and Dock, as are the regions and their tab lists; the Dock's
  Copy button shows "Copy" and keeps its full name; the theme readout names only a theme other than the current one;
  the Audit's rules-by-blast-radius list has its own class.
- `_pd/main.css`: the Dock's Copy row has one height in Source and HTML and wraps rather than overflowing; the
  Console's text is 1rem, inset 1rem; a Docs code block's code starts below its Copy button; an Audit rule sits on
  its own line above its counts and tags; the colour-vision types lay out in three columns; the root overview's rows
  end at their last line; a pinned folder head covers the tree's top strip.

## 2026-12-05: The workbench's targets and forced colours

- `_pd/main.css`: every button and link is at least 24px at 100% text (the folder heads, All, the Accessibility
  and Filter lines, the colour-vision buttons and slider, Copy, and the Relationships, Audit, gallery label and
  Tokens used-by links); the Filter checkboxes are sized in em; in forced colours the current tree item's bar takes
  the guide line's colour, the viewport buttons drop their box at rest, and the slider's track, thumb and focus ring
  are drawn in system colours.

## 2026-12-05: The Inspector's Tokens tab

- `_pd/main.js`, `_pd/main.css`: the Inspector's Tokens tab, the Tokens view's refresh on `tokens-changed`, and
  explicit table roles that keep its stacked rows a table for screen readers.

## 2026-12-05: Design tokens as data

- `api/tokens.json`: new, the design tokens with their values per theme, where each is declared and who reads it
  (the MCP tool `tokens`'s answer).
- `_tokens/index.html`: new, the shell page of the workbench's Tokens view.
- `api/audit.json`: the token section beside the findings (`tokens`): test-bench has no DTCG file, so one note
  for its 11 undescribed tokens.
- `_pd/main.js`, `_pd/main.css`: the rail's Tokens link, the Tokens view, and the token section of the Audit tab.

## 2026-12-05: The Stage says when its document is ready

- `_pd/main.js`: the Stage frame carries data-pd-ready, the number of its document, once that document has loaded,
  the shell listens to it and its height is applied; each new write removes it (#274).

## 2026-12-05: The preview never waits on its crossfade

- `_pd/main.js`: a document the View Transition crossfade hasn't written within 300 ms is written without it, once
  (#146).

## 2026-12-05: A size report names the document that sent it

- `_pd/main.js`: the Stage numbers each document it puts in a frame (data-pd-doc) and applies a pd-height or
  pd-width only from the newest one asked of that frame (#265).
- `api/component/atoms/a11y-invalid/index.json`, `api/component/atoms/anotherentry/index.json`,
  `api/component/atoms/asset-demo/index.json`, `api/component/atoms/audit-clean/index.json`,
  `api/component/atoms/badge/index.json`, `api/component/atoms/badge/~info.json`,
  `api/component/atoms/badge/~warning.json`, `api/component/atoms/baseless-2/baseless-3/index.json`,
  `api/component/atoms/baseless-2/index.json`, `api/component/atoms/baseless/index.json`,
  `api/component/atoms/broken-template/index.json`, `api/component/atoms/button/index.json`,
  `api/component/atoms/button/~disabled.json`, `api/component/atoms/button/~secondary.json`,
  `api/component/atoms/chip/index.json`, `api/component/atoms/chip/~danger.json`,
  `api/component/atoms/chip/~save.json`, `api/component/atoms/contrast-fail/index.json`,
  `api/component/atoms/cvd-reference/index.json`, `api/component/atoms/data-global/index.json`,
  `api/component/atoms/data-invalid/index.json`, `api/component/atoms/data-override/index.json`,
  `api/component/atoms/dual/index.json`, `api/component/atoms/dynpartial-demo/index.json`,
  `api/component/atoms/fixture-chip/index.json`, `api/component/atoms/font-demo/index.json`,
  `api/component/atoms/global-script-demo/index.json`, `api/component/atoms/grounded/index.json`,
  `api/component/atoms/helper-demo/index.json`, `api/component/atoms/html-invalid/index.json`,
  `api/component/atoms/icon/index.json`, `api/component/atoms/input/index.json`,
  `api/component/atoms/input/~email.json`, `api/component/atoms/input/~text.json`,
  `api/component/atoms/linker/index.json`, `api/component/atoms/md-specimen/index.json`,
  `api/component/atoms/pkg-class-use/index.json`, `api/component/atoms/plain-css/index.json`,
  `api/component/atoms/preview-full/index.json`, `api/component/atoms/ql-nested/index.json`,
  `api/component/atoms/responsive-demo/index.json`, `api/component/atoms/schema-guard/index.json`,
  `api/component/atoms/style-mix/index.json`, `api/component/atoms/summary-invalid/index.json`,
  `api/component/atoms/symbol-demo/index.json`, `api/component/atoms/tb-block-caller/index.json`,
  `api/component/atoms/tb-block/index.json`, `api/component/atoms/tb-guarded-block/index.json`,
  `api/component/atoms/tb-guarded-caller/index.json`, `api/component/atoms/tb-root-list/index.json`,
  `api/component/atoms/tb-root-reader/index.json`, `api/component/atoms/tbflat/tbflat-a/index.json`,
  `api/component/atoms/tbflat/tbflat-b/index.json`, `api/component/atoms/tbflat/tbflat-base/index.json`,
  `api/component/atoms/tbflat/tbflat-c/index.json`, `api/component/atoms/tbflat/tbflat-drift/index.json`,
  `api/component/atoms/tbflat/tbflat-sibling/index.json`, `api/component/atoms/tbflat/tbflat-wrap/index.json`,
  `api/component/atoms/theme-demo/index.json`, `api/component/atoms/toggle-demo/index.json`,
  `api/component/atoms/toggle-demo/~alt.json`, `api/component/atoms/white-noise/index.json`,
  `api/component/atoms/widgets/spinner/index.json`, `api/component/kit/fixture-card/index.json`,
  `api/component/layouts/article-shell/index.json`, `api/component/molecules/coupled/index.json`,
  `api/component/molecules/field/index.json`, `api/component/molecules/media/index.json`,
  `api/component/organisms/buttonbar/index.json`, `api/component/organisms/card/index.json`,
  `api/component/organisms/toolbar/index.json`, `api/component/pages/homepage/index.json`,
  `api/component/pages/vh-fill/index.json`, `preview/atoms/a11y-invalid/index.html`,
  `preview/atoms/anotherentry/index.html`, `preview/atoms/asset-demo/index.html`,
  `preview/atoms/audit-clean/index.html`, `preview/atoms/badge/index.html`, `preview/atoms/badge/~info.html`,
  `preview/atoms/badge/~warning.html`, `preview/atoms/baseless-2/baseless-3/index.html`,
  `preview/atoms/baseless-2/index.html`, `preview/atoms/baseless/index.html`,
  `preview/atoms/broken-template/index.html`, `preview/atoms/button/index.html`,
  `preview/atoms/button/~disabled.html`, `preview/atoms/button/~secondary.html`, `preview/atoms/chip/index.html`,
  `preview/atoms/chip/~danger.html`, `preview/atoms/chip/~save.html`, `preview/atoms/contrast-fail/index.html`,
  `preview/atoms/cvd-reference/index.html`, `preview/atoms/data-global/index.html`,
  `preview/atoms/data-invalid/index.html`, `preview/atoms/data-override/index.html`,
  `preview/atoms/dual/index.html`, `preview/atoms/dynpartial-demo/index.html`,
  `preview/atoms/fixture-chip/index.html`, `preview/atoms/font-demo/index.html`,
  `preview/atoms/global-script-demo/index.html`, `preview/atoms/grounded/index.html`,
  `preview/atoms/helper-demo/index.html`, `preview/atoms/html-invalid/index.html`, `preview/atoms/icon/index.html`,
  `preview/atoms/input/index.html`, `preview/atoms/input/~email.html`, `preview/atoms/input/~text.html`,
  `preview/atoms/linker/index.html`, `preview/atoms/md-specimen/index.html`,
  `preview/atoms/pkg-class-use/index.html`, `preview/atoms/plain-css/index.html`,
  `preview/atoms/preview-full/index.html`, `preview/atoms/ql-nested/index.html`,
  `preview/atoms/responsive-demo/index.html`, `preview/atoms/schema-guard/index.html`,
  `preview/atoms/style-mix/index.html`, `preview/atoms/summary-invalid/index.html`,
  `preview/atoms/symbol-demo/index.html`, `preview/atoms/tb-block-caller/index.html`,
  `preview/atoms/tb-block/index.html`, `preview/atoms/tb-guarded-block/index.html`,
  `preview/atoms/tb-guarded-caller/index.html`, `preview/atoms/tb-root-list/index.html`,
  `preview/atoms/tb-root-reader/index.html`, `preview/atoms/tbflat/tbflat-a/index.html`,
  `preview/atoms/tbflat/tbflat-b/index.html`, `preview/atoms/tbflat/tbflat-base/index.html`,
  `preview/atoms/tbflat/tbflat-c/index.html`, `preview/atoms/tbflat/tbflat-drift/index.html`,
  `preview/atoms/tbflat/tbflat-sibling/index.html`, `preview/atoms/tbflat/tbflat-wrap/index.html`,
  `preview/atoms/theme-demo/index.html`, `preview/atoms/toggle-demo/index.html`,
  `preview/atoms/toggle-demo/~alt.html`, `preview/atoms/white-noise/index.html`,
  `preview/atoms/widgets/spinner/index.html`, `preview/kit/fixture-card/index.html`,
  `preview/layouts/article-shell/index.html`, `preview/molecules/coupled/index.html`,
  `preview/molecules/field/index.html`, `preview/molecules/media/index.html`,
  `preview/organisms/buttonbar/index.html`, `preview/organisms/card/index.html`,
  `preview/organisms/toolbar/index.html`, `preview/pages/homepage/index.html`,
  `preview/pages/vh-fill/index.html`: the preview document's
  measurement script reads the frame's data-pd-doc when it starts and sends it as `doc` with each pd-height and
  pd-width; null outside the Stage.

## 2026-12-04: No colour-vision filter at severity 0

- `_pd/main.js`: severity 0 sets no colour-vision filter on the previews, where it set an identity matrix (#210).

## 2026-12-03: One name, one type in the graph

- `api/graph.json`: a `uses-property` edge's boolean `context` is now `inContext` (#238), and a page's `file` and a
  `renders` edge's `via` start at the project's root, as every other path in the graph (#239).

## 2026-12-03: The output marker

- `_pd/output.json`: new. `pd build` writes it into every output folder, `{"by":"pattern-dump","version":…}`, so a
  later version can tell its own output folders from others before it replaces one (#248, #203).

## 2026-12-03: Old routes ending in .htm

- `_pd/main.js`: the workbench bundles `staticPathFor`, whose old-route file form now takes `.htm` beside `.html`
  (`/\/[^/]+\.html?$/`), so `redirectFrom: /old.htm` is written as that file. The workbench's own routes never end
  in either, so what it reads is unchanged.

## 2026-12-03: The Nav Rail scrolls above its foot

- `_pd/main.css`, `_pd/main.js`: the rail's title, Preview and Navigation sit in one scroll container above the foot
  (`.rail-scroll`, in the shell markup), and the tree keeps a 12em minimum, so nothing draws over the Interface row
  at large text with the pickers open; a route change scrolls only the tree; the viewport buttons narrow to 24px when
  a classic scrollbar takes width.

## 2026-12-02: The workbench's 1.0 styling, Colours, and theme chips by colour scheme

- `_pd/main.css`, `_pd/main.js`: the Nav Rail's Filter disclosure, search field and 24px targets; the Inspector's
  70ch measure, line height and heading tiers in all three tabs; Relationships without empty rows; Audit's couplings
  as tables, its scope folded and its new headline (buildAuditRollup, shared with pd audit); the narrow Inspector
  overlay kept inside the window; the Colours choice (Auto, Light, Dark); theme chips by declared color-scheme with
  swatches first; the theme chips' focus ring; the viewport cluster on the shared selected mark; the rail's groups and
  footer row; one focus ring (`--pd-focus`, a hairline with a glow) and the tree's own focus; weight tokens; neutral
  dividers; the Console's warning glyph.
- `api/themes.json`: each theme carries the color-scheme it declares as `scheme` (light, dark, system); test-bench's
  new System theme is listed, and teams-dark has swatch colours of its own (teams-dark.theme.json).
- `_pd/themes/light.css`, `_pd/themes/teams-dark.css`: test-bench's light and teams-dark declare color-scheme
  (light, dark).
- `_pd/themes/system.css`: new: test-bench's System theme, a copy of the starter's (color-scheme: light dark).
- `api/graph.json`: the System theme's stylesheet and the six --color-* properties it declares.
- `source/atoms/audit-clean/rendered.html`: the audit-clean fixture's comment quotes the new audit headline.
- `api/component/atoms/a11y-invalid/index.json`, `api/component/atoms/anotherentry/index.json`,
  `api/component/atoms/asset-demo/index.json`, `api/component/atoms/audit-clean/index.json`,
  `api/component/atoms/badge/index.json`, `api/component/atoms/badge/~info.json`,
  `api/component/atoms/badge/~warning.json`, `api/component/atoms/baseless-2/baseless-3/index.json`,
  `api/component/atoms/baseless-2/index.json`, `api/component/atoms/baseless/index.json`,
  `api/component/atoms/broken-template/index.json`, `api/component/atoms/button/index.json`,
  `api/component/atoms/button/~disabled.json`, `api/component/atoms/button/~secondary.json`,
  `api/component/atoms/chip/index.json`, `api/component/atoms/chip/~danger.json`,
  `api/component/atoms/chip/~save.json`, `api/component/atoms/contrast-fail/index.json`,
  `api/component/atoms/cvd-reference/index.json`, `api/component/atoms/data-global/index.json`,
  `api/component/atoms/data-invalid/index.json`, `api/component/atoms/data-override/index.json`,
  `api/component/atoms/dual/index.json`, `api/component/atoms/dynpartial-demo/index.json`,
  `api/component/atoms/fixture-chip/index.json`, `api/component/atoms/font-demo/index.json`,
  `api/component/atoms/global-script-demo/index.json`, `api/component/atoms/grounded/index.json`,
  `api/component/atoms/helper-demo/index.json`, `api/component/atoms/html-invalid/index.json`,
  `api/component/atoms/icon/index.json`, `api/component/atoms/input/index.json`,
  `api/component/atoms/input/~email.json`, `api/component/atoms/input/~text.json`,
  `api/component/atoms/linker/index.json`, `api/component/atoms/md-specimen/index.json`,
  `api/component/atoms/pkg-class-use/index.json`, `api/component/atoms/plain-css/index.json`,
  `api/component/atoms/preview-full/index.json`, `api/component/atoms/ql-nested/index.json`,
  `api/component/atoms/responsive-demo/index.json`, `api/component/atoms/schema-guard/index.json`,
  `api/component/atoms/style-mix/index.json`, `api/component/atoms/summary-invalid/index.json`,
  `api/component/atoms/symbol-demo/index.json`, `api/component/atoms/tb-block-caller/index.json`,
  `api/component/atoms/tb-block/index.json`, `api/component/atoms/tb-guarded-block/index.json`,
  `api/component/atoms/tb-guarded-caller/index.json`, `api/component/atoms/tb-root-list/index.json`,
  `api/component/atoms/tb-root-reader/index.json`, `api/component/atoms/tbflat/tbflat-a/index.json`,
  `api/component/atoms/tbflat/tbflat-b/index.json`, `api/component/atoms/tbflat/tbflat-base/index.json`,
  `api/component/atoms/tbflat/tbflat-c/index.json`, `api/component/atoms/tbflat/tbflat-drift/index.json`,
  `api/component/atoms/tbflat/tbflat-sibling/index.json`, `api/component/atoms/tbflat/tbflat-wrap/index.json`,
  `api/component/atoms/theme-demo/index.json`, `api/component/atoms/toggle-demo/index.json`,
  `api/component/atoms/toggle-demo/~alt.json`, `api/component/atoms/white-noise/index.json`,
  `api/component/atoms/widgets/spinner/index.json`, `api/component/kit/fixture-card/index.json`,
  `api/component/layouts/article-shell/index.json`, `api/component/molecules/coupled/index.json`,
  `api/component/molecules/field/index.json`, `api/component/molecules/media/index.json`,
  `api/component/organisms/buttonbar/index.json`, `api/component/organisms/card/index.json`,
  `api/component/organisms/toolbar/index.json`, `api/component/pages/homepage/index.json`,
  `api/component/pages/vh-fill/index.json`, `preview/atoms/a11y-invalid/index.html`,
  `preview/atoms/anotherentry/index.html`, `preview/atoms/asset-demo/index.html`,
  `preview/atoms/audit-clean/index.html`, `preview/atoms/badge/index.html`, `preview/atoms/badge/~info.html`,
  `preview/atoms/badge/~warning.html`, `preview/atoms/baseless-2/baseless-3/index.html`,
  `preview/atoms/baseless-2/index.html`, `preview/atoms/baseless/index.html`,
  `preview/atoms/broken-template/index.html`, `preview/atoms/button/index.html`,
  `preview/atoms/button/~disabled.html`, `preview/atoms/button/~secondary.html`, `preview/atoms/chip/index.html`,
  `preview/atoms/chip/~danger.html`, `preview/atoms/chip/~save.html`, `preview/atoms/contrast-fail/index.html`,
  `preview/atoms/cvd-reference/index.html`, `preview/atoms/data-global/index.html`,
  `preview/atoms/data-invalid/index.html`, `preview/atoms/data-override/index.html`,
  `preview/atoms/dual/index.html`, `preview/atoms/dynpartial-demo/index.html`,
  `preview/atoms/fixture-chip/index.html`, `preview/atoms/font-demo/index.html`,
  `preview/atoms/global-script-demo/index.html`, `preview/atoms/grounded/index.html`,
  `preview/atoms/helper-demo/index.html`, `preview/atoms/html-invalid/index.html`, `preview/atoms/icon/index.html`,
  `preview/atoms/input/index.html`, `preview/atoms/input/~email.html`, `preview/atoms/input/~text.html`,
  `preview/atoms/linker/index.html`, `preview/atoms/md-specimen/index.html`,
  `preview/atoms/pkg-class-use/index.html`, `preview/atoms/plain-css/index.html`,
  `preview/atoms/preview-full/index.html`, `preview/atoms/ql-nested/index.html`,
  `preview/atoms/responsive-demo/index.html`, `preview/atoms/schema-guard/index.html`,
  `preview/atoms/style-mix/index.html`, `preview/atoms/summary-invalid/index.html`,
  `preview/atoms/symbol-demo/index.html`, `preview/atoms/tb-block-caller/index.html`,
  `preview/atoms/tb-block/index.html`, `preview/atoms/tb-guarded-block/index.html`,
  `preview/atoms/tb-guarded-caller/index.html`, `preview/atoms/tb-root-list/index.html`,
  `preview/atoms/tb-root-reader/index.html`, `preview/atoms/tbflat/tbflat-a/index.html`,
  `preview/atoms/tbflat/tbflat-b/index.html`, `preview/atoms/tbflat/tbflat-base/index.html`,
  `preview/atoms/tbflat/tbflat-c/index.html`, `preview/atoms/tbflat/tbflat-drift/index.html`,
  `preview/atoms/tbflat/tbflat-sibling/index.html`, `preview/atoms/tbflat/tbflat-wrap/index.html`,
  `preview/atoms/theme-demo/index.html`, `preview/atoms/toggle-demo/index.html`,
  `preview/atoms/toggle-demo/~alt.html`, `preview/atoms/white-noise/index.html`,
  `preview/atoms/widgets/spinner/index.html`, `preview/kit/fixture-card/index.html`,
  `preview/layouts/article-shell/index.html`, `preview/molecules/coupled/index.html`,
  `preview/molecules/field/index.html`, `preview/molecules/media/index.html`,
  `preview/organisms/buttonbar/index.html`, `preview/organisms/card/index.html`,
  `preview/organisms/toolbar/index.html`, `preview/pages/homepage/index.html`, `preview/pages/vh-fill/index.html`:
  every preview document links every theme (attribute switch), so each gains the System theme's stylesheet link;
  audit-clean's also carries its fixture's new comment.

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
