import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    // Plain text in every spied or spawned console line: Nx sets FORCE_COLOR=true for each task (and Node then
    // colours a pipe). Not NO_COLOR: FORCE_COLOR beats it, with a warning on stderr.
    env: { FORCE_COLOR: "0" },
    // A temporary cache folder for the run: the scratch folders of the projects the tests audit go there.
    globalSetup: ["../../test-support/scratch-cache.ts"],
    // Half the machine's CPUs as workers (#194). Many specs here start a pd dev, a pd build, a worker pool or a browser
    // of their own, so a worker per CPU asks for more CPU than there is. Measured on 16 logical CPUs, the whole suite:
    // the default pool took 78 s and 728 s of summed test time, the slowest storefront-query test 2.2 s (3.2 s with
    // the other packages' tests beside it, and over its 5 s limit in gates runs); half the CPUs took 85 s, 428 s, and
    // 0.8 s (0.3 s). The tail shrinks, not the wall time.
    maxWorkers: "50%",
  },
});
