// The markup of a component page and of the overview: one fixed structure (FEAT-KIOSK decision 15), which a site's
// layout arranges and its skin styles, never different markup. Written into the layout's body slot.
//
//   article.component-page
//     header.component-intro    breadcrumb, h1 with the status, the theme control, the default example, then the
//                               deprecated or removed notice, the missing-docs notice, the lead
//     nav.component-toc         "On this page": every h2 and h3 below (before the body in the source, decision 15)
//     div.component-body        the hand-written sections, Variants, Anatomy, Adjust with, Data, Built from and used in
//
// The component's name is the only h1; each section an h2; each variant an h3 under Variants (decision 10). Every
// heading has an anchor. Classes start with `component-`, so none is a skin's own; the status is text, never colour.

import { escapeAttr, escapeHtml } from "../../http-utils.js";
import type { PageHeading } from "../derived.js";
import { Slugger } from "../slug.js";
import { previewUrl, slugLabel } from "@pattern-dump/contracts";
import type { AnatomyClass, AnatomyNode } from "./anatomy.js";
import type { ComponentContent, ModelSection } from "./content.js";
import type { Curation, CuratedComponent } from "./curate.js";
import type { ComponentData, RowNote } from "./data-table.js";
import type { PartLink } from "./part-link.js";

/** Every class this markup writes: Pattern Dump's own, which the site's class check allows (class-check.ts). */
export const COMPONENT_PAGE_CLASSES: readonly string[] = [
  "component-anatomy", "component-anatomy-block", "component-anatomy-class", "component-anatomy-include",
  "component-anatomy-note", "component-anatomy-tag", "component-api", "component-body", "component-cell-label",
  "component-coverage", "component-crumbs", "component-data", "component-data-wrap", "component-description",
  "component-example", "component-example-closed", "component-example-stage", "component-example-wide", "component-fallback", "component-intro",
  "component-lead", "component-list", "component-none", "component-notice", "component-notice-deprecated",
  "component-notice-removed", "component-notice-missing", "component-overview", "component-page", "component-pair",
  "component-status", "component-styleguide-link", "component-styles", "component-theme", "component-theme-name",
  "component-theme-option", "component-theme-swatch", "component-title",
  "component-toc", "component-toc-title", "component-variant", "component-variants", "component-visually-hidden",
  "component-where",
];

/** Markdown rendered for the page: its HTML and its headings (with their anchors, none of `takenIds`). */
export type RenderMarkdown = (markdown: string, takenIds: string[]) => Promise<{ html: string; headings: PageHeading[] }>;

export interface MarkupDeps {
  markdown: RenderMarkdown;
  /** The design system's themes and the default: a control when there are two or more. `swatches`: each theme's
   *  swatch colours, as the workbench's theme picker reads them (themes.swatch.slots), the undefined ones left out. */
  themes: ExampleThemes | null;
  /** Ids the layout has: no heading takes one. */
  takenIds: readonly string[];
  /** The examples (the component's id, a variant's) whose render is closed dialogs only (closed-dialog.ts): each says so. */
  closedDialogs?: ReadonlySet<string>;
}

export interface ComponentMarkup {
  html: string;
  /** The page's h2 and h3, in order (its table of contents, and page.headings). */
  headings: PageHeading[];
  /** What the hand-written part lacks, in words, when it lacks any of it. */
  missing: string[];
  /** The .md's headings outside the model. */
  otherHeadings: string[];
}

const e = escapeHtml;
const a = escapeAttr;
const STATUS_TEXT: Readonly<Record<string, string>> = { draft: "Draft", stable: "Stable", deprecated: "Deprecated", removed: "Removed" };
const statusLine = (status: string, cls = "component-status"): string =>
  `<p class="${cls}"><span class="component-visually-hidden">Status: </span>${e(STATUS_TEXT[status] ?? status)}</p>`;

