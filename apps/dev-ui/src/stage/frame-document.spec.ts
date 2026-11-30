import { describe, expect, it } from "vitest";
import { showDocument, type Transition } from "./frame-document.js";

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
