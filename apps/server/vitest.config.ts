import { config } from "@easter-review-desk/browser-harness/config"
import { configDefaults, defineConfig } from "vitest/config"
import settings from "./config.json" with { type: "json" }

const { database } = settings.tests
// The PGlite run skips the files that test SQLite itself or start the production entry on its SQLite store.
const pglite = process.env[database.variable] === database.pglite

export default defineConfig({
  test: {
    maxWorkers: config.vitestWorkers,
    exclude: [...configDefaults.exclude, ...(pglite ? database.sqliteOnly : [])],
    deps: {
      optimizer: {
        ssr: { enabled: true, include: ["effect", "effect/http", "effect/testing", "effect/sql", "@effect/sql-pg"] },
      },
    },
  },
})