/** A part: linked to its page or the style guide, else its name. */
const part = (p: PartLink | { title: string; href: string | null }): string =>
  p.href === null ? e(p.title)
    : `<a href="${a(p.href)}">${e(p.title)}</a>${"where" in p && p.where === "workbench" ? ` <span class="component-where">in the style guide</span>` : ""}`;

/** Move every heading in `html` so its highest one sits at `top`. */
function offsetHeadings(html: string, top: number): string {
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(m => Number(m[1]));
  if (!levels.length) return html;
  const shift = top - Math.min(...levels);
  return html.replace(/<(\/?)h([1-6])\b/g, (_, close: string, n: string) => `<${close}h${Math.min(6, Math.max(1, Number(n) + shift))}`);
}

/** What an example of closed dialogs says under its frame (FIX-KIOSK-REAL 6): the data opens it, Pattern Dump never. */
const CLOSED_DIALOG_NOTE = "This example is a closed dialog, so it shows nothing until it is opened.";

function frame(id: string, title: string, c: ComponentContent, closed = false): string {
  const height = c.exampleHeight !== null ? ` height="${c.exampleHeight}"` : "";
  const src = previewUrl(id);
  const iframe = `<iframe src="${a(src)}" title="${a(title)}" loading="lazy"${height}></iframe>`;
  const note = closed ? `<span class="component-example-closed">${e(CLOSED_DIALOG_NOTE)}</span>` : "";
  if (c.layout !== "full") return `<figure class="component-example">${iframe}${note ? `<figcaption>${note}</figcaption>` : ""}</figure>`;
  // A layout or another full-screen component: at a desktop width, scaled to the column (decision B).
  return `<figure class="component-example component-example-wide"><div class="component-example-stage">${iframe}</div>`
    + `<figcaption>${note ? `${note} ` : ""}Shown at desktop width, scaled to fit. <a href="${a(src)}">Open full width</a></figcaption></figure>`;
}

const classText = (c: AnatomyClass): string => c.dynamic
  ? `<code class="component-anatomy-class">.${e(c.name)}</code> <span class="component-anatomy-note">(dynamic)</span>`
  : `<code class="component-anatomy-class">.${e(c.name)}</code>`;

function anatomyList(nodes: readonly AnatomyNode[], link: (id: string) => string): string {
  if (!nodes.length) return "";
  return `<ol>${nodes.map(n => {
    if (n.kind === "element") {
      return `<li><code class="component-anatomy-tag">&lt;${e(n.tag)}&gt;</code> ${n.classes.map(classText).join(" ")}${anatomyList(n.children, link)}</li>`;
    }
    if (n.kind === "block") {
      const head = n.head.replace(/^#/, "");
      const word = head.startsWith("each ") ? `for each of <code>${e(head.slice(5))}</code>`
        : head.startsWith("if ") ? `if <code>${e(head.slice(3))}</code>`
        : head.startsWith("unless ") ? `unless <code>${e(head.slice(7))}</code>`
        : head.startsWith("else") ? "otherwise"
        : head.startsWith("inside ") ? `inside <code>${e(head.slice(7))}</code>`
        : `inside the helper <code>${e(head)}</code>`;
      return `<li><span class="component-anatomy-block">${word}</span>${anatomyList(n.children, link)}</li>`;
    }
    return `<li class="component-anatomy-include">${n.rootClass ? `${classText(n.rootClass)} ` : ""}${n.id ? link(n.id) : `<code>${e(n.handle)}</code>`}</li>`;
  }).join("")}</ol>`;
}

const noteText = (n: RowNote): string => n.link ? `${e(n.text)} ${part(n.link)}` : e(n.text);

