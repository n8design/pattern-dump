# Pattern Dump: Design Palette (canonical source of truth)

This file is the **single point of truth** for the shell's design-language colors, in light and dark.
Every shell color anchor is defined here, with its hex, OKLCH, role, and basis. The token layer (`_root.scss` / `_palette.scss`) transcribes these; it
does not invent values. If a color is not here, it is not a shell anchor.

---

## The system: two temperatures

The shell runs on two temperature families with non-overlapping jobs:

- **Cool** (hue ~245–248): structure and text. Surface, ink, the border ladder.
  This is the Braun/Rams plane: the flat field and the Slate Blue ink belong to
  the same cool family, which is why text sits _in_ the plane rather than on it.
- **Warm**: signal and warm structure. One loud accent (the live signal) and one
  quiet structural warm (the sand hairline). Both descend from warm lineages:
  Mirror's Edge Catalyst red for the signal, Braun orange for the structure.

Discipline: **the accent is the sole live color, and it carries state, not
decoration.** Inert is neutral; active/selected/acquired is the accent. This is
Catalyst's own grammar (gray = locked/available, red = purchased/active) and it
is the rule, not a guideline.

---

## Two schemes: the frame follows the system, the previews don't

The workbench frame (Nav Rail, Inspector, dock, Console) follows the system setting: `:root` has
`color-scheme: light dark`, and every colour token is `light-dark(<light>, <dark>)`. The previews don't: the Stage's
preview frame, the gallery tiles, the full-page dialog's frame and the Docs tab's live examples take
`--pd-preview-scheme` (`light`),
because they show the design system's own themes. So in dark, the Stage is dark around a preview that keeps its own
look (Stefan, 2026-12-01). A later colour-scheme switcher for previews changes only `--pd-preview-scheme`.

Every ratio below is WCAG 2 contrast against `--pd-surface` of the same scheme, measured with alpha composited onto
the ground, written as light / dark. Gates: 4.5:1 for text, 3:1 for control edges, focus/active outlines and status
edges. Decorative separators carry no gate: they stay as quiet as the light hairlines were. The E2E spec
`apps/dev-ui/e2e/dark-mode.spec.ts` checks the gated pairs as painted, in both schemes.

| Token | Light | Dark | Ratio (light / dark) | Gate |
| --- | --- | --- | --- | --- |
| `--pd-surface` | `#F4F7FA` | `oklch(22% 0.012 248)` | ground | |
| `--pd-ink` | `#3B4B59` | `oklch(89% 0.018 245)` | 8.36 / 12.47 | text |
| `--pd-ink-muted` | ink at 80% | ink at 80% | 4.91 / 8.37 | text |
| `--pd-link` | `oklch(53% 0.14 255)` | `oklch(76% 0.12 255)` | 4.95 / 8.06 | text |
| `--pd-link-hover` (new) | link + black 20% | link + white 20% | 7.78 / 9.53 | text |
| `--pd-accent` | `var(--pd-brand)` | `oklch(from var(--pd-brand) 66% c h)` | 5.35 / 5.03 | text |
| `--pd-accent-ink` on the accent | `white` | `var(--pd-surface)` | 5.76 / 5.03 | text |
| `--pd-warning` | `oklch(72% 0.16 65)` | the same | 2.39 / 6.72 | marks only, never text |
| `--pd-border-control` (new) | `oklch(64% 0.018 242.5)` | `oklch(51% 0.012 245)` | 3.12 / 3.02 | control edge |
| `--pd-border-active` | `oklch(61% 0.018 242.5)` | `oklch(60% 0.012 245)` | 3.51 / 4.39 | focus, active, drag |
| `--pd-focus` (new) | `oklch(47.4% 0.074 233)` (`#2a637f`) | `oklch(60.8% 0.1 227)` (`#318eb1`) | 6.12 / 4.65 | every focus ring |
| `--pd-border-rest` | `#D4DAE0` | `oklch(31% 0.012 245)` | 1.31 / 1.32 | decorative |
| `--pd-warm-sand` (`--pd-divider`) | `#E0CCC5` | `oklch(33.5% 0.025 40)` | 1.43 / 1.43 | decorative |
| `--pd-ink-overlay` | ink at 80% | the same | white on it ≥ 5.15 | sits over a preview |

