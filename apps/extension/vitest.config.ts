import { sourceDirectory } from "@easter-review-desk/extension-sign-in/source"
import tsconfig from "./tsconfig.json" with { type: "json" }
import { resolve } from "node:path"
import { testIncludes } from "../../.github/scripts/config.ts"
import { defineConfig } from "vitest/config"

// Match WXT's default source alias.
export default defineConfig({
  test: { include: testIncludes("apps/extension") },
  resolve: { alias: { "@": resolve(import.meta.dirname, sourceDirectory(tsconfig.compilerOptions.paths)) } },
})
