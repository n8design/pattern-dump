import { afterEach, describe, expect, it, vi } from "vitest";
import { CROSSFADE_WAIT_MS, crossfade, fromShownDocument, showAgain, showDocument, type Transition } from "./frame-document.js";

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

  /** A browser with View Transitions that holds every update until `run()`: a frame never captured, as a starved
   *  runner may leave it. */
  function holding(): { run: () => void; started: () => number } {
    const updates: (() => void)[] = [];
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", {
      hidden: false,
      startViewTransition: (update: () => void) => {
        updates.push(update);
        const never = new Promise<void>(() => {});
        return { ready: never, finished: never, updateCallbackDone: never };
      },
    });
    return { run: () => { updates.splice(0).forEach(u => u()); }, started: () => updates.length };
  }

  it("writes the document itself when the transition hasn't run its update within CROSSFADE_WAIT_MS (#146)", () => {
    vi.useFakeTimers();
    try {
      const vt = holding();
      const frame = { srcdoc: "old" };
      showDocument(frame, "new", crossfade());
      expect(vt.started()).toBe(1);
      expect(frame.srcdoc).toBe("old");
      vi.advanceTimersByTime(CROSSFADE_WAIT_MS);
      expect(frame.srcdoc).toBe("new");
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes once: a transition's update after the fallback leaves the document alone, and the reverse", () => {
    vi.useFakeTimers();
    try {
      const vt = holding();
      const writes: string[] = [];
      const frame = { get srcdoc() { return writes.at(-1) ?? ""; }, set srcdoc(v: string) { writes.push(v); } };
      showDocument(frame, "late", crossfade());
      vi.advanceTimersByTime(CROSSFADE_WAIT_MS);
      // Written by the fallback, before the transition ran its update.
      expect(writes).toEqual(["late"]);
      vt.run();
      showDocument(frame, "prompt", crossfade());
      vt.run();
      vi.advanceTimersByTime(CROSSFADE_WAIT_MS);
      expect(writes).toEqual(["late", "prompt"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes at once with reduced motion, with no transition", () => {
    const seen = aborting(false);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const frame = { srcdoc: "" };
    showDocument(frame, "new", crossfade());
    expect(frame.srcdoc).toBe("new");
    expect(seen.started).toBe(0);
  });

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

describe("fromShownDocument (#265)", () => {
  /** A frame that keeps its data-pd-doc, as an iframe does. */
  const frame = () => {
    const attrs: Record<string, string> = {};
    return { srcdoc: "", attrs, setAttribute(name: string, value: string) { attrs[name] = value; } };
  };

  it("numbers each document written, before its srcdoc, and takes reports from that one only", () => {
    const f = frame();
    showDocument(f, "a");
    const a = f.attrs["data-pd-doc"];
    showDocument(f, "b");
    const b = f.attrs["data-pd-doc"];
    expect(a).not.toBe(b);
    expect(fromShownDocument(f, b)).toBe(true);
    expect(fromShownDocument(f, a)).toBe(false);
    expect(fromShownDocument(f, null)).toBe(false);
  });

  it("once a newer document is asked for, not the shown one's reports either, though its write is still to come", () => {
    const f = frame();
    showDocument(f, "shown");
    const shown = f.attrs["data-pd-doc"];
    const late = lateTransition();
    showDocument(f, "next", late.transition);
    expect(fromShownDocument(f, shown)).toBe(false);
    late.run();
    expect(fromShownDocument(f, f.attrs["data-pd-doc"])).toBe(true);
  });

  it("a frame it never wrote takes any report", () => {
    expect(fromShownDocument(frame(), null)).toBe(true);
    expect(fromShownDocument(frame(), "3")).toBe(true);
  });
});

describe("showAgain (#275 review)", () => {
  it("reloads the document last asked for, not the one still shown while a crossfade's write is to come", () => {
    const frame = { srcdoc: "" };
    showDocument(frame, "shown");
    const late = lateTransition();
    showDocument(frame, "next", late.transition);
    showAgain(frame);
    expect(frame.srcdoc).toBe("next");
    late.run();
    expect(frame.srcdoc).toBe("next");
  });

  it("a frame it never wrote reloads what it holds", () => {
    const frame = { srcdoc: "held" };
    showAgain(frame);
    expect(frame.srcdoc).toBe("held");
  });
});
