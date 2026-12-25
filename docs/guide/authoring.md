# Authoring components

Everything about writing a design system for Pattern Dump: components, variants, data, docs, ordering,
styles, behaviour scripts and assets. Folder names below are the starter's defaults; the config can point
anywhere ([configuration.md](configuration.md)).

## Components

**Every `.hbs` file in a folder under the patterns folder is a component**, however deep it lives. Folders only
group components; they never change a component's identity. A file directly in the patterns folder, with no folder
of its own, is not read, and neither is a file or folder whose name starts with a dot.

| File | Component id | Handle |
|---|---|---|
| `atoms/button/button.hbs` | `atoms/button` | `atoms-button` |
| `atoms/button.hbs` | `atoms/button` | `atoms-button` |
| `molecules/search-field/search-field.hbs` | `molecules/search-field` | `molecules-search-field` |
| `molecules/search-field/input/input.hbs` | `molecules/search-field/input` | `molecules-input` |
| `00-atoms/badge/badge.hbs` | `00-atoms/badge` | `atoms-badge` |

- The **id** is the path without the file extension. A file named like its folder (`button/button.hbs`)
  takes the folder's id. A numbered folder or file (`00-atoms`) keeps its number in the id and the
  route, but not in the handle, as in PatternLab.
- The **handle** is the first folder plus the component name. It is how templates include each other.
- Two components with the same handle **collide**: the first by sorted path keeps the handle, the other
  is left out of the tree. Its Diagnostics tab shows `HANDLE_COLLISION`, naming the handle and the component that
  keeps it; the terminal and the Console name both files. Rename or move one.

Files belonging to a component sit next to its template and share its name:

| File | Role | Required |
|---|---|---|
| `button.hbs` | Handlebars template | yes (or variants only, see below) |
| `button.json` | Default data | no |
| `button.md` | Docs and metadata | no |
| `button.schema.json` | Data schema | no |
| `button~<variant>.json` / `.hbs` | A variant | no |

## Including components

Include another component with its handle, passing data as arguments:

```handlebars
<form class="search-field" role="search">
  {{> molecules-input }}
  {{> atoms-button label=buttonLabel type="submit" }}
</form>
```

A variant handle contains `~`, which is Handlebars' whitespace-control character, so **quote it**:

```handlebars
{{> "atoms-button~secondary" }}
```

Every include shows up in the Inspector's **Relationships** tab, in both directions.

## Variants

A variant is a sibling file named `<name>~<variant>`:

- **`button~secondary.json`:** a data overlay. Same markup as the base, with this data merged over the
  base's data.
- **`button~icon.hbs`:** its own markup. It still gets the base's data, and can have its own
  `button~icon.json` on top.

A component can consist of variants with their own markup alone (`button~icon.hbs`), with no `button.hbs`. The
workbench then shows the variants, each selectable, and a gallery of all of them. A data overlay needs a base
template to overlay: a `button~secondary.json` with no `button.hbs` beside it has no markup, so it is left out, and
`pd dev` names it in the terminal and on the Console, as a warning.

A variant can have its own `.md` and `.schema.json` (`button~secondary.md`); a variant with no `.md` of its own shows
the base component's documentation.

## Data

A component renders with data merged in this order, later winning:

1. Global data: every `*.json` in `dataDir`, if configured
2. The component's `<name>.json`
3. The variant's `<name>~<variant>.json`

Objects merge deeply; anything else (strings, numbers, arrays) is replaced. When one component includes
another, the included one gets its own data with the including context merged over it, and the arguments passed to
the include (`{{> atoms-button label="Save" }}`) over that. So a field of the parent's with the same name as one of
the child's wins inside the include even when it isn't passed.

### Pattern Lab's rules

A library migrated from Pattern Lab can rely on rules of Pattern Lab's that differ from the ones above. The `compat`
setting turns them on, named by the template engine the project used in Pattern Lab: its `@pattern-lab/engine-*`
dependency in `package.json`.

| Pattern Lab engine | `compat` | Rules |
|---|---|---|
| `@pattern-lab/engine-handlebars` | `"pattern-lab-handlebars"` | An include's data, the body class, `link.` paths |
| `@pattern-lab/engine-mustache` | `"pattern-lab-mustache"` | An include's data, the body class, `link.` paths, Mustache's name lookup, the list merge |

- **An include gets only the data it's given:** the including context and the arguments, not the included
  component's own `.json`. The included component's own page still shows its own data.
- **A body class from the data:** a component preview puts its data's `bodyClass` on `<body>`, as Pattern Lab's
  preview frame does. Only the class: no title above the component.
- **`link.` paths:** `{{ link.pages-about }}` in a template, and a data value that is exactly `"link.pages-about"`,
  give the address of that pattern's page in the workbench, under the build's base path (`/pages/about/`, or
  `/pd/pages/about/` with `--base /pd/`). Only a whole value is replaced: `"see link.pages-about"` stays as written. A
  handle that names no pattern gives nothing in a template and stays as written in the data, and is a
  `LINK_UNRESOLVED` warning on the component's Diagnostics tab. The address is the workbench's: on a site's pages it
  works only where the workbench is published under that path on the site's own host.
