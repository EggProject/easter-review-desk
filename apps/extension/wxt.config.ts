import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "wxt"

export default defineConfig({
  srcDir: "src",
  browser: "chrome",
  manifestVersion: 3,
  manifest: {
    name: "Review Desk",
    version: "0.1.0",
    host_permissions: ["<all_urls>"],
    permissions: ["storage", "sidePanel", "scripting"],
    action: { default_title: "Review Desk" },
  },
  vite: () => ({ plugins: [react(), tailwindcss()] }),
})