function dataTable(d: ComponentData, title: string): string {
  if (d.kind === "schema") {
    const cols = ["Field", "Type", "Required", "Default", "Description"];
    const head = cols.map(c => `<th scope="col" role="columnheader">${c}</th>`).join("");
    const rows = d.rows.map(r => {
      const desc = [r.description ? e(r.description) : "", r.values.length ? `One of ${r.values.map(v => `<code>${e(v)}</code>`).join(", ")}.` : "",
        ...r.notes.map(n => `${noteText(n)}.`)].filter(Boolean).join(" ");
      const cell = (label: string, html: string): string => `<td role="cell"><span class="component-cell-label" aria-hidden="true">${label}</span> ${html}</td>`;
      return `<tr role="row"><th scope="row" role="rowheader"><code>${e(r.name)}</code></th>`
        + cell("Type", e(r.type)) + cell("Required", r.required ? "yes" : "no")
        + cell("Default", r.default !== null ? `<code>${e(r.default)}</code>` : `<span class="component-none">none</span>`)
        + cell("Description", desc || `<span class="component-none">none</span>`) + `</tr>`;
    }).join("");
    return `<div class="component-data-wrap"><table class="component-data" role="table"><caption>What ${e(title)} accepts, from <code>${e(d.file)}</code>.</caption>`
      + `<thead role="rowgroup"><tr role="row">${head}</tr></thead><tbody role="rowgroup">${rows}</tbody></table></div>`;
  }
  if (!d.columns.length) return `<p>No schema and no sample data.</p>`;
  // The base's data file, when it has one, and the variants' files that have data.
  const variantsWithData = d.columns.length - (d.file !== null ? 1 : 0);
  const caption = d.file === null ? `No schema. Sample data from its variants' data files.`
    : variantsWithData > 0 ? `No schema. Sample data from <code>${e(d.file)}</code> and each variant's data file.`
    : `No schema. Sample data from <code>${e(d.file)}</code>.`;
  const head = `<th scope="col" role="columnheader">Key</th>${d.columns.map(c => `<th scope="col" role="columnheader">${e(c.name)}</th>`).join("")}`;
  const rows = d.keys.map(k => `<tr role="row"><th scope="row" role="rowheader"><code>${e(k)}</code></th>${d.columns.map(c =>
    `<td role="cell"><span class="component-cell-label" aria-hidden="true">${e(c.name)}</span> ${k in c.data
      ? `<code>${e(JSON.stringify(c.data[k]))}</code>` : `<span class="component-none">not set</span>`}</td>`).join("")}</tr>`).join("");
  return `<div class="component-data-wrap"><table class="component-data" role="table"><caption>${caption}</caption>`
    + `<thead role="rowgroup"><tr role="row">${head}</tr></thead><tbody role="rowgroup">${rows}</tbody></table></div>`;
}

/** The examples' themes (kiosk/example-themes.ts): the names in order, the default, each theme's swatch colours. */
export interface ExampleThemes {
  names: readonly string[]; default: string; swatches?: Readonly<Record<string, readonly string[]>>;
  /** The theme the previews are built with (the project's default), when it isn't `default`. */
  built?: string;
}

/**
 * The theme control for the examples (decision 18, FIX-KIOSK-REAL 8): a radio group, one radio per theme with its name
 * and its swatch, so a theme is never told by colour alone. Native radios: the group is one tab stop, the arrow keys
 * move and choose within it, and each radio's checked state is announced. The swatch's colours are the theme's own
 * values, written on each band, which shows them without any CSS; how the group looks is the skin's. Shown by the page's script, so without script there
 * is none.
 */
