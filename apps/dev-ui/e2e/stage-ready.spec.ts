// The Stage frame says when its document is ready to use (stage/frame-ready.ts, #274): data-pd-ready, set once the
// document has loaded, the shell has attached its listeners to it, and its height has been applied. The helpers wait
// for it. The preview's own content is there before all three, so a test that clicked on it could click before the
// shell was listening, or on a frame about to move. Here the preview's stylesheets are held, so its document is parsed
// but not loaded: the window between the two is certain, not left to timing. Fixture: test-bench's atoms/linker.
import { test, expect } from "@playwright/test";
import { gotoComponentReady } from "./helpers";

test("gotoComponentReady waits for the Stage to say its document is ready, not for the document's content", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(r => { release = r; });
  let heldOne = false;
  // The preview document's own requests: those of a frame other than the shell's.
  await page.route("**/*", async route => {
    if (route.request().frame() !== page.mainFrame() && route.request().resourceType() === "stylesheet") {
      heldOne = true;
      await held;
    }
    await route.continue();
  });

  let ready = false;
  const going = gotoComponentReady(page, "atoms/linker").then(() => { ready = true; });
  // The document is parsed: its content is there.
  await expect(page.frameLocator("#preview-frame").locator("body[data-component-id='atoms/linker']")).toBeAttached();
  expect(heldOne).toBe(true);
  await page.waitForTimeout(500);
  expect(ready).toBe(false);
  await expect(page.locator("#preview-frame")).not.toHaveAttribute("data-pd-ready");

  release();
  await going;
  const frame = page.locator("#preview-frame");
  await expect(frame).toHaveAttribute("data-pd-ready", (await frame.getAttribute("data-pd-doc")) ?? "none");
  // Ready means the shell is listening: its listener takes the click, so a link that leaves the workbench opens in the
  // top window without the frame going there first (frame-links' fallback for a frame that navigated would also end on
  // the same address, #276 review).
  const frameWent: string[] = [];
  page.on("framenavigated", f => { if (f !== page.mainFrame() && !f.url().startsWith("about:")) frameWent.push(f.url()); });
  await page.frameLocator("#preview-frame").getByRole("link", { name: "Out of the workbench" }).click();
  await expect(page).toHaveURL(/\/robots\.txt$/);
  expect(frameWent).toEqual([]);
});

test("a new document withdraws the Stage's ready until it is ready itself", async ({ page }) => {
  await gotoComponentReady(page, "atoms/linker");
  const frame = page.locator("#preview-frame");
  const first = await frame.getAttribute("data-pd-ready");
  expect(first).not.toBeNull();
  await page.locator('.sidebar-tree a.tree-link[href="/atoms/button"]').click();
  await expect(frame).not.toHaveAttribute("data-pd-ready", first!);
  await expect(page.frameLocator("#preview-frame").locator("body[data-component-id='atoms/button']")).toBeAttached();
  await expect(frame).toHaveAttribute("data-pd-ready", (await frame.getAttribute("data-pd-doc")) ?? "none");
});
