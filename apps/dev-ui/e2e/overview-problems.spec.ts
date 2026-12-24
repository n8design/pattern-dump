// A folder's index.md problems on its overview (pd dev): the server's check is in dev-server's md-problems.spec.ts;
// here the workbench shows what the overview answers, above the folder's text, with the file and line. The test bench's
// own index.md files are sound, so the answer is given one problem; and a sound folder shows no box.

import { test, expect } from "@playwright/test";

const PROBLEM = {
  kind: "FRONTMATTER_INVALID", severity: "error", source: "render",
  message: "the frontmatter block opened here is never closed: end it with a line holding only ---",
  location: { file: "src/patterns/atoms/index.md", line: 1 },
};

test.describe("a folder overview with index.md problems", () => {
  test("names each above the folder's text: severity, message, file and line", async ({ page }) => {
    await page.route(url => new URL(url).pathname === "/api/overview/atoms", async route => {
      const answer = await (await route.fetch()).json();
      await route.fulfill({ json: { ...answer, diagnostics: [PROBLEM] } });
    });
    await page.goto("/atoms");
    const box = page.getByRole("region", { name: "This folder’s index.md stops pd build" });
    await expect(box).toBeVisible();
    await expect(box.locator("li")).toHaveText(
      `Error · ${PROBLEM.message} · src/patterns/atoms/index.md:1`);
    // Before the folder's text, and the previews still show.
    expect(await page.locator("#category-overview > *").first().getAttribute("class")).toBe("overview-problems");
    await expect(page.locator("#category-overview .gallery-item iframe").first()).toBeVisible();
  });

  test("a sound folder shows none", async ({ page }) => {
    await page.goto("/atoms");
    await expect(page.locator("#category-overview .gallery-item iframe").first()).toBeVisible();
    await expect(page.locator(".overview-problems")).toHaveCount(0);
  });
});