export function themeControl(themes: MarkupDeps["themes"]): string {
  if (!themes || themes.names.length < 2) return "";
  const options = themes.names.map(n => {
    // Each band an SVG of its own size and fill, so its colour shows without any CSS; a presentation attribute has no
    // specificity, so a skin's rule on the band wins over it (the htwoo.io preview's theme control). A value that is an
    // alias (`var(--x)`) means nothing in an attribute and would paint black, so it gets no band (review finding 5).
    // A thin grey stroke, an attribute too, outlines each band, so a white band shows on a light page and a black one
    // on a dark page; a skin's rule on the rect wins over it as well.
    const bands = (themes.swatches?.[n] ?? []).filter(c => !c.includes("var("))
      .map(c => `<svg width="0.75em" height="1.25em" focusable="false"><rect width="100%" height="100%" fill="${a(c)}" stroke="gray" stroke-width="0.125em"/></svg>`).join("");
    return `<label class="component-theme-option"><input type="radio" name="component-theme" value="${a(n)}"${n === themes.default ? " checked" : ""}>`
      // No colour to show (no swatch value, or only aliases): no swatch, so no empty box or gap before the name (#338).
      + `${bands ? ` <span class="component-theme-swatch" aria-hidden="true">${bands}</span>` : ""} <span class="component-theme-name">${e(slugLabel(n))}</span></label>`;
  }).join(" ");
  const built = themes.built !== undefined && themes.built !== themes.default ? ` data-built="${a(themes.built)}"` : "";
  return `<fieldset class="component-theme" id="component-theme" data-default="${a(themes.default)}"${built} hidden>`
    + `<legend>Theme of the examples</legend> ${options}</fieldset>`;
}

const list = (items: string[], empty: string): string => items.length ? `<ul>${items.map(i => `<li>${i}</li>`).join("")}</ul>` : `<p>${empty}</p>`;

