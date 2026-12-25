// Where the X-ray overlay puts its labels (placeLabels): on each frame's top-left corner, and never over another label,
// however small or close together the parts are.
import { describe, expect, it } from "vitest";
import { placeLabels, type XrayBox } from "../src/storefront/xray-overlay.js";

const LABEL = { w: 120, h: 18 };
const BOUNDS = { left: 0, right: 900 };
const meets = (a: XrayBox, b: XrayBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const noneMeet = (boxes: XrayBox[]): void => {
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(meets(a, b), JSON.stringify([a, b])).toBe(false);
};

describe("an X-ray label", () => {
  it("sits on its frame's top-left corner, above the top edge", () => {
    expect(placeLabels([{ x: 40, y: 100, w: 600, h: 80 }], [LABEL], BOUNDS, 4)).toEqual([{ x: 40, y: 82, w: 120, h: 18 }]);
  });

  it("goes inside the frame at the top of the page, where there is no room above", () => {
    expect(placeLabels([{ x: 0, y: 6, w: 600, h: 80 }], [LABEL], BOUNDS, 4)).toEqual([{ x: 0, y: 6, w: 120, h: 18 }]);
  });

  it("slides right along the edge past a label on the same corner (a part as large as the one around it)", () => {
    const frame = { x: 40, y: 100, w: 600, h: 80 };
    const [outer, inner] = placeLabels([frame, frame], [LABEL, { w: 90, h: 18 }], BOUNDS, 4);
    expect(outer).toEqual({ x: 40, y: 82, w: 120, h: 18 });
    expect(inner).toEqual({ x: 164, y: 82, w: 90, h: 18 });
  });

  it("covers no other label for small parts side by side, each at its own part's left edge", () => {
    const chips = [0, 1, 2, 3].map(i => ({ x: 40 + i * 26, y: 200, w: 22, h: 24 }));
    const boxes = placeLabels(chips, chips.map(() => LABEL), BOUNDS, 4);
    noneMeet(boxes);
    expect(boxes.map(b => b.x)).toEqual(chips.map(c => c.x));
    // One row each, upwards from the first: none inside a part narrower than its label.
    expect(boxes.map(b => b.y)).toEqual([182, 164, 146, 128]);
  });

  it("covers no other label for a placed part right under a part the layout includes", () => {
    const frames = [{ x: 40, y: 100, w: 600, h: 80 }, { x: 40, y: 180, w: 600, h: 80 }, { x: 40, y: 260, w: 600, h: 40 }];
    const boxes = placeLabels(frames, frames.map(() => LABEL), BOUNDS, 4);
    noneMeet(boxes);
    expect(boxes.map(b => [b.x, b.y])).toEqual([[40, 82], [40, 162], [40, 242]]);
  });

  it("stays inside the page's width", () => {
    expect(placeLabels([{ x: 850, y: 100, w: 40, h: 40 }], [LABEL], BOUNDS, 4)).toEqual([{ x: 780, y: 82, w: 120, h: 18 }]);
  });

  it("covers no other label in a crowd: many parts on one spot", () => {
    const frames = Array.from({ length: 12 }, () => ({ x: 10, y: 30, w: 50, h: 20 }));
    noneMeet(placeLabels(frames, frames.map(() => LABEL), BOUNDS, 4));
  });
});
