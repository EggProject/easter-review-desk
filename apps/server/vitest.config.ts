import { config } from "../../packages/test-kit/src/config.ts"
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
