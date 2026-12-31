import { config } from "@easter-review-desk/browser-harness/config"
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    maxWorkers: config.vitestWorkers,
    deps: {
      optimizer: {
        ssr: { enabled: true, include: ["effect", "effect/http", "effect/testing", "effect/sql", "@effect/sql-pg"] },
      },
    },
  },
})
