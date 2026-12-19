import { resolve } from "node:path"
import { defineConfig } from "vitest/config"

// Match WXT's default source alias.
export default defineConfig({
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
})
