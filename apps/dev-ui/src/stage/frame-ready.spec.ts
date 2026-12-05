import { afterEach, describe, expect, it, vi } from "vitest";
import { CROSSFADE_WAIT_MS, crossfade, showDocument } from "./frame-document.js";
import { frameLoaded, frameMeasured } from "./frame-ready.js";

/** A frame that keeps its attributes, and whose document is whatever was last committed. */
function frame() {
  const attrs: Record<string, string> = {};
  const f = {
    srcdoc: "",
    contentDocument: { name: "initial" } as unknown as Document,
    attrs,
    getAttribute: (n: string) => attrs[n] ?? null,
    setAttribute: (n: string, v: string) => { attrs[n] = v; },
    removeAttribute: (n: string) => { delete attrs[n]; },
    /** The newest write commits: a new document object. */
    commit(): Document { f.contentDocument = { name: `doc ${attrs["data-pd-doc"]}` } as unknown as Document; return f.contentDocument; },
  };
  return f;
}
type F = ReturnType<typeof frame>;
const asIframe = (f: F) => f as unknown as HTMLIFrameElement;

describe("data-pd-ready (#274)", () => {
  it("is set once the document has loaded and its height report was applied, in either order", () => {
    for (const loadFirst of [true, false]) {
      const f = frame();
      showDocument(f, "a");
      const doc = f.attrs["data-pd-doc"];
      const loadedDoc = f.commit();
      if (loadFirst) frameLoaded(asIframe(f), loadedDoc); else frameMeasured(asIframe(f), doc);
      expect(f.attrs["data-pd-ready"]).toBeUndefined();
      if (loadFirst) frameMeasured(asIframe(f), doc); else frameLoaded(asIframe(f), loadedDoc);
      expect(f.attrs["data-pd-ready"]).toBe(doc);
    }
  });

  it("is removed by the next write, and comes back only for the new document", () => {
    const f = frame();
    showDocument(f, "a");
    const a = f.attrs["data-pd-doc"];
    frameLoaded(asIframe(f), f.commit());
    frameMeasured(asIframe(f), a);
    expect(f.attrs["data-pd-ready"]).toBe(a);

    showDocument(f, "b");
    const b = f.attrs["data-pd-doc"];
    expect(f.attrs["data-pd-ready"]).toBeUndefined();
    // The old document's report, late, doesn't count for the new one.
    frameMeasured(asIframe(f), a);
    frameLoaded(asIframe(f), f.commit());
    expect(f.attrs["data-pd-ready"]).toBeUndefined();
    frameMeasured(asIframe(f), b);
    expect(f.attrs["data-pd-ready"]).toBe(b);
  });

  it("is withdrawn when a new document is asked for, before a crossfade writes it (#276 review)", () => {
    const f = frame();
    showDocument(f, "a");
    const a = f.attrs["data-pd-doc"];
    frameLoaded(asIframe(f), f.commit());
    frameMeasured(asIframe(f), a);
    expect(f.attrs["data-pd-ready"]).toBe(a);
    const updates: (() => void)[] = [];
    showDocument(f, "b", update => { updates.push(update); });
    // b isn't written yet: the frame still holds a, whose number still matches data-pd-doc.
    expect(f.attrs["data-pd-doc"]).toBe(a);
    expect(f.attrs["data-pd-ready"]).toBeUndefined();
    // a's own late load, before b is written, doesn't make the frame ready again.
    frameLoaded(asIframe(f), f.contentDocument);
    expect(f.attrs["data-pd-ready"]).toBeUndefined();
    updates.forEach(u => u());
    expect(f.attrs["data-pd-doc"]).not.toBe(a);
  });

  it("does not take the load of the document a write replaced as the new one's", () => {
    const f = frame();
    showDocument(f, "a");
    const loadingA = f.commit();
    showDocument(f, "b");
    const b = f.attrs["data-pd-doc"];
    // a finishes loading after b was written, before b commits; its height report names a's number.
    frameLoaded(asIframe(f), loadingA);
    frameMeasured(asIframe(f), b);
    expect(f.attrs["data-pd-ready"]).toBeUndefined();
    frameLoaded(asIframe(f), f.commit());
    expect(f.attrs["data-pd-ready"]).toBe(b);
  });

  describe("through a crossfade the browser never runs (#276 review)", () => {
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

    it("is ready for the new document once the fallback has written it and it has loaded and been measured", () => {
      vi.useFakeTimers();
      vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
      const never = new Promise<void>(() => {});
      vi.stubGlobal("document", {
        hidden: false,
        startViewTransition: () => ({ ready: never, finished: never, updateCallbackDone: never }),
      });
      const f = frame();
      showDocument(f, "a");
      const a = f.attrs["data-pd-doc"];
      frameLoaded(asIframe(f), f.commit());
      frameMeasured(asIframe(f), a);
      expect(f.attrs["data-pd-ready"]).toBe(a);

      showDocument(f, "b", crossfade());
      expect(f.srcdoc).toBe("a");
      expect(f.attrs["data-pd-ready"]).toBeUndefined();
      vi.advanceTimersByTime(CROSSFADE_WAIT_MS);
      expect(f.srcdoc).toBe("b");
      const b = f.attrs["data-pd-doc"];
      expect(b).not.toBe(a);
      frameLoaded(asIframe(f), f.commit());
      frameMeasured(asIframe(f), b);
      expect(f.attrs["data-pd-ready"]).toBe(b);
    });
  });
});
