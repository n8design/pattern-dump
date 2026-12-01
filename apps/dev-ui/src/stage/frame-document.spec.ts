import { afterEach, describe, expect, it, vi } from "vitest";
import { crossfade, showDocument, type Transition } from "./frame-document.js";

/** A transition whose updates run only when `run()` is called, as a browser runs them after the next frame. */
function lateTransition(): { transition: Transition; run: () => void } {
  const updates: (() => void)[] = [];
  return { transition: update => { updates.push(update); }, run: () => { updates.splice(0).forEach(u => u()); } };
}

describe("showDocument", () => {
  it("writes at once without a transition", () => {
    const frame = { srcdoc: "" };
    showDocument(frame, "a");
    expect(frame.srcdoc).toBe("a");
  });

  it("writes through a transition when its update runs", () => {
    const frame = { srcdoc: "old" };
    const late = lateTransition();
    showDocument(frame, "new", late.transition);
    expect(frame.srcdoc).toBe("old");
    late.run();
    expect(frame.srcdoc).toBe("new");
  });

  it("drops a transition's write that runs after a newer document was put in directly (#171)", () => {
    const frame = { srcdoc: "" };
    const late = lateTransition();
    showDocument(frame, "taken before the change", late.transition);
    showDocument(frame, "fetched again, with the change");
    late.run();
    expect(frame.srcdoc).toBe("fetched again, with the change");
  });

  it("drops the older of two transitions' writes, whichever order they run in", () => {
    const frame = { srcdoc: "" };
    const first = lateTransition();
    const second = lateTransition();
    showDocument(frame, "first", first.transition);
    showDocument(frame, "second", second.transition);
    second.run();
    first.run();
    expect(frame.srcdoc).toBe("second");
  });

  it("keeps frames apart: a newer document in one frame drops nothing in another", () => {
    const a = { srcdoc: "" };
    const b = { srcdoc: "" };
    const late = lateTransition();
    showDocument(a, "a", late.transition);
    showDocument(b, "b");
    late.run();
    expect(a.srcdoc).toBe("a");
    expect(b.srcdoc).toBe("b");
  });
});

describe("crossfade", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  /** A browser with View Transitions that aborts every one, as Chromium does in a hidden tab: the update still runs,
   *  `ready` and `finished` reject. */
  function aborting(hidden: boolean): { started: number } {
    const seen = { started: 0 };
    const aborted = (): Promise<void> => Promise.reject(new DOMException("Transition was aborted", "InvalidStateError"));
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", {
      hidden,
      startViewTransition: (update: () => void) => {
        seen.started++;
        update();
        return { ready: aborted(), finished: aborted(), updateCallbackDone: Promise.resolve() };
      },
    });
    return seen;
  }

  it("writes at once in a hidden tab, with no transition", () => {
    const seen = aborting(true);
    const frame = { srcdoc: "" };
    showDocument(frame, "new", crossfade());
    expect(frame.srcdoc).toBe("new");
    expect(seen.started).toBe(0);
  });

  it("writes, and leaves no rejection uncaught, when the browser aborts the transition", async () => {
    const seen = aborting(false);
    const uncaught: unknown[] = [];
    const onUnhandled = (reason: unknown): void => { uncaught.push(reason); };
    process.on("unhandledRejection", onUnhandled);
    try {
      const frame = { srcdoc: "" };
      showDocument(frame, "new", crossfade());
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(frame.srcdoc).toBe("new");
      expect(seen.started).toBe(1);
      expect(uncaught).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
