// The package suite's `test`: Playwright's, with one automatic fixture, as storefront-bench's (fixtures.ts there).
// The specs of the `package` project share one pd dev (playwright.config.ts), and a spec's cleanup writes into the
// bench: reload.spec.ts restores nine files, removes a component and rebuilds the helpers in its afterAll. Without a
// wait the next spec's first request met pd dev still handling those changes (#146). Before each test this asks the
// server to settle (POST /_pd/__test/settle, served with PD_TEST_HOOKS=1; watch.ts settle): it answers once every
// change made so far is handled. How long that took is recorded on the test, as a `settle` annotation.
import { test as base, expect } from "@playwright/test";

const DEV = `http://localhost:${process.env["PB_DEV_PORT"] ?? "4800"}`;

export const test = base.extend<{ settled: void }>({
  settled: [async ({ request }, use, info) => {
    if (info.project.name === "package") {
      const started = Date.now();
      const res = await request.post(`${DEV}/_pd/__test/settle`);
      if (res.status() !== 204) throw new Error(`settle answered ${res.status()}: ${await res.text()}`);
      info.annotations.push({ type: "settle", description: `${Date.now() - started} ms` });
    }
    await use();
  }, { auto: true }],
});
export { expect };