export async function componentMarkup(c: ComponentContent, curation: Curation, deps: MarkupDeps): Promise<ComponentMarkup> {
  const used: string[] = [...deps.takenIds, "component-theme"];
  const headings: PageHeading[] = [];
  const heading = (level: 2 | 3, text: string, anchorText = text): string => {
    const anchor = new Slugger(used).slug(anchorText);
    used.push(anchor);
    headings.push({ level, text, anchor });
    return `<h${level} id="${a(anchor)}">${e(text)}</h${level}>`;
  };
  const md = async (markdown: string, top: number): Promise<string> => {
    const r = await deps.markdown(markdown, used);
    used.push(...r.headings.map(h => h.anchor));
    return offsetHeadings(r.html, top);
  };
  const cur = c.curated;
  const title = cur.title;
  const closed = (id: string): boolean => deps.closedDialogs?.has(id) ?? false;
  const doc = c.doc;

  // What the hand-written part lacks (decision 12).
  const missing: string[] = [];
  if (!doc.lead) missing.push("what it is");
  if (doc.model["when to use"] === undefined) missing.push("when to use it");
  if (doc.model["do"] === undefined && doc.model["don't"] === undefined) missing.push("do's and don'ts");

  const body: string[] = [];
  const section = (inner: string): string => `<section>${inner}</section>`;
  const model = async (key: ModelSection, top: number): Promise<string> => md(doc.model[key] ?? "", top);
  if (doc.model["when to use"] !== undefined || doc.model["when not to use"] !== undefined) {
    let inner = heading(2, "When to use");
    if (doc.model["when to use"] !== undefined) inner += await model("when to use", 3);
    if (doc.model["when not to use"] !== undefined) inner += heading(3, "When not to use") + await model("when not to use", 4);
    body.push(section(inner));
  }
  if (doc.model["do"] !== undefined || doc.model["don't"] !== undefined) {
    const h = heading(2, "Do's and don'ts");
    let pair = "";
    if (doc.model["do"] !== undefined) pair += `<div>${heading(3, "Do")}${await model("do", 4)}</div>`;
    if (doc.model["don't"] !== undefined) pair += `<div>${heading(3, "Don't")}${await model("don't", 4)}</div>`;
    body.push(section(`${h}<div class="component-pair">${pair}</div>`));
  }
  if (doc.model["accessibility"] !== undefined) body.push(section(heading(2, "Accessibility") + await model("accessibility", 3)));
  for (const o of doc.other) body.push(section(heading(2, o.heading) + await md(o.markdown, 3)));

  if (c.variants.length) {
    const variantsHeading = heading(2, "Variants");
    const vs: string[] = [];
    for (const v of c.variants) {
      const text = v.markdown ? await md(v.markdown, 4) : `<p class="component-fallback">No text of its own yet.</p>`;
      vs.push(`<section class="component-variant">${heading(3, v.title, v.anchorText)}${v.status ? statusLine(v.status) : ""}${text}${frame(v.id, `${title}, ${v.title}`, c, closed(v.id))}</section>`);
    }
    body.push(section(`${variantsHeading}<div class="component-variants">${vs.join("")}</div>`));
  }

  const link = (id: string): string => { const p = c.includes[id]; return p ? part(p) : e(id); };
  if (c.anatomy) {
    const h = heading(2, "Anatomy");
    const root = c.anatomy.rootClass ? `Root class ${classText(c.anatomy.rootClass)}. ` : "";
    const structure = `<div class="component-anatomy">${heading(3, "Structure")}<p>${root}Derived from <code>${e(c.template ?? "")}</code>.</p>${anatomyList(c.anatomy.nodes, link)}</div>`;
    const props = c.themeProperties.length || c.otherProperties.length
      ? [...c.themeProperties, ...c.otherProperties].map(p => `<dd><code>${e(p.name)}</code></dd>`).join("") : `<dd>None.</dd>`;
    const styles = `<div class="component-styles">${heading(3, "Styles")}<dl><dt>Stylesheets</dt>`
      + (c.stylesheets.length ? c.stylesheets.map(s => `<dd><code>${e(s)}</code></dd>`).join("") : `<dd>None of its own.</dd>`)
      + `<dt>Custom properties it reads</dt>${props}</dl></div>`;
    body.push(section(`${h}<div class="component-pair">${structure}${styles}</div>`));
  }
  if (c.apiProperties.length) {
    body.push(section(`${heading(2, "Adjust with")}<dl class="component-api">${c.apiProperties.map(p =>
      `<dt><code>${e(p.name)}</code></dt><dd>${p.fallback !== null ? `Default <code>${e(p.fallback)}</code>.` : "No default."}</dd>`).join("")}</dl>`));
  }
  body.push(section(heading(2, "Data") + dataTable(c.data, title)));
  const builtHeading = heading(2, "Built from and used in");
  body.push(section(`${builtHeading}<div class="component-pair">`
    + `<div>${heading(3, "Built from")}${list(c.uses.map(part), "No other components.")}</div>`
    + `<div>${heading(3, "Used in")}${list(c.usedBy.map(part), "Not used in another component.")}</div></div>`));
  if (c.workbenchHref !== null) body.push(`<p class="component-styleguide-link"><a href="${a(c.workbenchHref)}">${e(title)} in the style guide</a></p>`);

  // The intro: breadcrumb, title and status, theme control, default example, notices, lead.
  const sectionAnchor = curation.sections.find(s => s.title === cur.section)?.anchor ?? "";
  // With only the default group there is no group level: the overview is the one step.
  const crumbs = `<nav class="component-crumbs" aria-label="Breadcrumb"><ol><li><a href="${a(curation.path)}">Components</a></li>`
    + `${curation.flat ? "" : `<li><a href="${a(`${curation.path}#${sectionAnchor}`)}">${e(cur.section)}</a></li>`}</ol></nav>`;
  const notices: string[] = [];
  if (cur.status === "deprecated" || cur.status === "removed") {
    const what = cur.status === "removed" ? "Removed: no longer shipped, documented until it is deleted." : "Deprecated: it still works, but don't use it in new work.";
    notices.push(`<p class="component-notice component-notice-${cur.status}"><strong>${e(what.split(":")[0]!)}:</strong>${e(what.slice(what.indexOf(":") + 1))}`
      + `${c.replacement ? ` Use ${part(c.replacement)} instead.` : ""}</p>`);
  }
  if (missing.length) {
    notices.push(`<p class="component-notice component-notice-missing"><strong>No documentation yet.</strong> Missing: ${e(missing.join(", "))}.</p>`);
  }
  const lead = doc.lead ? `<div class="component-lead">${await md(doc.lead, 2)}</div>` : "";
  const intro = `<header class="component-intro">${crumbs}<div class="component-title"><h1>${e(title)}</h1>${cur.status ? statusLine(cur.status) : ""}</div>`
    + `${themeControl(deps.themes)}${frame(cur.id, `${title}, default`, c, closed(cur.id))}${notices.join("")}${lead}</header>`;

  // Each h2 with its h3s beneath it.
  const groups: Array<{ h: PageHeading; kids: PageHeading[] }> = [];
  for (const h of headings) {
    if (h.level === 2 || !groups.length) groups.push({ h, kids: [] });
    else groups.at(-1)!.kids.push(h);
  }
  const item = (h: PageHeading): string => `<a href="#${a(h.anchor)}">${e(h.text)}</a>`;
  const tocHtml = `<nav class="component-toc" aria-labelledby="component-toc-title"><p class="component-toc-title" id="component-toc-title">On this page</p>`
    + `<ol>${groups.map(g => `<li>${item(g.h)}${g.kids.length ? `<ol>${g.kids.map(k => `<li>${item(k)}</li>`).join("")}</ol>` : ""}</li>`).join("")}</ol></nav>`;
  return {
    html: `<article class="component-page">${intro}${tocHtml}<div class="component-body">${body.join("")}</div></article>`,
    headings, missing, otherHeadings: doc.other.map(o => o.heading),
  };
}

