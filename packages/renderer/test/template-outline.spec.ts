// A template's markup with its Handlebars as markers (templateOutline), which a component page's anatomy reads.
import { describe, expect, it } from "vitest";
import { templateOutline } from "../src/template-outline";

describe("templateOutline", () => {
  it("keeps tags, marks values, includes and blocks, and keeps a value inside a tag as a marker", () => {
    expect(templateOutline(`<div class="card card-{{modifier}}">{{title}}{{> atoms-button label=x }}{{#if a}}<b>a</b>{{else}}<i>b</i>{{/if}}</div>`))
      .toBe(`<div class="card card-⟦modifier⟧"><pd-value data-expr="title"></pd-value><pd-include data-handle="atoms-button"></pd-include>`
        + `<pd-block data-head="#if a"><b>a</b></pd-block><pd-block data-head="else (if a)"><i>b</i></pd-block></div>`);
  });

  it("marks a block inside a tag, a partial block with its content, and a quoted variant include", () => {
    expect(templateOutline(`<p class="x {{#if on}}x--on{{/if}}">{{#> partials-base}}<i>in</i>{{/partials-base}}{{> "atoms-badge~info" }}</p>`))
      .toBe(`<p class="x ⟦#if on⟧x--on⟦/if⟧"><pd-include data-handle="partials-base"></pd-include><pd-block data-head="inside partials-base"><i>in</i></pd-block>`
        + `<pd-include data-handle="atoms-badge~info"></pd-include></p>`);
  });

  it("has none for a template that doesn't parse", () => {
    expect(templateOutline(`{{#if a}}<b>`)).toBeNull();
  });
});
