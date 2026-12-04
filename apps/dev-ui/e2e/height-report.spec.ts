// A preview reports its height (pd-height) from its document; the Stage frame keeps the same window across srcdoc
// writes, so a report sent by the document before can arrive once the next one is shown. Only the document the Stage
// last put in the frame sets its height (#265): an older one's report, however late, changes nothing.
import { test, expect } from "@playwright/test";

test("a height report from the frame's previous document doesn't size the next one", async ({ page }) => {
  // Every pd-height the shell receives from the Stage frame, with the component shown when it arrived.
  await page.addInitScript(() => {
    const seen: Array<{ data: unknown; shown: string | null }> = [];
    (window as unknown as { __reports: typeof seen }).__reports = seen;
    window.addEventListener("message", e => {
      const f = document.getElementById("preview-frame") as HTMLIFrameElement | null;
      const data = e.data as { type?: string } | null;
      if (f && e.source === f.contentWindow && data?.type === "pd-height") {
        seen.push({ data, shown: f.contentDocument?.body?.dataset["componentId"] ?? null });
      }
      if (data?.type === "pd-test-done") (window as unknown as { __done: boolean }).__done = true;
    });
  });
  const fitted = () => page.locator("#preview-frame").evaluate(f => (f as HTMLElement).style.getPropertyValue("--vp-h"));

  await page.goto("/atoms/badge");
  await expect.poll(async () => page.evaluate(() =>
    (window as unknown as { __reports: Array<{ shown: string | null }> }).__reports.some(r => r.shown === "atoms/badge"))).toBe(true);
  const badge = await page.evaluate(() =>
    (window as unknown as { __reports: Array<{ data: { height: number }; shown: string | null }> }).__reports
      .filter(r => r.shown === "atoms/badge").at(-1)!.data);

  await page.locator("a.tree-link[href$='/atoms/button']").click();
  await expect(page.locator(".preview-caption")).toHaveText("atoms/button");
  await expect.poll(async () => page.evaluate(() =>
    (window as unknown as { __reports: Array<{ shown: string | null }> }).__reports.some(r => r.shown === "atoms/button"))).toBe(true);
  await expect.poll(fitted).not.toBe("");
  const own = await fitted();

  // Badge's report, arriving late: from the frame's window, now button's document, as a late message does. A
  // message after it, from the same window, says the shell has handled it (messages from one window keep order).
  const stale = { ...badge, height: badge.height + 400 };
  await page.frameLocator("#preview-frame").locator("body").evaluate((_, report) => {
    window.parent.postMessage(report, "*");
    window.parent.postMessage({ type: "pd-test-done" }, "*");
  }, stale);
  await page.waitForFunction(() => (window as unknown as { __done?: boolean }).__done === true);
  expect(await fitted()).toBe(own);
});
