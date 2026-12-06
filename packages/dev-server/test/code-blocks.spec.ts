// Every markdown Pattern Dump renders writes a code block the one way (src/code-blocks.ts): a fence and an indented
// block, in the docs, on a page and in a placed component's content, are focusable and carry the copy button. The
// guard: no markdown-it instance is made outside code-blocks.ts, so no path can miss the rule again.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createMarkdown, fenceLanguage, fenceTitle } from "../src/code-blocks.js";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : []);

describe("the code-block rule", () => {
  it("writes a fence and an indented block alike: focusable, with the copy button and the raw code", () => {
    const html = createMarkdown({ html: false }).render("```bash\nnpm i <x>\n```\n\nAnd:\n\n    npm i <y>\n");
    const blocks = html.match(/<figure class="shiki-container pd-codeblock"[^>]*>.*?<\/pre><\/figure>/gs) ?? [];
    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b).toMatch(/<pre [^>]*tabindex="0"/);
    expect(blocks[0]).toContain(`data-raw="npm i <x>\n"`);
    expect(blocks[1]).toContain(`data-raw="npm i <y>\n"`);
  });

  it("labels a block from its fence: the language, the title= of its info string, or neither", () => {
    const md = createMarkdown({ html: false });
    const label = (src: string) => /<figcaption class="pd-codeblock-label">(.*?)<\/figcaption>/s.exec(md.render(src))?.[1];
    expect(label('```html title="Button component"\n<button>\n```\n')).toBe(
      '<span class="pd-codeblock-language">HTML</span> <span class="pd-codeblock-sep" aria-hidden="true">·</span> <span class="pd-codeblock-title">Button component</span>');
    expect(label("```css\na{}\n```\n")).toBe('<span class="pd-codeblock-language">CSS</span>');
    expect(label("```\nplain\n```\n")).toBe("");
    expect(label("    indented\n")).toBe("");
    // A title with quotes and angle brackets is escaped, and its language is still the block's.
    const html = md.render('```html title="Say \\"hi\\" to <b>"\n<b>hi</b>\n```\n');
    expect(html).toContain('<span class="pd-codeblock-title">Say &quot;hi&quot; to &lt;b&gt;</span>');
    expect(html).toContain('<span class="pd-codeblock-language">HTML</span>');
  });

  it("leaves a fence shown inside a code block as code: its title= is text, not a second block", () => {
    const html = createMarkdown({ html: false }).render('````md\n```html title="Inner"\n<p>\n```\n````\n');
    expect(html.match(/<figure /g)).toHaveLength(1);
    expect(html).toContain('<span class="pd-codeblock-language">Markdown</span>');
    expect(html).not.toContain("pd-codeblock-title");
    expect(html).toContain("Inner");
  });

  it("reads an info string's language and title", () => {
    expect([fenceLanguage("bash title=x"), fenceLanguage('title="x"'), fenceLanguage(""), fenceLanguage("  ts  ")]).toEqual(["bash", "", "", "ts"]);
    expect([fenceTitle('html title="A b"'), fenceTitle("html title='A b'"), fenceTitle("hbs title=button.hbs"),
      fenceTitle('js title="say \\"hi\\""'), fenceTitle("html subtitle=x"), fenceTitle("html")])
      .toEqual(["A b", "A b", "button.hbs", 'say "hi"', "", ""]);
    // Decoded as CommonMark decodes an info string: an entity is its character.
    expect(fenceTitle('html title="A &amp; B &lt;C&gt;"')).toBe("A & B <C>");
  });

  it("is every markdown-it instance's: none is made outside code-blocks.ts", () => {
    const makers = files(src).filter(f => !f.endsWith("code-blocks.ts") && /new MarkdownIt\(|markdownit\(/.test(readFileSync(f, "utf-8")));
    expect(makers.map(f => relative(src, f))).toEqual([]);
  });
});
