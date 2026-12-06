// The workbench's polish for 1.0 (the styling inventory's items 5-9, 13 and 14), at 100% text; the same checks at 200%
// text are in text-size.spec.ts.
//   - The Dock's Copy button sits in one place in Source and in HTML, inside the Dock.
//   - A Docs code block's Copy button never covers its code, not even a one-line block's.
//   - The Console's text is the Source view's code size, inset like Diagnostics.
//   - Audit, rules by blast radius: each rule on its own line, its counts and tags on the next.
//   - The colour-vision types lay out 3 + 2: none alone on a row.
//   - The root overview: the same space between every row, with a description or without.
//   - The pinned folder head covers the tree's top strip: no row shows above it.

import { test, expect, type Page } from "@playwright/test";
import { aboveThePinnedHead, copyPlace, cvdRows, firstLine, gotoComponent } from "./helpers.js";

test.describe("the workbench's polish", () => {
  test("the Dock's Copy button: one place in Source and HTML, inside the Dock, the full name", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await page.locator("#dock-tab-source").click();
    const source = await copyPlace(page);
    await page.locator("#dock-tab-html").click();
    await expect(page.locator(".dock-copy-btn")).toHaveAccessibleName("Copy HTML");
    const html = await copyPlace(page);
    expect(source.inside).toBe(true);
    expect(html.top).toBeCloseTo(source.top, 1);
    expect(html.right).toBeCloseTo(source.right, 1);
    expect(html.rowH).toBeCloseTo(source.rowH, 1);
  });

  test("a Docs code block's Copy button never covers its code", async ({ page }) => {
    await gotoComponent(page, "atoms/md-specimen");
    if (await page.locator(".panel-toggle-btn").getAttribute("aria-expanded") !== "true") await page.click(".panel-toggle-btn");
    await page.locator('.panel-tabs [data-tab="docs"]').click();
    await expect(page.locator(".panel-content .shiki-container .copy-btn").first()).toBeVisible();
    const blocks = await page.locator(".panel-content .shiki-container").evaluateAll((containers) => containers.map((c) => {
      const btn = c.querySelector(".copy-btn")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(c.querySelector("code")!);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0);
      const covered = lines.filter((l) => l.top < btn.bottom && l.bottom > btn.top && l.left < btn.right && l.right > btn.left).length;
      return { lines: lines.length, covered, below: lines[0]!.top >= btn.bottom };
    }));
    expect(blocks.length).toBeGreaterThan(1);
    for (const b of blocks) expect(b).toMatchObject({ covered: 0, below: true });
  });

  test("the Console: the Source view's code size, inset like Diagnostics", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await page.locator("#dock-tab-source").click();
    const source = await firstLine(page, "#dock-panel-hbs .source-body code");
    await page.locator("#dock-tab-diagnostics").click();
    await expect(page.locator(".diagnostics > *").first()).toBeVisible();
    const diagnostics = await page.locator(".dock-panel-diagnostics").evaluate((el) =>
      el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingInlineStart) - document.querySelector(".dock")!.getBoundingClientRect().left);
    await page.locator("#dock-tab-console").click();
    await expect(page.locator(".console p").first()).toBeVisible();
    const consoleText = await firstLine(page, ".console p");
    expect(consoleText.size).toBe(source.size);
    expect(consoleText.left).toBeCloseTo(diagnostics, 0);
    // The same inset at the top: the Console's own padding, with none above it from the panel.
    const top = await page.evaluate(() => {
      const panel = document.querySelector(".dock-panel-console")!, log = document.querySelector(".console")!;
      return { gap: log.getBoundingClientRect().top - panel.getBoundingClientRect().top, padding: parseFloat(getComputedStyle(log).paddingTop),
        diagnostics: parseFloat(getComputedStyle(document.querySelector(".dock-panel-diagnostics")!).paddingTop) };
    });
    expect(top.gap).toBeCloseTo(0, 1);
    expect(top.padding).toBe(top.diagnostics);
    expect(top.diagnostics).toBe(16);
  });

  test("Audit, rules by blast radius: each rule on its own line, its counts and tags on the next", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    if (await page.locator(".panel-toggle-btn").getAttribute("aria-expanded") !== "true") await page.click(".panel-toggle-btn");
    await page.locator('.panel-tabs [data-tab="audit"]').click();
    await expect(page.locator(".audit-blast .audit-rule").first()).toBeVisible();
    const rows = await page.locator(".audit-blast > .audit-rule").evaluateAll((items) => items.map((li) => {
      const id = li.querySelector(".audit-rule-id")!.getBoundingClientRect();
      const rest = [...li.querySelectorAll(".audit-rule-count, .audit-tag")].map((e) => e.getBoundingClientRect());
      return { below: rest.every((r) => r.top >= id.bottom - 0.5), oneLine: rest.every((r) => Math.abs(r.top + r.height / 2 - (rest[0]!.top + rest[0]!.height / 2)) < 2) };
    }));
    expect(rows.length).toBeGreaterThan(2);
    for (const r of rows) expect(r).toEqual({ below: true, oneLine: true });
  });

  test("the colour-vision types lay out 3 + 2", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await page.locator(".a11y-picker-summary").click();
    expect(await cvdRows(page)).toEqual([["None", "Protanopia", "Deuteranopia"], ["Tritanopia", "Achromatopsia"]]);
  });

  test("the root overview: the same space between every row, with a description or without", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".gallery-label").first()).toBeVisible();
    const gaps = await page.locator(".gallery > .gallery-item").evaluateAll((items) => items.slice(0, -1).map((s) => {
      const last = s.lastElementChild!;
      const end = (last.lastElementChild ?? last).getBoundingClientRect().bottom;
      return { doc: s.querySelector(".overview-doc") !== null, gap: s.nextElementSibling!.getBoundingClientRect().top - end };
    }));
    expect(gaps.some((g) => g.doc) && gaps.some((g) => !g.doc)).toBe(true);
    for (const g of gaps) expect(g.gap).toBeCloseTo(gaps[0]!.gap, 1);
  });

  test("Copy's feedback: two clicks in a row still end on \"Copy\"", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoComponent(page, "atoms/button");
    const btn = page.locator(".dock-copy-btn");
    await btn.click();
    await expect(btn).toHaveText("Copied");
    await btn.click();
    await expect(btn).toHaveText("Copied");
    await expect(btn).toHaveText("Copy", { timeout: 4000 });
    await expect(btn).toHaveAccessibleName("Copy Handlebars");
  });

  // Every copy button says what happened to a screen reader too: the button keeps its name ("Copy Handlebars", "Copy
  // source"), and a visually hidden status region says "Copied" (WCAG 4.1.3).
  test("a copy is announced in a status region, the Dock's and a Docs code block's; the buttons keep their names", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoComponent(page, "atoms/button");
    const status = page.getByRole("status").filter({ hasText: /^Copied$/ });

    const dockCopy = page.locator(".dock-copy-btn");
    await dockCopy.click();
    await expect(status).toHaveCount(1);
    await expect(dockCopy).toHaveAccessibleName("Copy Handlebars");
    // The region is out of sight: one pixel, clipped.
    const box = await status.evaluate((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, clip: getComputedStyle(el).clipPath }; });
    expect(box.w).toBeLessThanOrEqual(1);
    expect(box.h).toBeLessThanOrEqual(1);
    expect(box.clip).not.toBe("none");
    await expect(status).toHaveCount(0, { timeout: 4000 }); // cleared again, so the next copy is announced anew

    // Two presses within the moment: the region says "Copied" twice, each a change a screen reader announces.
    await page.evaluate(() => {
      const region = document.querySelector(".copy-status")!;
      (window as unknown as { spoken: string[] }).spoken = [];
      new MutationObserver(() => { (window as unknown as { spoken: string[] }).spoken.push(region.textContent ?? ""); })
        .observe(region, { childList: true, characterData: true, subtree: true });
    });
    await dockCopy.click();
    await expect(status).toHaveCount(1);
    await dockCopy.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual(["Copied", "", "Copied"]); // emptied between: a change, not the same text set again

    await gotoComponent(page, "atoms/md-specimen");
    if (await page.locator(".panel-toggle-btn").getAttribute("aria-expanded") !== "true") await page.click(".panel-toggle-btn");
    await page.locator('.panel-tabs [data-tab="docs"]').click();
    const blockCopy = page.locator(".panel-content .shiki-container .copy-btn").first();
    await blockCopy.click();
    await expect(status).toHaveCount(1);
    await expect(blockCopy).toHaveAccessibleName("Copy source");
  });

  test("a top-level row without a head keeps its 12px above; a section with a head shares it with the head's strip", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const m = await page.evaluate(() => {
      const tree = document.querySelector(".sidebar-tree")!;
      tree.insertAdjacentHTML("afterbegin", '<li class="tree-node" data-probe><a class="tree-link" href="#probe">probe</a></li>');
      const leaf = tree.querySelector("[data-probe]")!, section = tree.querySelector(':scope > .tree-node[data-path="atoms"]')!;
      const head = section.querySelector(":scope > .tree-folder-row")!;
      const out = { leaf: parseFloat(getComputedStyle(leaf).marginBlockStart),
        section: parseFloat(getComputedStyle(section).marginBlockStart) + parseFloat(getComputedStyle(head).paddingBlockStart) };
      leaf.remove();
      return out;
    });
    expect(m.leaf).toBeCloseTo(12, 1);
    expect(m.section).toBeCloseTo(12, 1);
  });

  test("the pinned folder head covers the tree's top strip: no row shows above it", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const above = await aboveThePinnedHead(page);
    expect(above).toEqual({ strip: 0, rows: [], pinned: true });
  });
});
