# Fixture: tokens

Design tokens as data (tokens.spec.ts): base-layer tokens on `:root`, light and dark (`light-dark()`, a
`@media (prefers-color-scheme: dark)` redeclaration), one that `@supports` overrides, a `var()` chain, two tokens a Sass loop writes from one line, one that
can't be resolved (`--color-ghost`), three themes (light, dark, system) of which dark redeclares a token and system
declares one of its own on `:root`. `design/described.tokens.json` describes all but one token, with a type, a
deprecation, a property-name override, a `$value` that differs from the CSS and an entry nothing declares. The
default place, `src/styles/design.tokens.json`, has no file: the spec reads the project both ways.