**Which border token, where.** `--pd-border-rest` and `--pd-divider` are decorative: region edges, tab-strip
baselines, section rules, guide-lines, and the edges of the chip, badge and tag labels. `--pd-border-control` is the
edge of a control: the variant select, the dock's copy and "Run rendered checks" buttons, the CVD type buttons and
the CVD slider's track (a disabled track falls back to `--pd-border-rest`). `--pd-border-active` is focus and active
state: the Stage frame's focus outline, a region's `:focus-within` edge, the splitter drag bars and `--pd-mark`.
The old `--pd-border-hover` had no use and is gone.

The light values of `--pd-border-control` and `--pd-border-active` were raised to 3:1 in the dark pass (from
`#D4DAE0` and `#9AA5AE`, 1.31:1 and 2.33:1); every other light value is as it was.

## Cool family: structure + text

| Token                | Hex                                            | OKLCH (L C h)        | Role                   | Basis                                                                                                                                                                                                                                                                                                  |
| -------------------- | ---------------------------------------------- | -------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--pd-surface`       | `#F4F7FA`                                      | 97.5 · 0.005 · 247.9 | Plane / region fill    | Lightened from prior `#EEF1F4`, cool seam held (L raised, hue/chroma fixed)                                                                                                                                                                                                                            |
| `--pd-ink`           | `#3B4B59`                                      | 40.5 · 0.031 · 245.1 | Primary text           | Slate Blue: the one sourced original anchor                                                                                                                                                                                                                                                            |
| `--pd-ink-muted`     | `color-mix(in srgb, var(--pd-ink) 80%, transparent)` | derived              | Secondary text         | Ink-derived; fades text not element, follows any dark-mode ink swap. **80%**: at 70% muted text on surface is 3.81:1 (fails AA-normal); 80% clears it (~4.9:1) while staying visibly secondary vs the 8.36:1 primary. Backdrop-dependent (it's alpha): valid while muted text sits on `--pd-surface`.  |
| `--pd-ink-overlay`   | `color-mix(in srgb, #3B4B59 80%, transparent)` | derived              | Scrim (fullpage close) | Ink-derived at 80%: must be dark enough to keep white glyph legible over **arbitrary** preview content. 80% clears AA over the worst case (white backdrop: 5.15:1). 55% fails (2.79:1). Precompute `rgba(59,75,89,.8)` only if `color-mix` lints.                                                      |
| `--pd-border-rest`   | `#D4DAE0`                                      | 88.6 · 0.011 · 247.9 | Decorative hairline    | Existing cool ladder                                                                                                                                                                                                                                                                                   |
| `--pd-border-control`| `#838E96`                                      | 64 · 0.018 · 242.5   | Control edge           | The ladder's hue at 3:1 on the surface (3.12:1), added in the dark pass                                                                                                                                                                                                                                |
| `--pd-border-active` | `#7A858D`                                      | 61 · 0.018 · 242.5   | Focus, active, drag    | Was `#9AA5AE` (2.33:1); raised to 3.51:1 in the dark pass, firmer than the control edge                                                                                                                                                                                                                |
| `--pd-focus`         | `#2a637f` / dark `#318eb1`                     | 47.4 · 0.074 · 233 / 60.8 · 0.1 · 227 | Every keyboard focus ring | Stefan, 1.0: a hairline (0.0625rem) at a 0.125rem offset with a soft glow of itself at 30% outside it. 6.12 / 4.65:1 on the surface, 3.96:1 dark on the dock's code block. Never touches an ink fill (1.37 / 2.68:1 against the ink): the offset leaves a strip of the ground. Meets 3:1, not the AAA focus-appearance area (accepted). |

Cool = region boundaries + text. Never carries signal.

---

## Warm family: signal + warm structure

| Token             | Hex       | OKLCH (L C h)       | Role                                       | Basis                                                                                                                                                     |
| ----------------- | --------- | ------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--pd-accent`     | `#CD0B0B` | 53.6 · 0.216 · 28.7 | **Sole live accent: state only**           | Mirror's Edge Catalyst UI active-node red, sampled from the progression screen (the deeper UI red, not the brighter banner red: "does not scream error")  |
| `--pd-accent-ink` | `white`   | n/a                 | Text/glyph placed _on_ the accent          | White clears AA on `#CD0B0B` (5.76:1). Exists as a token so a themed brand color can flip it to dark (see Theming).                                       |
| `--pd-warning`    | `#E78C08` | 72 · 0.16 · 65      | Warning signal: marks, never text          | About 2.4:1 on the surface, so it is never a text colour. A Console warning (`p[data-level="warn"]`) keeps the ink and gets a 3px left border in it; the word "Warning:" leading the line carries the meaning. CVD-separable from the accent by luminance. |
| `--pd-warm-sand`  | `#E0CCC5` | 86 · 0.025 · ~40    | Internal divider hairline (warm structure) | Braun orange desaturated: orange's lineage living quietly in the structure rather than as a second signal                                                 |

### Accent contrast (sampled value, on the new surface)

| Pair                   | Ratio  | Gate |
| ---------------------- | ------ | ---- |
| `#CD0B0B` on `#F4F7FA` | 5.35:1 | AA ✓ |
| white on `#CD0B0B`     | 5.76:1 | AA ✓ |

The accent is **text-safe at this value**. A red node may hold a white glyph; a
red button may hold a white label. (The brighter Catalyst banner red `#E40909`,
L57.9, is recorded here as the accent's hot sibling/origin, _not_ a token. Do not
introduce it as a second accent; if a louder emphasis is ever needed it is a
lightness lift of `--pd-accent`, kept on one swap point.)

### Warm-sand origin

`--pd-warm-sand` descends from Braun orange `#E8530E` (L63.7 C0.196 h39.7) by
dropping chroma to ~0.025 and raising L to 86. Braun orange itself is **not** a
token: defining it at full chroma would invite a second loud color and break
sole-accent. Its lineage is present only as the desaturated sand. On-surface
contrast 1.43:1, a hairline a touch firmer than the cool `--pd-border-rest`
(1.31:1), so warm internal division reads marginally stronger than cool region
edges. Intended.

---

## Theming architecture: the single-accent swap point

Sole-accent-as-state means the entire shell has **one live color**, so company /
tenant brand theming is a one-token override, not a coordination problem. This is
the structural payoff of the discipline and the hook the rail brand-theme-switcher
builds on.

Default ("house" theme) is the Catalyst red above. A brand theme overrides the
accent and its on-accent ink only:

```
:root {
  --pd-brand: #CD0B0B;          /* house default; a brand theme sets this */
  --pd-accent: light-dark(var(--pd-brand), oklch(from var(--pd-brand) 66% c h));
  --pd-accent-ink: light-dark(white, var(--pd-surface));
                                /* brand theme flips to a dark ink if its
                                   brand color is light (e.g. a yellow brand) */
}
```

In dark, the accent is the brand at 66% OKLCH lightness, its chroma and hue kept, so a brand theme still sets one
token for both schemes. The two requirements below hold in each scheme.

Everything that means "active/selected/acquired" resolves through `--pd-accent`,
so one override re-themes the shell. Two hard requirements for any brand override,
because an arbitrary brand color is not guaranteed legible:

1. **`--pd-accent` on `--pd-surface` must clear AA (≥4.5:1)** for the accent to
   carry small UI text/glyphs; ≥3:1 if used only as a non-text state fill.
2. **`--pd-accent-ink` on `--pd-accent` must clear AA.** Light brand colors flip
   this token to a dark ink; dark brand colors keep white.

The brand-theme switcher must verify both on the rendered DOM before accepting a
theme. A brand color that fails contrast is rejected or auto-adjusted, never
shipped silently. (Same verify-on-rendered-DOM gate as everything else.)

---

## Token definitions

`apps/dev-ui/src/styles/base/_root.scss` transcribes the table above; its comments carry the ratios.
`apps/dev-ui/src/styles/root-tokens.spec.ts` holds the light values and fails on a token that has the same value
in both schemes (a stub).

---

## Invariants

- **One live accent. It carries state.** Inert/locked/available = neutral;
  active/acquired = `--pd-accent`. Never use the accent for everyday
  wayfinding or as a structural divider: gray is the absence of signal.
- **The chosen one of a set of choices carries the selected mark, not a colour.**
  See "The selected mark" below.
- **Cool carries structure + text; warm carries signal + warm hairline.** No
  crossover (no cool signal, no warm region edge).
- **Braun orange is not a token.** It exists only as the documented origin of
  `--pd-warm-sand`. Do not add a full-chroma orange.
- **The accent is the only theming override point.** Brand themes set `--pd-brand`
  (+ `--pd-accent-ink` if needed); nothing else.
- **Any themed accent re-verifies contrast on the rendered DOM** against the two
  gates above before it ships.

---

## The selected mark

The chosen one of a set of choices (a theme chip, a colour-vision type; the viewport cluster follows in a later
change and still uses the accent) is marked one way across the workbench (Stefan, 2026-12-02): an edge of
`--pd-selected-edge` (0.125rem) in `currentcolor`. A cue that isn't colour, so the state reads in both schemes and
through the colour-vision simulation. The label keeps its weight, so choosing moves nothing. The ones not chosen
look like any workbench control: full ink, the `--pd-border-control` edge, no opacity.

- **Where:** the `selected-mark` mixin (`apps/dev-ui/src/styles/abstracts/_mixins.scss`), included in the selected
  state's rule. It needs a thin border at rest (the control's edge, or transparent) and keeps the box's size.
