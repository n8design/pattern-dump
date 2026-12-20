// A Handlebars template read as HTML (its static classes, its tag skeleton): an expression written in a tag, between
// its attributes (`<td {{#if center}}class="align-center"{{/if}}>`), is set apart from them by a space on each side.
// HTML's tokenizer, which node-html-parser 9 follows, reads an attribute name up to whitespace, so without the space
// `center}}class` is one name and the class is lost. Inside a quoted value and in text nothing changes: there the
// expression is part of the value or of the text, as before.

/**
 * `hbs` with a space before and after each Handlebars expression that stands between a tag's attributes. A template
 * without `{{` comes back as it is, so rendered HTML passes through unchanged.
 */
export function separateTagExpressions(hbs: string): string {
  if (!hbs.includes("{{")) return hbs;
  let out = "";
  let i = 0;
  let inTag = false;
  let quote = "";
  while (i < hbs.length) {
    const c = hbs[i]!;
    if (quote) {
      // A quoted value ends at its quote; an expression in it stays as written.
      if (c === quote) quote = "";
      out += c;
      i++;
    } else if (!inTag) {
      // A start or end tag begins at `<` and a letter or `/`.
      if (c === "<" && /[a-zA-Z/]/.test(hbs[i + 1] ?? "")) inTag = true;
      out += c;
      i++;
    } else if (c === "{" && hbs[i + 1] === "{") {
      // An expression in the tag, whole: up to its closing braces, quotes inside it (`{{#if (eq a "b")}}`) included.
      const triple = hbs[i + 2] === "{";
      const close = hbs.indexOf(triple ? "}}}" : "}}", i + 2);
      const end = close < 0 ? hbs.length : close + (triple ? 3 : 2);
      out += ` ${hbs.slice(i, end)} `;
      i = end;
    } else {
      if (c === ">") inTag = false;
      else if (c === '"' || c === "'") quote = c;
      out += c;
      i++;
    }
  }
  return out;
}
