import { planner, testIncludes } from "../../_github/scripts/config.ts"
import { defineConfig } from "vitest/config"
import { config } from "./src/config.ts"

export default defineConfig({
  test: {
    maxWorkers: config.vitestWorkers,
    include: process.env.REVIEW_DESK_PLANNER_TESTS === "1"
      ? [planner.discovery.affected + "/**/*.{test,spec}.?(c|m)[jt]s?(x)"]
      : testIncludes("packages/test-kit"),
  },
})
