// Stefan's rail review for 1.0 (visual, final):
//   1. Source order is the visual order: the title; Preview (Theme, Accessibility, the viewport sizes); Navigation
//      (search, Filter, the tree; the rail's one <nav>); at the foot the group "Interface" (the panel toggles, Colours),
//      then Connected. Each group has a visible heading that names it (Preview, Navigation, Interface), all three at
//      the semibold weight token, the same size and colour.
//   2. No red for selection or status: red is for errors only (Disco while on aside). Read off the painted styles.
//   3. The colour-vision severity as a percentage beside the slider and in the Accessibility summary; the URL keeps 0-1.

import { test, expect, type Page } from "@playwright/test";
import { footRow, gotoComponent, pinRailFont } from "./helpers.js";

/** --pd-accent (the red) as the browser resolves it, in the rail's scheme. */
const accent = (page: Page) => page.locator(".sidebar").evaluate(el => {
  const probe = document.createElement("span");
  probe.style.color = "var(--pd-accent)";
  el.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
});

test.describe("Nav Rail — the 1.0 review", () => {
  test("the groups in source order, each named by its visible heading; one <nav>", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const order = await page.locator(".sidebar").evaluate(rail => {
      const keys: Array<[string, string]> = [
        ["title", ".rail-brand"], ["preview", ".rail-group-preview"], ["theme", ".theme-picker"],
        ["accessibility", ".a11y-picker"], ["viewport", ".rail-vp-cluster"], ["navigation", ".rail-group-navigation"],
        ["search", ".sidebar-search"], ["filter", ".filter-picker"], ["tree", ".sidebar-tree"],
        ["interface", ".rail-group-interface"], ["toggles", ".rail-toggle-cluster"], ["colours", ".rail-scheme"],
        ["connected", ".rail-status"],
      ];
      const els = keys.map(([k, sel]) => [k, rail.querySelector(sel)!] as const);
      return els.slice().sort((a, b) => (a[1].compareDocumentPosition(b[1]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)).map(e => e[0]);
    });
    expect(order).toEqual(["title", "preview", "theme", "accessibility", "viewport", "navigation", "search", "filter",
      "tree", "interface", "toggles", "colours", "connected"]);

    await expect(page.getByRole("region", { name: "Preview" })).toBeAttached();
    await expect(page.getByRole("navigation")).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Navigation" }).locator(".sidebar-tree")).toBeAttached();
    await expect(page.getByRole("region", { name: "Interface" })).toBeAttached();
    await expect(page.locator(".sidebar .rail-group-label")).toHaveText(["Preview", "Navigation", "Interface"]);
    const looks = await page.locator(".sidebar .rail-group-label").evaluateAll(hs => hs.map(h => {
      const cs = getComputedStyle(h);
      const probe = document.createElement("span");
      probe.style.fontWeight = "var(--pd-font-weight-semibold)";
      h.appendChild(probe);
      const want = getComputedStyle(probe).fontWeight;
      probe.remove();
      return { weight: cs.fontWeight, want, size: cs.fontSize, colour: cs.color };
    }));
    for (const l of looks) expect(l.weight).toBe(l.want);
    expect(new Set(looks.map(l => `${l.size} ${l.colour}`)).size).toBe(1);
    await expect(page.locator("details.filter-picker")).not.toHaveAttribute("open");

    // The visual order follows: each group starts below the one before.
    const tops = await Promise.all([".rail-group-preview", ".rail-group-navigation", ".rail-group-interface", ".rail-status"]
      .map(sel => page.locator(sel).evaluate(el => el.getBoundingClientRect().top)));
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  });

  test("no red for selection or status: tree, folder head, panel toggles, Connected, the severity fill", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const red = await accent(page);
    const painted = await page.evaluate(() => {
      const cs = (sel: string, pseudo?: string) => getComputedStyle(document.querySelector(sel)!, pseudo ?? null);
      return {
        current: cs('.sidebar-tree [aria-current="page"]').color,
        currentPill: cs('.sidebar-tree [aria-current="page"]', "::before").backgroundColor,
        folderHead: cs('.tree-node[data-path="atoms"] > .tree-folder-row .tree-folder').color,
        dot: cs(".rail-status", "::before").backgroundColor,
        toggle: cs('.panel-toggle-btn').color,
      };
    });
    for (const [what, colour] of Object.entries(painted)) expect(colour, what).not.toBe(red);
    // Neutral while connected.
    await expect(page.locator(".rail-status")).toHaveAttribute("data-state", "connected");

    // The severity fill paints the ink, not red, once a simulation is on.
    await page.click(".a11y-picker-summary");
    await page.click('.cvd-type-btn[data-cvd-type="achromatopsia"]');
    const fill = await page.locator(".cvd-severity-slider").evaluate(el => getComputedStyle(el, "::-webkit-slider-runnable-track").backgroundImage);
    expect(fill).not.toContain(red);
  });

  test("severity as a percentage beside the slider, to screen readers and in the summary; the URL keeps 0 to 1", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await page.click(".a11y-picker-summary");
    await page.click('.cvd-type-btn[data-cvd-type="achromatopsia"]');
    await page.locator(".cvd-severity-slider").fill("0.47");
    await expect(page.locator(".cvd-severity-value")).toHaveText("47%");
    await expect(page.locator(".cvd-severity-slider")).toHaveAttribute("aria-valuetext", "47%");
    await expect(page.locator(".a11y-signal")).toHaveText("Achrom. · 47%");
    expect(new URL(page.url()).searchParams.get("cvd")).toBe("achromatopsia:0.47");
  });

  // Stefan, 1.0: the Interface buttons are the filled icon when on and the outline icon when off, with a subtle halo
  // behind the on state and no edge; aria-expanded keeps the state, the tooltip says what a press does.
  test("Interface buttons: filled and halo when on, outline when off, no edge; the state in aria-expanded", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const btn = page.locator(".dock-toggle-btn");
    const look = () => btn.evaluate(el => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, border: cs.borderTopStyle, shadow: cs.boxShadow, fill: el.querySelector("svg path")?.getAttribute("d")?.length ?? 0 };
    });
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    await expect(btn).toHaveAttribute("title", "Hide Dock");
    const on = await look();
    expect(on.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(on.border).toBe("none");
    expect(on.shadow).toBe("none");
    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await expect(btn).toHaveAttribute("title", "Show Dock");
    await page.mouse.move(600, 400); // off the button: no hover ring
    await btn.evaluate(el => (el as HTMLElement).blur());
    const off = await look();
    expect(off.bg).toBe("rgba(0, 0, 0, 0)");
    expect(off.border).toBe("none");
    expect(off.shadow).toBe("none");
    expect(off.fill).not.toBe(on.fill); // the outline icon, not the filled one
    await expect(page.locator(".rail-toggle-label")).toHaveCount(0);
  });

  // Stefan, 1.0: the right panel is the Inspector and the bottom one the Dock, everywhere the interface names them: the
  // Interface buttons, their tooltips, the regions and their tab lists. The guide uses the same names.
  test("the Interface buttons, their tooltips and the regions say Inspector and Dock", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    const inspector = page.getByRole("button", { name: "Inspector", exact: true });
    const dock = page.getByRole("button", { name: "Dock", exact: true });
    await expect(inspector).toHaveAttribute("aria-controls", "app-panel");
    await expect(dock).toHaveAttribute("aria-controls", "app-dock");
    await expect(page.getByRole("complementary", { name: "Inspector", exact: true })).toHaveAttribute("id", "app-panel");
    await expect(page.getByRole("region", { name: "Dock", exact: true })).toHaveAttribute("id", "app-dock");
    await expect(page.getByRole("tablist", { name: "Inspector tabs" })).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Dock tabs" })).toBeVisible();

    const open = await inspector.getAttribute("aria-expanded") === "true";
    await expect(inspector).toHaveAttribute("title", open ? "Hide Inspector" : "Show Inspector");
    await inspector.click();
    await expect(inspector).toHaveAttribute("title", open ? "Show Inspector" : "Hide Inspector");
    await expect(dock).toHaveAttribute("title", "Hide Dock");
  });

  // Stefan, 1.0: the visible "Interface" heading labels the whole row; "Colours" stays the segments' group name, out of
  // sight. One line at the default rail width and 100% text where the font allows it: fitted to the macOS system font
  // (300.3px of 303px). The workbench's font is system-ui, so a wider system font (CI's Linux one) wraps the row, by
  // design. So "one line" is checked in a pinned font (helpers.ts pinRailFont: Montserrat at size-adjust 90%, the row
  // 294.7px of 303px, about 8px of slack; any real addition still breaks the line), and the clean wrap in
  // the machine's own font and under a reader's text spacing (WCAG 1.4.12: letter 0.12em, word 0.16em): inside the
  // row, no overlap, the 24px targets kept.
  test("the foot: one line where the font allows it, a clean wrap otherwise", async ({ page }) => {
    await gotoComponent(page, "atoms/button");
    await expect(page.getByRole("group", { name: "Colours" })).toBeAttached();
    await expect(page.locator(".rail-scheme-label")).toHaveCSS("position", "absolute");
    // The machine's own font: one line or a clean wrap.
    await expect(footRow(page)).resolves.toMatchObject({ inside: true, overlap: false, minTarget: 24 });
    await pinRailFont(page);
    await expect.poll(async () => (await footRow(page)).lines).toBe(1);
    await expect(footRow(page)).resolves.toMatchObject({ inside: true, overlap: false, minTarget: 24 });
    await page.addStyleTag({ content: "* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }" });
    await expect.poll(async () => (await footRow(page)).lines).toBeGreaterThan(1);
    await expect(footRow(page)).resolves.toMatchObject({ inside: true, overlap: false, minTarget: 24 });
  });
});
