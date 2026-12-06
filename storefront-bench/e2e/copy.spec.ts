// A code block's copy button on a storefront page: the page's own script shows it and copies the block's code, from
// pd dev and from the built site. With scripting off there is no button to reach, so no focus stop that does nothing.
import { expect, test } from "./fixtures.js";

const CODE = "npm run dev --workspace storefront-bench\n";

test.describe("a code block's copy button", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("is shown, is in the Tab order, and copies the block's code", async ({ page }) => {
    await page.goto("/guides/setup/");
    const block = page.locator("main .shiki-container").filter({ hasText: "npm run dev" });
    const button = block.locator("button.copy-btn");
    await expect(button).toBeVisible();
    await button.focus();
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(button).toHaveText("Copied");
    // Said to a screen reader too: the button's name stays "Copy source", so the outcome goes to a polite live region.
    await expect(page.locator('[role="status"][aria-live="polite"]').filter({ hasText: "Copied" })).toHaveCount(1);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CODE);
    await expect(button).toHaveText("Copy");
  });

  test("a second copy within the moment is announced again", async ({ page }) => {
    await page.goto("/guides/setup/");
    const button = page.locator("main .shiki-container").filter({ hasText: "npm run dev" }).locator("button.copy-btn");
    await expect(button).toBeVisible();
    await page.evaluate(() => {
      const region = document.querySelector('[role="status"][aria-live="polite"]')!;
      (window as unknown as { spoken: string[] }).spoken = [];
      new MutationObserver(() => { (window as unknown as { spoken: string[] }).spoken.push(region.textContent ?? ""); })
        .observe(region, { childList: true, characterData: true, subtree: true });
    });
    await button.click();
    await expect(button).toHaveText("Copied");
    await button.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual(["Copied", "", "Copied"]); // emptied between: a change, not the same text set again
    await expect(button).toHaveText("Copy", { timeout: 4000 });
  });
});

// A code block is one figure (1.0): a header row with its label, "Shell" or "HTML · Save button", and the copy button;
// the code; a footer row of padding. The label is the figure's caption, so it names the block.
test.describe("a code block's header row", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("names the block by its label, and holds the copy button at its end, outside the name", async ({ page }) => {
    await page.goto("/guides/setup/");
    await expect(page.getByRole("figure", { name: "HTML Save button", exact: true })).toHaveCount(1);
    await expect(page.getByRole("figure", { name: "Shell", exact: true })).toHaveCount(1);

    const block = page.locator("main .shiki-container").filter({ hasText: "npm run dev" });
    const place = await block.evaluate((fig) => {
      const f = fig.getBoundingClientRect(), label = fig.querySelector("figcaption")!.getBoundingClientRect();
      const button = fig.querySelector("button.copy-btn")!.getBoundingClientRect(), code = fig.querySelector("pre")!.getBoundingClientRect();
      return { sameRow: Math.abs((label.top + label.bottom) / 2 - (button.top + button.bottom) / 2) < 1, labelFirst: label.left < button.left,
        buttonAtEnd: f.right - button.right < 24, codeBelow: code.top >= button.bottom - 0.5, buttonH: button.height,
        footer: f.bottom - code.bottom, inCaption: fig.querySelector("figcaption button") !== null };
    });
    expect(place).toMatchObject({ sameRow: true, labelFirst: true, buttonAtEnd: true, codeBelow: true, inCaption: false });
    expect(place.buttonH).toBeGreaterThanOrEqual(24);
    expect(place.footer).toBeGreaterThanOrEqual(24); // the footer row: the block's padding, the header row's height
  });
});

/** A skin's own rule that would show a hidden copy button. */
const FORCE_VISIBLE = ".copy-btn { display: inline-block !important; }";

test.describe("without a clipboard", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); });
  });

  test("there is no button, not even one a skin's CSS forces visible", async ({ page }) => {
    await page.goto("/guides/setup/");
    await page.addStyleTag({ content: FORCE_VISIBLE });
    const block = page.locator("main .shiki-container").filter({ hasText: "npm run dev" });
    await expect(block).toHaveCount(1);
    await expect(page.locator("main button.copy-btn")).toHaveCount(0);
    // The header row stays, with its label, the button's height: the code starts below it.
    const row = await block.evaluate((fig) => ({ label: fig.querySelector("figcaption")!.textContent,
      codeTop: fig.querySelector("pre")!.getBoundingClientRect().top - fig.getBoundingClientRect().top }));
    expect(row.label).toBe("Shell");
    expect(row.codeTop).toBeGreaterThanOrEqual(24);
  });
});

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("the block has no button, and the block itself still takes focus", async ({ page }) => {
    await page.goto("/guides/setup/");
    const block = page.locator("main .shiki-container").filter({ hasText: "npm run dev" });
    // Not even a hidden one: the markup has none, so no skin's CSS can show it.
    await expect(page.locator("main button.copy-btn")).toHaveCount(0);
    // Tab from the block's previous focusable element lands on the block, not on a button.
    await block.locator("pre").focus();
    await expect(block.locator("pre")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => document.activeElement?.matches("button.copy-btn") ?? false)).toBe(false);
  });
});
