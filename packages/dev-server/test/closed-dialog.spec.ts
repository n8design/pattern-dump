// An example whose markup is only closed dialogs shows nothing (FIX-KIOSK-REAL 6): Kiosk says so under the frame, the
// workbench on the Diagnostics tab. The open state is the component's data's to give, never Pattern Dump's.
import { describe, expect, it } from "vitest";
import { closedDialogOnly } from "../src/closed-dialog.js";

describe("closedDialogOnly", () => {
  it("is true for closed dialogs alone, at the top or inside wrappers with nothing else to show", () => {
    expect(closedDialogOnly(`<dialog class="hoo-dlg"><p>Hello</p></dialog>`)).toBe(true);
    expect(closedDialogOnly(`\n<!-- a sidebar -->\n<div class="wrap"><dialog id="a"></dialog>\n<dialog id="b">x</dialog></div>\n<script>1</script>`)).toBe(true);
  });

  it("is false for an open dialog, for anything shown beside one, and for markup without a dialog", () => {
    expect(closedDialogOnly(`<dialog open><p>Hello</p></dialog>`)).toBe(false);
    expect(closedDialogOnly(`<button type="button">Open</button><dialog></dialog>`)).toBe(false);
    expect(closedDialogOnly(`<dialog></dialog> Some text`)).toBe(false);
    expect(closedDialogOnly(`<div><img src="a.png" alt=""><dialog></dialog></div>`)).toBe(false);
    // A button with no text of its own (an icon drawn by CSS) is shown (review finding 4).
    expect(closedDialogOnly(`<button class="icon-button" aria-label="Open"><span class="icon"></span></button><dialog></dialog>`)).toBe(false);
    expect(closedDialogOnly(`<div class="empty"></div>`)).toBe(false);
    expect(closedDialogOnly(``)).toBe(false);
  });
});
