import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "wxt"

export default defineConfig({
  browser: "chrome",
  manifestVersion: 3,
  manifest: {
    name: "Review Desk",
    version: "0.1.0",
    host_permissions: ["<all_urls>"],
    permissions: ["storage", "sidePanel", "scripting"],
    action: { default_title: "Review Desk" },
  },
  hooks: {
    "config:resolved": ({ config }) => {
      // WXT sets its default alias after reading the user config.
      config.alias["@"] = resolve(config.root, "entrypoints/options")
    },
  },
  vite: () => ({ plugins: [react(), tailwindcss()] }),
})
