import { resolve } from "node:path"
import { defineConfig } from "vitest/config"

// The same "@" alias that wxt.config.ts sets for the options page components.
export default defineConfig({
  resolve: { alias: { "@": resolve(import.meta.dirname, "entrypoints/options") } },
})
