import { test, expect, type Locator, type Page } from "@playwright/test";

// The colour-vision simulation as it is seen: the painted pixels of a preview change under every type at
// severity 1, in every kind of preview the rail's control reaches. The other CVD specs read the filter
// property and the matrix; neither shows that a preview is painted through it. Only the stage's own frame had
// the filter, so the tiles of a gallery and the full-page frame stayed in colour.

const TYPES = ["protanopia", "deuteranopia", "tritanopia", "achromatopsia"] as const;

interface Kind {
  name: string;
  /** Path without the query; `search` is appended with the cvd parameter. */
  path: string;
  search: string;
  /** The frame whose pixels are measured. */
  frame: (page: Page) => Locator;
}

const KINDS: Kind[] = [
  {
    name: "a component on the stage",
    path: "/atoms/cvd-reference", search: "",
    frame: page => page.locator("#preview-frame"),
  },
  {
    name: "a component at full height (data-layout=full, as a layout shows)",
    path: "/atoms/cvd-reference", search: "layout=full",
    frame: page => page.locator("#preview-frame"),
  },
  {
    name: "a tile of a component's variant gallery",
    path: "/atoms/button/variants", search: "",
    frame: page => page.locator("#variants-gallery .gallery-item iframe").first(),
  },
  {
    name: "a tile of a folder's overview gallery",
    path: "/atoms", search: "",
    frame: page => page.locator(".gallery-item:has(a[href$='/atoms/cvd-reference']) iframe"),
  },
  {
    name: "the full-page preview",
    path: "/atoms/cvd-reference", search: "vp=fullscreen",
    frame: page => page.locator("#fullpage-frame"),
  },
];

/** Load `kind` with `cvd` (or none) and return the frame's painted pixels as a PNG. */
async function shot(page: Page, kind: Kind, cvd: string | null): Promise<Buffer> {
  const params = [kind.search, cvd ? `cvd=${cvd}` : ""].filter(Boolean).join("&");
  await page.goto(`${kind.path}${params ? `?${params}` : ""}`);
  const frame = kind.frame(page);
  await expect(frame).toBeVisible();
  // The frame's document is loaded and painted with its styles before the pixels are read.
  await expect.poll(() => frame.evaluate(async (f: HTMLIFrameElement) => {
    const doc = f.contentDocument;
    if (doc?.readyState !== "complete" || (doc.body?.childElementCount ?? 0) === 0) return false;
    await doc.fonts.ready;
    return true;
  })).toBe(true);
  // The same part of the frame every time: its top at the top of its scroll container.
  await frame.evaluate((f: HTMLIFrameElement) => f.scrollIntoView({ block: "start", inline: "nearest" }));
  // A tile takes its content's height once it has loaded: the size settles before the pixels are read.
  let last = "";
  await expect.poll(async () => {
    const box = await frame.boundingBox();
    const now = box ? `${box.width}x${box.height}` : "";
    const stable = now !== "" && now === last;
    last = now;
    return stable;
  }, { intervals: [250] }).toBe(true);
  // Only the part of the frame its scroll container shows: a tall tile runs under the dock, whose pixels are not
  // the preview's.
  const clip = await frame.evaluate((f: HTMLIFrameElement) => {
    let r = f.getBoundingClientRect();
    const cut = (o: DOMRect): DOMRect => {
      const x = Math.max(r.left, o.left), y = Math.max(r.top, o.top);
      return new DOMRect(x, y, Math.min(r.right, o.right) - x, Math.min(r.bottom, o.bottom) - y);
    };
    for (let el = f.parentElement; el; el = el.parentElement) {
      if (getComputedStyle(el).overflow !== "visible") r = cut(el.getBoundingClientRect());
    }
    r = cut(new DOMRect(0, 0, innerWidth, innerHeight));
    return { x: Math.ceil(r.x), y: Math.ceil(r.y), width: Math.floor(r.width), height: Math.floor(r.height) };
  });
  expect(clip.width * clip.height, `${kind.name} shows on screen`).toBeGreaterThan(10_000);
  return page.screenshot({ clip, animations: "disabled" });
}

/** Share of pixels that differ by more than a rounding step in any channel, and the colourful share of `a`. */
async function compare(page: Page, a: Buffer, b: Buffer): Promise<{ sizes: string; changed: number; colourful: number }> {
  return page.evaluate(async ([a64, b64]) => {
    const pixels = async (b64: string): Promise<{ size: string; data: Uint8ClampedArray }> => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const x = c.getContext("2d")!;
      x.drawImage(img, 0, 0);
      return { size: `${img.width}x${img.height}`, data: x.getImageData(0, 0, img.width, img.height).data };
    };
    const [ia, ib] = [await pixels(a64), await pixels(b64)];
    const sizes = `${ia.size} ${ib.size}`;
    if (ia.size !== ib.size) return { sizes, changed: NaN, colourful: NaN };
    const [pa, pb] = [ia.data, ib.data];
    let changed = 0, colourful = 0;
    for (let i = 0; i < pa.length; i += 4) {
      if (Math.abs(pa[i] - pb[i]) > 8 || Math.abs(pa[i + 1] - pb[i + 1]) > 8 || Math.abs(pa[i + 2] - pb[i + 2]) > 8) changed++;
      if (Math.max(pa[i], pa[i + 1], pa[i + 2]) - Math.min(pa[i], pa[i + 1], pa[i + 2]) > 32) colourful++;
    }
    const n = pa.length / 4;
    return { sizes, changed: changed / n, colourful: colourful / n };
  }, [a.toString("base64"), b.toString("base64")] as [string, string]);
}

for (const kind of KINDS) {
  test(`every simulation type at severity 1 changes the painted pixels of ${kind.name}`, async ({ page }) => {
    const plain = await shot(page, kind, null);
    // Without colour in the preview there is nothing for a simulation to change: the fixture would prove nothing.
    expect((await compare(page, plain, plain)).colourful, "the preview without simulation has colour").toBeGreaterThan(0.005);
    // Loaded again without a simulation, the frame paints the same pixels: a change below is the simulation's,
    // not a shift in layout or scroll.
    const again = await compare(page, plain, await shot(page, kind, null));
    expect(again.sizes.split(" ")[1], `${kind.name} paints at the same size when loaded again`).toBe(again.sizes.split(" ")[0]);
    expect(again.changed, `${kind.name} paints the same pixels when loaded again`).toBeLessThan(0.001);

    for (const type of TYPES) {
      const simulated = await shot(page, kind, `${type}:1`);
      const { sizes, changed } = await compare(page, plain, simulated);
      // The same frame at the same size, or the comparison is of two different things.
      expect(sizes.split(" ")[1], `${type}:1 paints ${kind.name} at the same size`).toBe(sizes.split(" ")[0]);
      expect(changed, `${type}:1 changes the pixels of ${kind.name}`).toBeGreaterThan(0.005);
    }
  });
}
