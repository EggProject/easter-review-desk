import { defineConfig } from "wxt"

export default defineConfig({
  browser: "chrome",
  manifestVersion: 3,
  manifest: {
    name: "Review Desk",
    version: "0.1.0",
    host_permissions: ["<all_urls>"],
  },
})
