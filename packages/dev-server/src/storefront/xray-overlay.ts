// The X-ray switch and overlay (`site.xray: true`): a button on every site page that frames each marked part
// (data-pd-xray, xray.ts) and names its component, in pd dev and in pd build.
//
//   - The switch: a <button data-pd-xray-switch hidden> the skin places where it wants it. The page's loader script
//     shows it and sets aria-pressed. A page with none gets the core's own button, fixed in the window's corner. Both
//     exist for scripting only: the skin's stays hidden without it, and the core's is made by the script.
//   - The overlay: /_pd/xray.js, a module the loader imports on the first press, so a page that never turns X-ray on
//     loads none of it. Once on, it stays on for the session (sessionStorage): the next page imports it right away.
//     Escape turns it off, after an open dialog or popover of the page has had it. It draws into a layer of its own over the page and changes no element of the page itself.
//   - A frame is two lines next to each other: the accent inside and a companion of the opposite lightness outside, so
//     at least one of them stands out 3:1 from any ground, light, dark or a photo. A label is the component's id, set
//     solid in the accent on the frame's top-left corner, at 4.5:1 or more. It links to the component in the workbench
//     when the site has one (site.workbenchUrl), and is plain text without.
//   - Parts side by side in one parent with the same id (four chips in a row) share one label on the first: "id ×4",
//     read as "id, 4 times". Each part keeps its own frame.
//   - Labels never cover each other (placeLabels): one that would slides right along its frame, or takes the next free
//     row: inside the frame, above it, under it. They keep clear of every frame's lines where any row allows.

import { createHash } from "node:crypto";

/** The overlay module, a file of the site's own _pd/ (pd build writes it when site.xray is on). */
export const XRAY_SCRIPT = "/_pd/xray.js";
/** The attribute of the skin's switch. */
export const XRAY_SWITCH = "data-pd-xray-switch";
/** The sessionStorage key that keeps X-ray on from one page to the next. */
export const XRAY_SESSION_KEY = "pd-xray";

/** A box in the overlay layer's coordinates, in CSS pixels. */
export interface XrayBox { x: number; y: number; w: number; h: number }

/**
 * Where each label goes, in the order of `anchors` (the document's): `anchors[i]` is the frame label i names. A label
 * starts at its frame's left edge, so it stays next to the corner it names, and takes the first free row of these:
 * above the frame's top edge; inside the frame, from its top, row by row down (only in a frame at least as wide as the
 * label); above that again, row by row up; under the frame, row by row down. In a row, a label that would cover one
 * placed before it slides right past it, as long as it still ends over its frame (a frame narrower than its label:
 * only at the left edge). So no label ever covers another. A free spot also keeps `edge` clear of every line of
 * `frames` (all frames drawn, the anchors among them), so a small part keeps all four sides visible; only where no
 * row has such a spot does a label cross a line. `left` and `right` bound every label; `gap` is the space kept between
 * two labels side by side.
 */
