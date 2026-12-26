import { planner, testIncludes } from "../../.github/scripts/config.ts"
import { defineConfig } from "vitest/config"
import { config } from "./src/config.ts"

export default defineConfig({
  test: {
    maxWorkers: config.vitestWorkers,
    // Turbo hands its remote cache settings to every task, and a test that starts Turbo must not reach that server.
    env: { TURBO_CACHE: "local:rw" },
    include: process.env.REVIEW_DESK_PLANNER_TESTS === "1"
      ? [planner.discovery.affected + "/**/*.{test,spec}.?(c|m)[jt]s?(x)"]
      : testIncludes("packages/test-kit"),
  },
})
