import { test, expect } from "@playwright/test";
import { gotoComponent } from "./helpers.js";

// A preview whose content ends part-way into a pixel gets a frame rounded up, never down: a frame 0.375px too short
// scrolls by that much, which shows a scrollbar and, in Safari, draws the frame as its own layer and drops the
// colour-vision filter (#379). Page zoom on a 2x screen is the device scale factor times the zoom.

for (const zoom of [1, 1.1, 1.25, 1.5, 1.75]) {
  test.describe(`page zoom ${Math.round(zoom * 100)}%`, () => {
    test.use({ deviceScaleFactor: 2 * zoom });

    test("a preview that grows to end part-way into a pixel gets a frame that holds all of it", async ({ page }) => {
      await gotoComponent(page, "atoms/button");
      const frame = page.locator("#preview-frame");
      // A frame is fitted taller, never shorter (scrollHeight never reports less than the frame), so the content
      // grows: to the frame's height plus 13.375px. The preview's own observer reports the new height.
      const content = await frame.evaluate((f: HTMLIFrameElement) => {
        const d = f.contentDocument!;
        const target = d.documentElement.clientHeight + 13.375;
        d.documentElement.style.margin = "0";
        d.body.style.margin = "0";
        d.body.replaceChildren(Object.assign(d.createElement("div"), { style: `height:${target}px` }));
        return target;
      });
      await expect.poll(() => frame.evaluate((f: HTMLIFrameElement) => {
        const root = f.contentDocument!.documentElement;
        return { content: root.getBoundingClientRect().height, frame: root.clientHeight, scrolls: root.scrollHeight > root.clientHeight };
      })).toEqual({ content, frame: Math.ceil(content), scrolls: false });
    });
  });
}