export function placeLabels(anchors: readonly XrayBox[], sizes: readonly { w: number; h: number }[],
  bounds: { left: number; right: number }, gap: number, edge = 0, frames: readonly XrayBox[] = anchors): XrayBox[] {
  const placed: XrayBox[] = [];
  const meets = (a: XrayBox, b: XrayBox): boolean =>
    a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h && b.y < a.y + a.h;
  /** Whether a label in `a` lies over one of frame `f`'s lines: it reaches into the frame grown by `edge` without
   *  lying inside the frame shrunk by `edge`. */
  const crosses = (a: XrayBox, f: XrayBox): boolean =>
    a.x < f.x + f.w + edge && f.x - edge < a.x + a.w && a.y < f.y + f.h + edge && f.y - edge < a.y + a.h
    && !(a.x >= f.x + edge && a.x + a.w <= f.x + f.w - edge && a.y >= f.y + edge && a.y + a.h <= f.y + f.h - edge);
  const at = (x: number, y: number, w: number, h: number): XrayBox =>
    ({ x: Math.max(bounds.left, Math.min(x, bounds.right - w)), y, w, h });
  /** The label in row `y`, slid right along the frame past the labels it meets; undefined when it can't be free (with
   *  `clear`, also when its spot lies over a frame's line). */
  const inRow = (f: XrayBox, x0: number, y: number, w: number, h: number, clear: boolean): XrayBox | undefined => {
    for (let x = x0; x + w <= x0 + Math.max(f.w, w);) {
      const box = at(x, y, w, h);
      const blocker = placed.find(p => meets(box, p));
      // A spot over a frame's line: the next row instead.
      if (!blocker) return clear && frames.some(fr => crosses(box, fr)) ? undefined : box;
      x = Math.max(x + 1, blocker.x + blocker.w + gap);
    }
    return undefined;
  };
  return anchors.map((f, i) => {
    const { w, h } = sizes[i]!;
    const rows: [x: number, y: number][] = [];
    const above = f.y - edge - h;
    if (above >= 0) rows.push([f.x, above]);
    if (f.w - 2 * edge >= w) for (let y = f.y + edge; y === f.y + edge || y + h <= f.y + f.h - edge; y += h) rows.push([f.x + edge, y]);
    for (let y = above - h; y >= 0; y -= h) rows.push([f.x, y]);
    for (let n = 0; n < anchors.length + 1; n++) rows.push([f.x, f.y + f.h + edge + n * h]);
    for (const clear of [true, false]) for (const [x, y] of rows) {
      const box = inRow(f, x, y, w, h, clear);
      if (box) { placed.push(box); return box; }
    }
    const corner = at(rows[0]![0], rows[0]![1], w, h);
    placed.push(corner);
    return corner;
  });
}

/** The overlay's look. Every colour is a token with a light and a dark value; the layer takes the page's
 *  color-scheme. Positions and sizes are the script's, from each part's box. */
const OVERLAY_CSS = [
  "[data-pd-xray-layer]{--pd-xray-edge:light-dark(oklch(0.38 0.16 255),oklch(0.85 0.09 255));"
    + "--pd-xray-companion:light-dark(oklch(0.99 0 0),oklch(0.16 0 0));"
    + "position:absolute;left:0;top:0;inline-size:0;block-size:0;z-index:2147483646;pointer-events:none}",
  "[data-pd-xray-layer] .pd-xray-frame{position:absolute;box-sizing:border-box;margin:0;"
    + "border:0.0625rem solid var(--pd-xray-edge);outline:0.0625rem solid var(--pd-xray-companion)}",
  "[data-pd-xray-layer] .pd-xray-label{position:absolute;box-sizing:border-box;margin:0;padding:0.0625rem 0.375rem;"
    + "font:600 0.75rem/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:normal;word-spacing:normal;"
    + "text-transform:none;text-indent:0;text-decoration:none;white-space:nowrap;"
    + "color:var(--pd-xray-companion);background:var(--pd-xray-edge);outline:0.0625rem solid var(--pd-xray-companion);"
    + "pointer-events:auto}",
  "[data-pd-xray-layer] .pd-xray-sr{position:absolute;inline-size:0.0625rem;block-size:0.0625rem;overflow:hidden;"
    + "clip-path:inset(50%);white-space:nowrap}",
  "[data-pd-xray-layer] a.pd-xray-label:hover{text-decoration:underline}",
  "[data-pd-xray-layer] a.pd-xray-label:focus-visible{outline:0.125rem solid var(--pd-xray-edge);outline-offset:0.125rem}",
].join("\n");

/**
 * The overlay, in the browser: `show(workbench)` frames and labels every marked part, and redraws when the window or
 * the page changes size; `hide()` takes it all away again. `workbench` is the workbench's address (ending in "/"), or
 * null for plain labels.
 */
