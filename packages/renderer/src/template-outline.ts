// A template's markup with its Handlebars read as markers, for the anatomy a component page shows (dev-server,
// storefront/kiosk/anatomy.ts): what the template writes, never what one render of it gives.
//
//   text and tags          as written
//   {{value}}, {{{value}}}  <pd-value data-expr="value"></pd-value> between tags; inside a tag, ⟦value⟧
//   {{> partial}}           <pd-include data-handle="partial"></pd-include>; inside a tag, ⟦> partial⟧
//   {{#if x}}…{{else}}…     <pd-block data-head="#if x">…</pd-block><pd-block data-head="else (if x)">…</pd-block>;
//                           inside a tag, ⟦#if x⟧…⟦else⟧…⟦/if⟧
//   {{#> partial}}…         a partial block: an include, then its block's markup as a block of its own
//
// So `class="hoo-button {{modifier}}"` keeps `{{modifier}}` as ⟦modifier⟧ in the attribute: a dynamic class, shown as
// such, never resolved. A template that doesn't parse has no outline (null).

import Handlebars from "handlebars";

type Node = { type: string } & Record<string, unknown>;

const exprText = (n: unknown): string => {
  const x = n as Node | undefined;
  if (!x) return "";
  if (x.type === "PathExpression") return String(x["original"]);
  if (x.type === "StringLiteral") return JSON.stringify(x["value"]);
  if (x.type === "NumberLiteral" || x.type === "BooleanLiteral") return String(x["value"]);
  if (x.type === "SubExpression") return `(${[exprText(x["path"]), ...((x["params"] as unknown[]) ?? []).map(exprText)].join(" ")})`;
  return String(x["original"] ?? x.type);
};
const call = (s: Node): string => [exprText(s["path"]), ...((s["params"] as unknown[]) ?? []).map(exprText)].join(" ").trim();
const partialName = (s: Node): string => {
  const name = s["name"] as Node;
  return String(name["original"] ?? name["value"] ?? "");
};
const attr = (v: string): string => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The template's markup with markers for what Handlebars writes (above), or null when it doesn't parse. */
export function templateOutline(template: string): string | null {
  let ast: Node;
  try { ast = Handlebars.parse(template) as unknown as Node; } catch { return null; }
  let out = "";
  // Inside a tag (an attribute, or between its name and its end): markers can't be elements there.
  const inTag = (): boolean => out.lastIndexOf("<") > out.lastIndexOf(">");
  const walk = (body: readonly Node[]): void => {
    for (const s of body) {
      if (s.type === "ContentStatement") out += String(s["value"]);
      else if (s.type === "MustacheStatement") {
        out += inTag() ? `⟦${call(s)}⟧` : `<pd-value data-expr="${attr(call(s))}"></pd-value>`;
      } else if (s.type === "PartialStatement") {
        out += inTag() ? `⟦> ${partialName(s)}⟧` : `<pd-include data-handle="${attr(partialName(s))}"></pd-include>`;
      } else if (s.type === "PartialBlockStatement") {
        const name = partialName(s);
        if (inTag()) { out += `⟦> ${name}⟧`; continue; }
        out += `<pd-include data-handle="${attr(name)}"></pd-include>`;
        const program = s["program"] as Node | undefined;
        if (program) { out += `<pd-block data-head="${attr(`inside ${name}`)}">`; walk(program["body"] as Node[]); out += `</pd-block>`; }
      } else if (s.type === "BlockStatement") {
        const head = call(s);
        const program = s["program"] as Node | undefined;
        const inverse = s["inverse"] as Node | undefined;
        if (inTag()) {
          out += `⟦#${head}⟧`;
          if (program) walk(program["body"] as Node[]);
          if (inverse) { out += "⟦else⟧"; walk(inverse["body"] as Node[]); }
          out += `⟦/${exprText(s["path"])}⟧`;
          continue;
        }
        out += `<pd-block data-head="${attr(`#${head}`)}">`;
        if (program) walk(program["body"] as Node[]);
        out += `</pd-block>`;
        if (inverse) {
          out += `<pd-block data-head="${attr(`else (${head})`)}">`;
          walk(inverse["body"] as Node[]);
          out += `</pd-block>`;
        }
      }
    }
  };
  walk(ast["body"] as Node[]);
  return out;
}
