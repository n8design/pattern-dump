# Fixture: tokens

Design tokens as data (tokens.spec.ts). The base layer declares tokens on `:root`, light and dark (`light-dark()`, a
`@media (prefers-color-scheme: dark)` redeclaration), one that `@supports` overrides, a `var()` chain, two tokens a
Sass loop writes from one line, and one that can't be resolved (`--color-ghost`). A base rule of no class, `body` in `base/_document.scss`, reads
`--font-body`. There are three themes: dark
redeclares a token, and system declares one of its own on `:root` and overrides one only for dark.

`design/described.tokens.json` describes all but one token, with a type, a deprecation, a property-name override, a
`$value` that is the CSS's fallback, one that differs from the CSS, and an entry nothing declares. The default place,
`src/styles/design.tokens.json`, has no file: the spec reads the project both ways.
