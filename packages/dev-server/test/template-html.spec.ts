// A template read as HTML (#451): an expression between a tag's attributes is set apart from them, so an attribute
// written right after it (`<td {{#if x}}class="c"{{/if}}>`) is read by its own name; values and text are unchanged.
import { describe, expect, it } from "vitest";
import { separateTagExpressions } from "../src/template-html.js";
import { extractUsedClasses } from "../src/css-closure.js";
import { deriveSkeleton } from "../src/flattening.js";

describe("separateTagExpressions", () => {
  it("sets an expression between attributes apart, a block's tags and a triple-stash alike", () => {
    expect(separateTagExpressions(`<td {{#if x}}class="c"{{/if}}>a</td>`)).toBe(`<td  {{#if x}} class="c" {{/if}} >a</td>`);
    expect(separateTagExpressions(`<a {{{attrs}}}href="/">a</a>`)).toBe(`<a  {{{attrs}}} href="/">a</a>`);
  });

  it("keeps an expression with quotes or a > in it whole", () => {
    expect(separateTagExpressions(`<p {{#if (eq a "b>")}}class="c"{{/if}}>`)).toBe(`<p  {{#if (eq a "b>")}} class="c" {{/if}} >`);
  });

  it("leaves an expression in a quoted value or in text as written, and HTML without expressions as it is", () => {
    const inValue = `<div class="a {{#if b}}c{{/if}} d-{{e}}" title='{{t}}'>{{text}} and {{#if x}}<b>y</b>{{/if}}</div>`;
    expect(separateTagExpressions(inValue)).toBe(inValue);
    const html = `<!doctype html><p class="x">a > b</p>`;
    expect(separateTagExpressions(html)).toBe(html);
  });
});

describe("a template's classes with an expression between attributes", () => {
  it("reads a class written right after a block's tag, in a table and on its own", () => {
    expect(extractUsedClasses(`<table><tr><td {{#if center}}class="align-center"{{/if}}>{{v}}</td></tr></table>`)).toEqual(["align-center"]);
    expect(extractUsedClasses(`<div {{#if a}}class="x"{{else}}class="y"{{/if}} id="q"></div>`)).toEqual(["x"]);
    expect(extractUsedClasses(`<div class="b" {{#if x}}data-x="1"{{/if}}></div>`)).toEqual(["b"]);
  });

  it("finds it in the flattening skeleton's classes too", () => {
    expect(deriveSkeleton(`<td {{#if center}}class="align-center"{{/if}}>a</td>`).staticClasses).toEqual(["align-center"]);
  });
});