- **Page images, for a site built first:** in `pd build`, an image on a site's page without a width and height,
  and a raster image served as it is (not placed with `{{pd-image}}`), are warnings, as in `pd dev`, not errors.
  The build's report ends with their total. Accessibility errors, such as an image without `alt`, still stop the
  build.
- **Mustache's name lookup:** a name the current data lacks is looked up in the data around it. A list of empty
  items (`"items": [{}, {}]`) then shows the values around the list, and `{{# source }}{{ source }}{{/ source }}`
  prints the source. Handlebars has no such lookup, so a project from Pattern Lab's Handlebars engine doesn't get it.
- **Mustache's empty values:** a section over `""` or `0` is skipped, and an inverted section over them renders, as
  for `false`, a missing name and an empty list. Handlebars renders a section over `""` and `0`.
- **The list merge:** a list in a component's data is merged item by item over the same list in the global data,
  as Pattern Lab merges data, and a variant's over its component's, and the global data files over one another. A
  page that sets `"posts": [{ "styleModifier": "small" }]` changes the first post only; the global list's other
  values and further posts stay. Without it, the component's list replaces the global one.

Pattern Lab's style modifier in an include, `{{> atoms-logo:c-logo-link__img }}`, isn't read, with or without
`compat`: a template that has one stops with its file and line. Write it as an argument,
`{{> atoms-logo styleModifier="c-logo-link__img" }}`, which the included template prints with `{{ styleModifier }}`
as before; several modifiers, `:primary|large`, become `styleModifier="primary large"`.

