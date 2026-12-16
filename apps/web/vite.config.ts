import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { webBuild } from "./src/build-options.ts"

export default defineConfig({
  build: webBuild,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: "@", replacement: resolve(import.meta.dirname, "./src") },
      { find: /^react-compiler-runtime$/, replacement: "react/compiler-runtime" },
    ],
  },
})