- **In forced colours** box-shadow is dropped, so the mixin draws the edge as an inside outline in `canvastext`.

---

## Font weights

Every weight in the workbench is a token (Stefan, 1.0); no literal `font-weight` is left in its styles, and a unit test
(`root-tokens.spec.ts`) keeps it so. Dark text reads heavier on a dark ground, so the steps above regular are a little
lighter in dark:

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--pd-font-weight-regular` | 400 | 400 | body text, the reset of a bold label |
| `--pd-font-weight-medium` | 500 | 450 | the tree's section heads, the ABC chips |
| `--pd-font-weight-semibold` | 600 | 550 | headings and labels: the rail's group headings, the Inspector's section and sub-section headings, Audit's headline and tags |
| `--pd-font-weight-bold` | 700 | 650 | the selected tab, the current folder link, the brand title, the variant label |

The dark values apply under an explicit Dark choice (`:root[data-pd-scheme="dark"]`) and under a dark system unless
Light is chosen (`@media (prefers-color-scheme: dark) { :root:not([data-pd-scheme="light"]) }`). **450, 550 and 650
need a variable system font** (SF on macOS, Segoe UI Variable on Windows 11); elsewhere CSS font matching rounds them
to the nearest face. Regular stays 400 in both schemes: lighter would thin the body text.

## Status / deferred

- **Unblocks FOUNDATION-B**: warm-sand and accent now have sourced anchors, so
  the previously-blocked tokens can be defined. FOUNDATION-A (ink, surface,
  ink-muted, ink-overlay, fullpage tokenize, all already sourced) can proceed in
  parallel and does not wait on this.
- **Divider → warm-sand wiring** remains a FOUNDATION-B decision (blast radius:
  10 separators + 6 control borders; the token should feed the 10 separator lines
  only: control box-borders are a separate styling choice).
- **Dark-mode values**: in place (2026-12-01), see "Two schemes" above.
- **OKLCH ramp** (tonal ink step, ladder extension): deferred to the ramp pass.
- **Exact accent value**: `#CD0B0B` is sampled from the Catalyst progression
  screen. If a binary-extracted value is pulled later it is a one-line swap of
  `--pd-brand`; the basis note updates accordingly.