A pattern package migrated from Pattern Lab declares the setting in its `patternDump` field instead
([pattern-packages.md](pattern-packages.md#making-a-package)). It then applies to the package's components, and a
project using the package doesn't set it: the project's own `compat` covers only its own components, and those of
packages that declare none. Where a project's component includes a package's, each follows its own setting.

The setting is for the migration. `pd audit` lists each component that relies on it, with the rule and the file to
change. It lists only the components the project's setting covers, since a package's own is the package's to change:

```
3 places rely on Pattern Lab compatibility (compat: "pattern-lab-mustache"), in all 24 previews:
  atoms/quote · name lookup · src/patterns/atoms/quote/quote.hbs
  molecules/list · include data · src/patterns/molecules/list/list.hbs
  organisms/dialog~open · body class · src/patterns/organisms/dialog/dialog~open.json
```

Change each one: the values in the including component's data for an include, a class in the markup for a body
class, an `{{#if}}` or the value in the item's data for a name lookup. Once the audit lists none, remove the setting;
set `build.patternLabAddresses: true` if links to Pattern Lab's old addresses should keep working
([static-build.md](static-build.md#keeping-pattern-labs-addresses)).
A component whose markup differs on every render, such as one with a random id, can't be checked: the audit lists it
apart, and the heading says so (`in 22 of 24 previews; 2 couldn't be checked`), so two runs compare like with like.

### Schema

`<name>.schema.json` is a JSON Schema for the component's data. It is shown in the Console's **Source**
tab, and the merged data is checked against it on every render:

- a property listed in `required` but missing is an error (`UNFILLED_REQUIRED`);
- a property whose value doesn't match its `type` is a warning (`SHAPE_MISMATCH`), at any depth: inside an object's
  `properties` and a list's `items`. The warning names the field's path, like `items[1].title`.

### Helpers

Built in:

| Helper | Use |
|---|---|
| `id` | `{{id 'label'}}` returns a stable id, unique per component instance, for `id`/`for`/`aria-*` pairs. Pass `base="…"` to an include to make the ids predictable. A bare `{{id}}` reads the data's `id` field. |
| `getId`, `getLastId`, `getLastNumericId` | PatternLab-compatible id helpers |
| `eq`, `ne`, `lt`, `lte`, `gt`, `gte`, `and`, `or`, `not` | Comparisons for `{{#if}}` |
| `ifCond`, `isdefined`, `defaultValue` | Conditional and default-value helpers |

Add your own with the `helpers` config option ([configuration.md](configuration.md#data-and-helpers)).

**A project helper with a built-in's name replaces it.** Pattern libraries from Pattern Lab often bring their own
`getId` or `ifCond`. Templates that call the short name get the project's helper, and `pd dev`, `pd build` and
`pd audit` say so once per helper:

```
[components] src/helpers/ids.js replaces the built-in helper getId: {{getId}} calls the project's. {{pd-getId}} still calls Pattern Dump's.
```

Every built-in is also registered as `pd-<name>` (`{{pd-id 'label'}}`, `{{pd-getId 'label'}}`,
`{{#pd-ifCond a "==" b}}`, `{{#if (pd-eq a b)}}`), after the project's helpers, so a project can't replace it. Use
that name where a template needs Pattern Dump's version. The MCP's `checks` lists the same replacements as
`replacedHelpers`, each with its module and its `pd-` name.

**A field named like a helper is shadowed.** In a template, a bare `{{name}}` calls the helper `name` whenever there
is one, so a field of that name is never read there, at any depth (`{{#each rows}}{{name}}{{/each}}` too). Read the
field by its path, `{{this.name}}` (or `{{../name}}`, `{{@root.name}}`), or give it another name. A field read as an
argument (`{{#if name}}`, `{{other name}}`) is read as it should be. A schema property that the template writes as a
bare `{{name}}` is a warning (`SCHEMA_INVALID`), and so is a field in a component's data that it shadows
(`HELPER_SHADOW`), both on the component's **Diagnostics** tab.

The `id` helper is the exception: a bare `{{id}}` reads the data's `id` field, so a field called `id` is never
shadowed. A bare `{{id}}` with no such field gives no usable id and is a warning (`BARE_ID`): write `{{id 'name'}}`.

## Docs and metadata: `<name>.md`

The Markdown body is shown in the Inspector's **Docs** tab. The frontmatter block at the top (between the two `---`
lines) holds metadata. Only that block is read: a line such as `title: x` in the body, or in a file without the
block, is text. A block that is never closed leaves the file without a body, so a file that starts with a `---` rule
needs front matter above it. `pd build` stops on an unclosed block, and `pd dev` shows a component's on its
Diagnostics tab as `FRONTMATTER_INVALID` and a folder `index.md`'s in the terminal and on the folder's overview, each
at its file and line. An
installed pattern package's files are not checked: they are its author's.

```
src/patterns/atoms/chip/chip.md:1: the frontmatter block opened here is never closed: end it with a line holding only ---
```

```md
---
title: Button
description: Triggers an action.
status: stable
---

Triggers an action. `variant` picks the emphasis.
```

| Key | Values | Effect |
|---|---|---|
| `title` | text | Name in the Nav Rail and Inspector (default: the file name) |
| `description` | text | One-line summary |
| `status` | `draft` (default), `stable`, `deprecated`, `removed` | Where the component is in its lifecycle, see [Status](#status) |
| `deprecated-use` | text | What to use instead of a deprecated or removed component |
| `visibility` | `public` (default), `private` | Private components are hidden from the tree until **Show private** is on, and left out of folder galleries and the MCP's component list, with their sub-components. Pattern Lab's `hidden: true` reads as `visibility: private` |
| `xray` | `true`, `false` | With `site.xray`: `true` marks the component wherever a site page includes it, `false` never. Unset, it is marked where a page places it or a layout includes it directly. See [X-ray markers](storefront.md#x-ray-markers) |
| `order` | number | Position among its siblings, see [Order](#order) |
| `kiosk` | `true`, `false` | Gives the component a component page, or opts it out of its folder's, see [Component pages](storefront.md#component-pages) |
| `kiosk-section` | text | The section its component page is listed in, when `site.kiosk.sections` doesn't place it, see [Component pages](storefront.md#component-pages) |
| `slug` | lower-case letters, digits and dashes | Its component page's URL segment (default: its name) |
| `index` | `true` (default), `false` | `false` gives its component page `noindex` and leaves it out of the sitemap, see [Meta descriptions of component pages](storefront.md#meta-descriptions-of-component-pages) |
| `preview` | `centered`, `full` | How the Stage frames the preview, see [Preview layout](#preview-layout) |
| `requireScript` | script id, or a list (`[toggle, menu]`) | Loads behaviour scripts, see [Behaviour scripts](#behaviour-scripts) |
| `requireAssets` | asset id, or a list | Inlines SVG symbol sets, see [Assets](#assets) |

A value may be quoted (`title: "Button, primary"`); the quotes are not part of it.

Any other key is not read, and `pd dev` says so: a note on the component's Diagnostics tab at the key's line, with the
likely key for a near miss (`stauts`), and for Pattern Lab's `modifiers:` and `links:` where that information goes in
Pattern Dump (a variant of its own; a `pattern:` link in the text). `pd audit` lists the same notes, outside the defect
count. A note never stops a build: a project may keep keys for its own tools.

### Status

| Value | Meaning |
|---|---|
| `draft` | Being worked on. The default, also for a value Pattern Dump doesn't know |
| `stable` | Ready to use |
| `deprecated` | Still shipped and rendered; name the replacement in `deprecated-use` |
| `removed` | No longer shipped, still documented until the component is deleted; name the replacement the same way |

A value that isn't one of the four is a warning at its file and line: in `pd build`, and on the component's or
variant's **Diagnostics** tab as `STATUS_UNKNOWN`. The build still passes. An installed package's files are not
checked.

```
[pd build]   note: warning: src/patterns/atoms/chip/chip.md:3: status: "beta" is not a status Pattern Dump knows: use draft, stable, deprecated or removed
```

A Pattern Lab `.md` with `state:` and no `status:` keeps its state: `inprogress` and `inreview` read as `draft`,
`complete` as `stable`.

On a site's component pages only a status the `.md` sets is shown. A component without one shows no status and
isn't a draft there: the starter's "Show drafts" filter, unchecked at first, hides only components whose `.md` says
`status: draft`. The workbench shows no status for it either. Its API (`/api/tree`, a component's detail, a folder's
overview) still says `status: "draft"` for it, and `statusSet: false` says the `.md` sets none; a value Pattern Dump
doesn't know counts as none.

Raw HTML in Markdown is escaped, and only `http(s)`, `mailto`, `tel`, `pattern:` and relative links are allowed. A
relative link starts with `.`, `#` or `/` (`./guide/`, `#usage`, `/atoms/button/`); `[x](sibling.md)` is not a link
and stays text.

Besides the usual Markdown, docs can hold definition lists: a term on its own line, then each definition on a line
starting with `:` and a space. They render as plain `<dl>`, `<dt>` and `<dd>`; the site guide shows the syntax
and the HTML in full.

### Documentation for component pages

A component page (`site.kiosk`, see [Site](storefront.md#component-pages)) shows the hand-written part of
the component's `.md`: the lead paragraph says what the component is, and up to five sections under fixed headings say
how to use it. Everything else on the page (the variants, the anatomy, the classes, the data, what it is built from)
comes from the code, so the `.md` never repeats it.

```md
---
title: Facepile
status: stable
---

A row of people, each shown by their avatar with presence.

## When to use

- To show who belongs to something, in less space than a list of names.

## When not to use

- When the reader has to pick one person: use a list of personas.

## Do

- Keep one size within a facepile.

## Don't

- Mix sizes in one row.

## Accessibility

- Each avatar carries the person's name as its text alternative.
```

The headings are matched without case, and each is optional. A page without the lead, "When to use", or "Do" and
"Don't" shows a notice of what is missing, and `pd build` warns once, naming the pages. A section under any other
`##` heading is shown after the model's sections, and named in a note. A variant's own `.md` holds one or two sentences
about it, shown beside its example; `description:` is optional, for the overview and the page's description, and falls back to
the lead's first sentence, as plain text: without Markdown and without source paths.

Don't write facts the code already holds (the classes, the structure, the data, the variants), or values the CSS
decides (colours, sizes): they drift from the code, and the page shows them from the code anyway.

### Live examples and source in docs

Fenced blocks with these languages are replaced when the docs render. Name the component on the fence
line or on the first line inside it:

| Fence | Renders |
|---|---|
| ` ```pattern atoms/button~secondary ` | The live component (styled by the workbench) |
| ` ```src-template atoms/button ` | Its Handlebars source |
| ` ```src-data atoms/button~secondary ` | Its data; for a variant, merged with the base |
| ` ```src-html atoms/button ` | Its rendered HTML |

### Code blocks

Any other fence is syntax-highlighted when its language is one of `handlebars` (`hbs`), `html`, `css`, `scss`,
`json`, `javascript` (`js`), `typescript` (`ts`), `markdown` (`md`), shell code as `bash`, `sh`, `shell` or `zsh`,
and a prompt with its output as `console` or `shell-session`. Any other language, `text` included, is a plain
block. Every code block is written the same way wherever its markdown is (a component's docs, a site page, the
content of a component placed on a page), a fence and an indented block alike: highlighted where its language is one
of these, focusable (`tabindex="0"`), so a block that scrolls sideways can be scrolled from the keyboard, and with a
header row that holds its label and the copy button. Style it with `overflow-x: auto` rather than wrapping its lines.
Each token's class names its kind (`pd-code-keyword`), coloured by a custom property a site can set from its own
tokens (`--pd-code-keyword`, see [Code colours](storefront.md#code-colours)).

A fence can give its block a title after the language, `title="…"`:

````md
```html title="Button component"
<button class="button">Save</button>
```
````

The label shows the language's name, then the title: "HTML · Button component". Without a title it is the language
alone, "HTML"; without either it is empty, and the header row stays. A file name is a title too
(`title="button.hbs"` shows "Handlebars · button.hbs"). The names:

| Fence | Label |
|---|---|
| `html`, `css`, `scss`, `json`, `yaml` | HTML, CSS, SCSS, JSON, YAML |
| `js`, `javascript` · `ts`, `typescript` | JavaScript · TypeScript |
| `bash`, `sh`, `shell`, `zsh` | Shell |
| `md`, `markdown` · `hbs`, `handlebars` | Markdown · Handlebars |
| any other | its name in capitals: `toml` is TOML |

The title is text: quotes and angle brackets show as written. Write a `"` inside it as `\"`, or quote the title with
`'…'`; a title of one word needs no quotes (`title=button.hbs`). The label is the block's caption, so a screen reader
names the block by it: "HTML Button component".

The copy button copies the block's code as written. On a site page it is added by a small script of the page's own,
and only where the browser can copy: with scripting off, or without a clipboard, the page has no button at all, so a
skin's CSS can't show one that does nothing; the header row stays. Every copy button, the workbench's too, shows
"Copied" for a moment and says it in a status region for screen readers, while its name ("Copy source") stays.

Link to another component with a `pattern:` link, which becomes an in-app link: `[the button](pattern:atoms/button)`
or `[secondary](pattern:atoms/button~secondary)`. A link to a component that doesn't exist is marked as
unresolved.

### For the workbench only

A part of a `.md` between `<!-- pd:workbench -->` and `<!-- /pd:workbench -->` is shown in the workbench only.
Use it for notes a site's readers don't need: where a file is, what the X-ray shows, a live example of each variant.

```markdown
Starts an action.

<!-- pd:workbench -->
Open the variants below in the workbench to compare their states.
<!-- /pd:workbench -->
```

- The workbench's Docs tab shows the part, without the markers.
- The site never shows it: not on a page or a component page, not in search, `llms.txt` or a description.
- Each marker is a line of its own, indented three spaces at most. Inside a line, or in code (a fence, or an
  indented code block), it is text.
- A line that holds only a marker but sits in a list item or a quote, or right under a paragraph's line, is a
  problem: the site would show it as text. So is a marker after a code fence that is never closed.
- A part stands between blocks: around a table, a list or a code block, not inside one.
- The same holds in a site page, a component's `.md`, a variant's `.md` and a folder's `index.md`.

A marker without its pair, or a part opened inside another, stops `pd build`, with or without a site. `pd dev` shows a
site page's on the page, a component's or a variant's on its Diagnostics tab as `WORKBENCH_MARKER`, and a folder
`index.md`'s in the terminal and on the folder's overview. Each message names the file and line:

```
index.md:7: <!-- pd:workbench --> opens a workbench-only part that is never closed: add <!-- /pd:workbench --> where it ends
src/patterns/atoms/button/button.md:8: <!-- /pd:workbench --> closes a workbench-only part, but none is open: add <!-- pd:workbench --> where the part starts, or remove this line
index.md:7: <!-- pd:workbench --> opens a workbench-only part inside the one opened at line 5: close that one with <!-- /pd:workbench --> first
```

## Folders: `index.md`

A folder's `index.md` gives it a title, a description on its folder page, and controls its children:

```md
---
title: Atoms
preview: centered
order: [button, ..., badge]
---

The smallest building blocks.
```

| Key | Effect |
|---|---|
| `title` | Folder name in the Nav Rail (default: the folder name, capitalised) |
| `order` | A list of child names, or the folder's own number among its siblings |
| `visibility` | `private` hides the folder and everything in it, like a private component |
| `overview` | `false` turns off this folder's gallery page |
| `kiosk` | `true` gives every component beneath the folder a component page; a component's own `kiosk: false` opts it out |
| `preview` | Default preview layout for components in this folder (top-level folders only) |

`src/patterns/index.md` orders the top-level folders.

The text below the front matter is for the people reading your style guide: it is what they see above the folder's
gallery, so say what belongs in the folder. The front matter sets how the workbench shows it. Without `shell.start`,
the workbench root shows the text of `src/patterns/index.md` as the style guide's introduction, then each top-level
folder with its own text.

### Order

Siblings in the Nav Rail and in folder galleries are sorted by:

1. **Their own number.** `order: <number>` in a component's `.md` or a folder's `index.md`. Without one,
   the number is `0`. Lower comes first, so `order: -10` moves an entry before every unnumbered sibling
   and `order: 10` after them.
2. **The parent's list,** for entries with the same number. `order: [atoms, molecules, ..., pages]` puts
   named children in that order. `...` stands for every child the list doesn't name, so a folder you add
   later needs no edit to the list. Without `...`, unnamed children come after the named ones.
3. **The alphabet,** with numbers compared numerically (`item2` before `item10`).

### Folder pages

Every folder with at least one public component gets a gallery page showing its components, in tree
order, with the text of its `index.md` above them. Set `overview: false` in a folder's `index.md` to turn
its page off, or `overviews: false` in the config to turn them all off.

### Preview layout

- **`centered`**: the preview frame is as wide as the component's content and centred in the Stage,
  and as tall as the content. The page itself is not changed to get there, so a component that fills
  its container (a full-width input, a progress bar) shows at full width, as it would on a page. A
  component whose height comes from the viewport (`height: 100vh`, a percentage chain) cannot be
  fitted (its height would follow the frame's), so the frame keeps its last steady height and the
  content scrolls inside it; the Console says when that happens.
- **`full`**: the component fills the Stage, for pages and layouts.

Components in `pages/`, `templates/` and `layouts/` default to `full`, everything else to `centered`. The
folder's number does not matter, so `05-pages` counts as `pages`. Each of these overrides the one before it:

1. the folder default above;
2. `preview:` in a top-level folder's `index.md`, for every component in it;
3. `"x-pd-preview": "full"` or `"centered"` at the top of the component's schema, the mode stored with the
   component, so it travels with it in a package. Any other value is a problem on the component and is
   ignored;
4. `preview:` in the component's own `.md`.

The **Full height** button in the Nav Rail's viewport controls flips the preview of the component on the
Stage, for this view only. It is on when the frame fills the Stage. Turned off, a full component is as
tall as its content and keeps the full width; turned on, any component fills the Stage. The choice is in
the address as `?layout=full` or `?layout=centered`, so a link shows the same view, and it is dropped when
you open another component. Nothing is saved.

**A dialog shows only when its data opens it.** A `<dialog>` without `open` isn't drawn, so a preview whose markup is
closed dialogs alone is an empty frame. Pattern Dump never opens it (the preview is the component as it is); it says so
as `CLOSED_DIALOG` on the Diagnostics tab, and under the example on a component page. Give the data an open state
(`{{#if open}} open{{/if}}` on the `<dialog>`), in a variant of its own if the closed one should stay.

## Styles

Styles live in a separate SCSS tree that mirrors the patterns: `src/styles/atoms/button.scss` holds the
styles for `atoms/button`. Every `.scss` file not starting with `_` is compiled, unless the config names
specific entry files.

Folder numbers (`00-atoms`, `01-molecules`) don't have to match between the two trees:
`styles/00-atoms/_badge.scss`, `styles/atoms/_badge.scss` and `styles/01-atoms/_badge.scss` all style the
component `00-atoms/badge` or `atoms/badge`. An exact path match wins. A file that matches two
components by name alone, such as `atoms/_badge.scss` next to both `00-atoms/badge` and
`01-atoms/badge`, belongs to neither: its rules go into the base layer.

- **Which component owns a class** is worked out from the compiled CSS, through source maps. Each
  preview links only the CSS of the component and the components it uses.
- **A class belongs to the rule that defines it:** a rule whose selector is the class on its own
  (`.card`, `.card:hover`, `.card.is-active`). A rule that restyles it in context (`.tile .card`)
  only mentions it, so a project override of a package class never takes the class away from the
  package component, and that component's CSS is still linked wherever the class is used.
- **Shared rules** with no single owner (resets, document defaults, `@font-face`) go in the base layer,
  turned on by `documentBase` in the config and linked beneath every preview. A file or folder listed
  there always goes into it, even one that belongs to a component; `"."` makes every stylesheet
  global ([configuration.md](configuration.md#documentbase)).
- **Share code between components** through `@use` modules (tokens, mixins), not by importing another
  component's stylesheet.
- **Load an installed package by name:** `@use '@scope/pkg/sass/tokens'` is found in the `node_modules`
  folders from the stylesheet upward, as in Node, and `@use 'pkg:@scope/pkg'` uses the package's own
  Sass entry. No `SASS_PATH` or load-path setting is needed.
- A template that uses a class owned by another component, without including that component,
  **borrows** it: the owner's stylesheet is linked too, so the class is styled. It shows up in
  **Relationships** as a borrowed class, and as an info on the component's **Diagnostics** tab
  (`STYLE_BORROWED`), one per owner. A design system can borrow on purpose; when two components merely use
  the same class name for different things, rename one. `pd build` counts the borrowed stylesheets in its
  summary, and a website page that renders a borrower warns (see
  [Site](storefront.md#a-pages-stylesheets)).

Theme values belong in themes, see [themes.md](themes.md).

### Custom properties

Pattern Dump reads which custom properties each component uses from the compiled CSS, so a `var()` that a mixin
or a Sass variable writes counts for the rule that includes it. A use belongs to the class the rule styles, and
the component is the one whose template writes that class. A rule such as `.tile .card` uses a property only
inside another class: that is a use in context, kept apart from the card's own uses. Every stylesheet and every
theme that declares a property (`--x: …` or `@property --x`) is recorded too. The project graph holds all of this
(`pd graph --json`, and `graph.json` in a build) as `property` nodes, `uses-property` edges from a class (from the
stylesheet, for a rule with no class) and `declares` edges from a stylesheet. A theme is a stylesheet with the
source `theme`. Values are not in the graph: they change with every theme, and the compiled theme has them.

A `var()` with a fallback, such as `var(--hoo-dlg-width, 30rem)`, makes the property optional with a default: it is
the component's API, and nothing has to declare it. The graph keeps the fallback as written on the `uses-property`
edge (`"fallback": "30rem"`). It is the literal text, not a computed value. When one rule reads the property without
a fallback, the edge has none.

A property a component reads without a fallback, that no stylesheet or theme declares, is a warning on the
component's **Diagnostics** tab, one per property:

```text
var(<property>) in <selectors> has no fallback and reads a custom property that no stylesheet or theme declares: give it a fallback (var(<property>, ...)), declare it in a theme or stylesheet, or, if a script or the site that uses the design system sets it, list it in styles.allowProperties
```

`<property>` is the name, `<selectors>` the rules that read it without a fallback. A property a script sets, or the
site that uses the design system, belongs in `styles.allowProperties`
([configuration.md](configuration.md#styles)), and the warning goes away. `pd audit` lists the same warnings beside
its findings, with their own total ([cli.md](cli.md#pd-audit)).

A `style` attribute in a template sets custom properties only: `style="--hoo-dlg-width: 75vw"` is the component's
API, and it declares the property for the rules that read it. A `style` attribute that sets anything else, such as
`style="width: 300px"`, is a warning (`INLINE_STYLE`) at the attribute, one per attribute:

```text
the style attribute sets <declarations>, which isn't a custom property: in a template, an inline style is the component's API and sets custom properties only (style="--name: value", read by its stylesheet); move the rest into the stylesheet
```

`<declarations>` are the ones that aren't custom properties, as written; with several, the message says "aren't
custom properties". A value a Handlebars expression writes keeps its property's name (`width: {{w}}px` warns), and an
attribute an expression writes whole (`style="{{styles}}"`) is left alone.

### Design tokens

A design token is a custom property that the base layer or a theme declares on `:root` or `html`, whatever its
name; a theme's own selector, `[data-theme="<name>"]`, counts too. Pattern Dump reads each token's value from the
compiled CSS in every theme, the way a current browser does: `light-dark()` and a `prefers-color-scheme: dark`
media query give the dark value, a declaration inside `@supports` wins over its fallback, a theme's declaration wins
over the base layer's, and `var()` is followed. A value it can't resolve, such as a `var()` to a name nothing
declares, is reported with the reason, never guessed. CSS stays the source of every value.

What CSS can't say, when to use a token, goes in a DTCG file (the Design Tokens Community Group format) beside the
styles: `design.tokens.json` in `styles.dir`, or the file `styles.tokens` names. A token's path joined with `-` is
its custom property, so `color.border` describes `--color-border`; `$extensions["design.pattern-dump"].property`
names another. Pattern Dump reads `$description`, `$type` (a group's applies to its tokens), `$deprecated` and,
when there is one, `$value`:

```json
{
  "color": {
    "$type": "color",
    "border": {
      "$description": "Borders of controls: 3:1 against the surface."
    }
  },
  "spacing": {
    "medium": {
      "$description": "The default gap.",
      "$extensions": {
        "design.pattern-dump": {
          "property": "--space-m"
        }
      }
    }
  }
}
```

The workbench lists every token under **Tokens** in the Nav Rail: a table per group with its value in each theme,
a swatch or sample beside the value, the description and the components that read it. The Inspector's **Tokens**
tab lists the tokens the open component reads. Both read the tokens again when a DTCG file, the base layer or a
theme is saved. The MCP tool `tokens` answers the same, with filters, and `/api/tokens` is the same JSON
(`api/tokens.json` in a build). A pattern package's tokens are listed with the package named.

`pd audit` and the Audit tab list the project's own tokens' findings beside the defects, as warnings that are never
in the defect count. A package's findings are its own audit's.

`TOKEN_UNDESCRIBED`
: A token the DTCG file doesn't describe. Without a DTCG file there is one note instead, not a finding per token:
  `<n> tokens have no description; describe them in <file>`.

`TOKEN_VALUE_MISMATCH`
: An entry whose `$value` differs from the CSS value in the default theme. The CSS wins.

`TOKEN_UNDECLARED`
: An entry that no token matches: the file describes a custom property that no base layer or theme declares on
  `:root`.

### What a preview contains

Every preview is a complete HTML document built by the server, in this order:

![A preview document: in the head the base layer, asset stylesheets, theme stylesheets and component CSS; in the body inlined SVG symbol sets, the rendered markup and module scripts](preview-composition.svg)

The markup sits directly in `<body>`, with no wrapper around it. The workbench never adds anything to
the document, so what you see in the Stage is what your markup and CSS produce.

### Preview addresses

Every preview has one address, the same in `pd dev` and in a built site:

| Preview | Address | File in the build |
|---|---|---|
| A component | `/preview/<id>/` | `preview/<id>/index.html` |
| A variant | `/preview/<id>~<variant>/` | `preview/<id>~<variant>/index.html` |

`<id>` is the component's folder path, such as `atoms/chip`, and `<variant>` the part of the variant's file name
after `~`: `/preview/atoms/chip~danger/`. A static host serves each built preview as its folder's `index.html`, with no
rewrite rule. The document's `<body>` carries the same id in `data-component-id`. Previews sit under the base path
when the site has one.

An address takes these parameters:

`theme=<name>`
: In `pd dev`, the preview renders with that theme; a name the project has no theme for gives the default theme. A
  built preview always shows the default theme for now.

`scheme=light` or `scheme=dark`
: Reserved, with no effect yet. It will set the document's `color-scheme`, so designs written with `light-dark()`
  follow it; a design written with `@media (prefers-color-scheme)` on a preview opened on its own follows the
  browser's setting instead.

A parameter Pattern Dump doesn't know is ignored, in `pd dev` and on a built file.

## Behaviour scripts

A script is a TypeScript module in the scripts folder (`scriptsDir`), for example
`src/scripts/search-field.ts`. A component loads it by naming it in its `.md`:

```md
---
title: Search field
requireScript: search-field
---
```

`requireScript: [search-field]` works too.

For several scripts, repeat the line (`requireScript: a` and `requireScript: b` on separate lines);
they load in that order.

- Every preview that shows the component loads the script, including previews of components that
  include it. Each script loads once, as a module, after the markup.
- `pd dev` compiles scripts with esbuild on request and reloads the preview when one changes. There is no
  build step while you work.
- To load a script into every preview, list it in the config: `globalScripts: ["<id>"]`. A full URL
  there loads an external script.
- Scripts are TypeScript: an id resolves as `<scriptsDir>/<id>.ts` and nothing else, so a `.js` file
  of the same name does not satisfy it. `pd dev` names every id that cannot resolve at startup, and
  the script's URL answers 404 saying which file it expected and where.

### Classic scripts

A script written for a classic page, such as one from Pattern Lab or a vendored library, can break as a module: it
runs in strict mode (`for (i = 0; …)` without a declaration throws), and its top-level `var`s and functions aren't on
`window`. Load such a script as a classic script instead:

```md
---
title: Menu
requireScript:
  menu-data: module
  legacy-menu: classic
---
```

```ts
globalScripts: ["dialog", { src: "legacy-nav", classic: true }],
```

- A classic script is written as `<script defer src>`. Modules are deferred too, so modules and classic scripts run
  in the order they are listed, after the markup.
- An id from the scripts folder is transpiled from TypeScript and not bundled, so it can't `import` anything; its
  top-level names are on `window`, as on a classic page. A full URL is loaded as it is.
- A pattern package can do the same in its manifest's `globalScripts`.
- Classic scripts are deferred: an inline `<script>` in a template runs before them, so it can't use their globals
  while the page loads. Run such code from one of the scripts, or after `DOMContentLoaded`.
- A classic script is never strict, whatever the project's `tsconfig.json` says (`strict`, `alwaysStrict`), and one
  that imports or exports is an error naming its file.

The starter's `tsconfig.json` covers `src/scripts` for your editor and two scripts:

```bash
npm run typecheck      # tsc --noEmit
npm run build:scripts  # tsc → lib/scripts/*.js and *.d.ts
```

To let another package in your repository import the compiled scripts, export them from
`package.json`:

```json
"files": ["lib/scripts"],
"exports": { "./package.json": "./package.json", "./scripts/*": "./lib/scripts/*" }
```

## Assets

Files in the assets folder are served at `/assets/`, with the path mirroring the folder:
`assets/images/logo.svg` is `/assets/images/logo.svg`. Use that path in templates and CSS. With several
asset folders, each is served under its folder name (`/assets/images/…`, `/assets/fonts/…`).

A reference that starts with an asset folder's own name also works, as PatternLab projects write it: with an asset
folder named `images` (`assets.dir: ["./images"]`), `/images/logo.svg` and `../../images/logo.svg` are rewritten to
`/assets/images/logo.svg`, in templates and in `url()` in your styles and themes. A folder inside an asset folder
(`assets/images/`) is not rewritten that way: write `/assets/images/logo.svg`. Stylesheets listed in `assets.css` are
served as they are.

A path to a file that doesn't exist returns 404, so a broken image, font or `url()` shows up as a failed
request in the browser's network panel.

`assets.css` in the config lists stylesheets to link into every preview, before the component styles:
paths relative to the assets folder, or full URLs, for example a web-font stylesheet:

```ts
assets: {
  dir: "./assets",
  css: ["https://fonts.googleapis.com/css2?family=Arimo&display=swap", "css/site.css"],
},
```

### SVG

- **Inline** SVG in the template when it should follow `currentColor` and theme values.
- **Reference** a file with `<img src="/assets/…">` or `background-image` for static graphics.
- **Inline a symbol set** for themeable icons: `requireAssets: icons` in the component's frontmatter inlines
  `icons.svg` (or `images/icons.svg`), hidden, at the top of the preview. It is looked up in every asset folder in
  turn, yours before packages', and the first that has it wins. Use a symbol with
  `<svg><use href="#icon-name"/></svg>`. The set is inlined once per preview, including for components
  that include this one, and on every site page that shows the component (see the site guide). A symbol used
  from the same document inherits `currentColor` and the theme's custom properties; one referenced from an external
  file does not reliably.
- **Symbol images** (`![Alt](#name)`, one SVG per symbol in `assets/symbols/`) are for site pages (see the
  site guide). In a component's docs they show an error until a later release.
