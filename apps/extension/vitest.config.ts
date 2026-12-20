import { sourceDirectory } from "./src/config/source.ts"
import { resolve } from "node:path"
import { testIncludes } from "../../_github/scripts/config.ts"
import { defineConfig } from "vitest/config"

// Match WXT's default source alias.
export default defineConfig({
  test: { include: testIncludes("apps/extension") },
  resolve: { alias: { "@": resolve(import.meta.dirname, sourceDirectory) } },
})
