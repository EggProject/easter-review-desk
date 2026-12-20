import { sourceDirectory } from "./src/config/source.ts"
import { config } from "./src/config/settings.ts"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "wxt"

export default defineConfig({
  srcDir: sourceDirectory,
  browser: config.browser,
  manifestVersion: 3,
  manifest: {
    name: "Review Desk",
    version: "0.1.0",
    host_permissions: [...config.hostPermissions],
    permissions: [...config.permissions],
    action: { default_title: "Review Desk" },
  },
  vite: () => ({ plugins: [react(), tailwindcss()] }),
})