export function createXrayOverlay(place: typeof placeLabels, css: string): { show(workbench: string | null): void; hide(): void } {
  let layer: HTMLElement | null = null;
  let style: HTMLStyleElement | null = null;
  let observer: ResizeObserver | null = null;
  let pending = 0;
  let link: string | null = null;
  const draw = (): void => {
    pending = 0;
    if (!layer) return;
    // A redraw makes new labels: the one a keyboard user is on gets the focus back.
    const focused = [...layer.querySelectorAll(".pd-xray-label")].indexOf(document.activeElement as Element);
    layer.replaceChildren();
    const origin = layer.getBoundingClientRect();
    const frames: XrayBox[] = [];
    // One label per group: parts side by side in one parent with the same id share the first one's label.
    const groups: { anchor: XrayBox; id: string; parent: Element | null; count: number }[] = [];
    document.querySelectorAll("[data-pd-xray]").forEach(part => {
      const r = part.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const box = { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
      const frame = document.createElement("div");
      frame.className = "pd-xray-frame";
      frame.setAttribute("aria-hidden", "true");
      frame.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px`;
      layer!.append(frame);
      frames.push(box);
      const id = part.getAttribute("data-pd-xray") ?? "";
      const last = groups[groups.length - 1];
      if (last && last.id === id && last.parent === part.parentElement) last.count++;
      else groups.push({ anchor: box, id, parent: part.parentElement, count: 1 });
    });
    const labels = groups.map(g => {
      const label = document.createElement(link === null ? "span" : "a");
      label.className = "pd-xray-label";
      if (link !== null) label.setAttribute("href", `${link}${g.id}/`);
      if (g.count === 1) label.textContent = g.id;
      else {
        // Seen as "id ×4", read as "id, 4 times": one hidden span holds the whole name, so nothing comes between.
        const seen = document.createElement("span");
        seen.setAttribute("aria-hidden", "true");
        seen.textContent = `${g.id} \u00d7${g.count}`;
        const heard = document.createElement("span");
        heard.className = "pd-xray-sr";
        heard.textContent = `${g.id}, ${g.count} times`;
        label.append(seen, heard);
      }
      return label;
    });
    // Every label after every frame, so no frame is drawn over a label.
    layer.append(...labels);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const left = -(origin.left + scrollX);
    const boxes = place(groups.map(g => g.anchor), labels.map(l => {
      // The label's real size, rounded up: offsetWidth/offsetHeight round down, and at large text sizes a row of
      // labels would then reach a fraction of a pixel into the next.
      const r = l.getBoundingClientRect();
      return { w: Math.ceil(r.width), h: Math.ceil(r.height) };
    }), { left, right: left + document.documentElement.scrollWidth }, rem / 4, rem / 8, frames);
    boxes.forEach((b, i) => { labels[i]!.style.cssText = `left:${b.x}px;top:${b.y}px`; });
    if (focused >= 0) labels[focused]?.focus({ preventScroll: true });
  };
  const schedule = (): void => { if (!pending) pending = requestAnimationFrame(draw); };
  return {
    show(workbench) {
      link = workbench;
      if (layer) return;
      style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);
      layer = document.createElement("div");
      layer.setAttribute("data-pd-xray-layer", "");
      document.body.append(layer);
      draw();
      addEventListener("resize", schedule);
      observer = new ResizeObserver(schedule);
      observer.observe(document.body);
      document.querySelectorAll("[data-pd-xray]").forEach(part => observer!.observe(part));
      void document.fonts?.ready.then(schedule);
    },
    hide() {
      removeEventListener("resize", schedule);
      observer?.disconnect();
      if (pending) cancelAnimationFrame(pending);
      layer?.remove();
      style?.remove();
      layer = style = observer = null;
      pending = 0;
    },
  };
}

/** The module served at XRAY_SCRIPT. */
export const XRAY_OVERLAY_JS = `var placeLabels=(${placeLabels.toString()});\n`
  + `var overlay=(${createXrayOverlay.toString()})(placeLabels,${JSON.stringify(OVERLAY_CSS)});\n`
  + `export var show=overlay.show,hide=overlay.hide;\n`;

/** The module's content hash, on the loader's URL, so a browser never keeps another version's copy. */
const OVERLAY_HASH = createHash("sha256").update(XRAY_OVERLAY_JS).digest("hex").slice(0, 10);

/** The core's switch: in the window's bottom corner, on top of the page. Its colours are the overlay's. */
const SWITCH_CSS = "[data-pd-xray-core]{--pd-xray-edge:light-dark(oklch(0.38 0.16 255),oklch(0.85 0.09 255));"
  + "--pd-xray-companion:light-dark(oklch(0.99 0 0),oklch(0.16 0 0));"
  + "position:fixed;inset-block-end:1rem;inset-inline-end:1rem;z-index:2147483647;margin:0;padding:0.375rem 0.75rem;"
  + "font:600 0.75rem/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;cursor:pointer;"
  + "color:var(--pd-xray-edge);background:var(--pd-xray-companion);border:0.0625rem solid var(--pd-xray-edge);"
  + "outline:0.0625rem solid var(--pd-xray-companion)}"
  + "[data-pd-xray-core][aria-pressed=true]{color:var(--pd-xray-companion);background:var(--pd-xray-edge)}"
  + "[data-pd-xray-core]:focus-visible{outline:0.125rem solid var(--pd-xray-edge);outline-offset:0.125rem}";

/**
 * The page's loader: shows the skin's switches (every `[data-pd-xray-switch]`), or adds the core's one when the page
 * has none, and imports the overlay on the first press. aria-pressed says whether X-ray is on. The module is at the
 * site's _pd/, under its base path (<meta name="pd-base-path">). `workbench`: the workbench's address, or undefined
 * for plain labels.
 *
 *   - Escape turns it off and puts the focus on the switch last pressed (else the first one shown), unless an open
 *     dialog or popover is on the page: that one gets Escape first, as does a handler that took the key.
 *   - It stays on for the session (sessionStorage, XRAY_SESSION_KEY), so the next page opens with it on and imports
 *     the overlay right away. Where storage is refused, it is on for this page only.
 */
export function xrayLoaderScript(workbench: string | undefined): string {
  return `<script data-pd-xray-loader>(function(){`
    + `var meta=document.querySelector('meta[name="pd-base-path"]'),base=meta?meta.getAttribute("content"):"/";`
    + `var url=base+${JSON.stringify(`${XRAY_SCRIPT.slice(1)}?v=${OVERLAY_HASH}`)},wb=${JSON.stringify(workbench ?? null)},mod=null,on=false,last=null;`
    + `var key=${JSON.stringify(XRAY_SESSION_KEY)};`
    + `var switches=[].slice.call(document.querySelectorAll("[${XRAY_SWITCH}]"));`
    + `if(!switches.length){var s=document.createElement("style");s.textContent=${JSON.stringify(SWITCH_CSS)};document.head.appendChild(s);`
    + `var b=document.createElement("button");b.type="button";b.textContent="X-ray";b.setAttribute("${XRAY_SWITCH}","");`
    + `b.setAttribute("data-pd-xray-core","");document.body.appendChild(b);switches=[b];}`
    + `var set=function(v){on=v;switches.forEach(function(b){b.setAttribute("aria-pressed",String(v));});`
    + `try{if(v)sessionStorage.setItem(key,"on");else sessionStorage.removeItem(key);}catch(e){}};`
    + `var apply=function(v){set(v);if(!v&&!mod)return;(mod?Promise.resolve(mod):import(url).then(function(m){return mod=m;}))`
    + `.then(function(m){if(on)m.show(wb);else m.hide();},function(e){set(false);console.warn("[pd] the X-ray overlay did not load: "+e);});};`
    + `var shown=function(b){return !b.hidden&&b.getClientRects().length>0;};`
    + `var other=function(){if(document.querySelector("dialog[open]"))return true;try{return !!document.querySelector(":popover-open");}catch(e){return false;}};`
    + `document.addEventListener("keydown",function(e){if(!on||e.key!=="Escape"||e.defaultPrevented||other())return;`
    + `apply(false);var t=last&&shown(last)?last:switches.filter(shown)[0];if(t)t.focus();});`
    + `switches.forEach(function(b){b.hidden=false;b.addEventListener("click",function(){last=b;apply(!on);});});`
    + `var stored=false;try{stored=sessionStorage.getItem(key)==="on";}catch(e){}`
    + `if(stored)apply(true);else set(false);`
    + `})();</script>`;
}