/** What the overview's coverage line counts (decision 4, FEAT-KIOSK "Overview"). */
export interface Coverage { components: number; documented: number; withText: number; withSchema: number; variants: number; variantsWithText: number }

/** The overview: its h1, the coverage line, then each group with its components (FINDINGS-kiosk-1.0 item 10); with only
 *  the default group, its list without a heading. */
export function overviewMarkup(curation: Curation, coverage: Coverage, describe: (c: CuratedComponent) => string | null): { html: string; headings: PageHeading[] } {
  const headings: PageHeading[] = [];
  const n = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
  // "Documented" is the documentation model's parts (what it is, when to use it, do's and don'ts), as the build's note
  // and each page's notice count it; a .md with text the site shows (after its front matter, without workbench-only
  // parts: content.ts ownText) is a text of its own, as for the variants (#329).
  const line = `${n(coverage.components, "component has a page", "components have a page")}: ${coverage.documented} documented, `
    + `${n(coverage.withText, "with a text of its own", "with a text of their own")}, ${coverage.withSchema} with a schema. `
    + `${coverage.variantsWithText} of ${coverage.variants} ${coverage.variants === 1 ? "variant has a text of its own" : "variants have a text of their own"}.`;
  const groups = curation.sections.map(s => {
    const anchor = s.anchor;
    if (!curation.flat) headings.push({ level: 2, text: s.title, anchor });
    const items = s.components.map(c => {
      const d = describe(c);
      // No status set: no data-status and no badge; such a component is not a draft (#289).
      return `<li><a href="${a(c.route)}"${c.status ? ` data-status="${a(c.status)}"` : ""}>${e(c.title)}</a>`
        + `${c.status ? ` <span class="component-status"><span class="component-visually-hidden">Status: </span>${e(STATUS_TEXT[c.status] ?? c.status)}</span>` : ""}`
        + `${d ? ` <span class="component-description">${e(d)}</span>` : ""}</li>`;
    }).join("");
    const list = `<ul class="component-list">${items}</ul>`;
    return curation.flat ? list : `<section><h2 id="${a(anchor)}">${e(s.title)}</h2>${list}</section>`;
  }).join("");
  return { html: `<article class="component-overview"><h1>Components</h1><p class="component-coverage">${e(line)}</p>${groups}</article>`, headings };
}
