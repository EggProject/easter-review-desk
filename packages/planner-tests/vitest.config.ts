import { testIncludes } from "../../.github/scripts/config.ts"
import { defineConfig } from "vitest/config"
import { config } from "@easter-review-desk/browser-harness/config"

const include = testIncludes("packages/planner-tests")
if (!include) throw new Error("Missing planner test directory")

export default defineConfig({
  test: {
    maxWorkers: config.vitestWorkers,
    // Turbo hands its remote cache settings to every task, and a test that starts Turbo must not reach that server.
    env: { TURBO_CACHE: "local:rw" },
    include,
  },
})
