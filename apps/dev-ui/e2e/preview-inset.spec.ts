// The inset (config shell.inset, default 1rem): a component sits inside a margin of the preview frame's own ground,
// not against its edge; a full layout gets none. The margin is the frame's padding, so the document's viewport (what
// the readout reports, and what a preset sets) is unchanged. The frame takes the document's ground, so the margin is
// the component's own page. Read off the rendered elements.
import { test, expect, type Page } from "@playwright/test";
import { gotoComponentReady } from "./helpers";

const frameFacts = (page: Page) => page.evaluate(() => {
  const f = document.getElementById("preview-frame") as HTMLIFrameElement;
  const cs = getComputedStyle(f);
  const r = f.getBoundingClientRect();
  return {
    padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft],
    box: [Math.round(r.width), Math.round(r.height)],
    viewport: [f.contentWindow!.innerWidth, f.contentWindow!.innerHeight],
    background: cs.backgroundColor,
    bodyBackground: getComputedStyle(f.contentDocument!.body).backgroundColor,
  };
});

test("a component sits 1rem inside the frame, its viewport unchanged", async ({ page }) => {
  await gotoComponentReady(page, "atoms/button");
  await expect.poll(async () => (await frameFacts(page)).padding).toEqual(["16px", "16px", "16px", "16px"]);
  // The frame may still be resizing to its content: wait until the box is the viewport plus the inset on both
  // axes, then check the readout against the viewport of that settled frame.
  let viewport: number[] = [];
  await expect.poll(async () => {
    const f = await frameFacts(page);
    viewport = f.viewport;
    return [f.box[0] - f.viewport[0], f.box[1] - f.viewport[1]];
  }).toEqual([32, 32]);
  await expect(page.locator(".vp-readout")).toHaveText(`${viewport[0]} × ${viewport[1]}`);
});

test("a full layout gets none: it is a whole page", async ({ page }) => {
  await gotoComponentReady(page, "layouts/article-shell");
  await expect(page.locator(".stage-view")).toHaveAttribute("data-layout", "full");
  expect((await frameFacts(page)).padding).toEqual(["0px", "0px", "0px", "0px"]);
});

test("the frame takes the document's ground, so the inset is the component's own page", async ({ page }) => {
  await gotoComponentReady(page, "atoms/grounded");
  await expect.poll(async () => (await frameFacts(page)).background).toBe("rgb(245, 240, 228)");
  // And back to the frame's own Canvas for a document with no ground.
  await gotoComponentReady(page, "atoms/button");
  await expect.poll(async () => (await frameFacts(page)).background).toBe("rgb(255, 255, 255)");
});
