import tsconfig from "./tsconfig.json" with { type: "json" }
import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { webBuildConfig } from "./build-options.ts"

const [source] = tsconfig.compilerOptions.paths["@/*"]
if (!source?.endsWith("/*")) throw new Error("Expected a web source directory wildcard")

export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  resolve: {
    alias: [
      { find: "@", replacement: resolve(import.meta.dirname, source.slice(0, -2)) },
      { find: /^react-compiler-runtime$/, replacement: "react/compiler-runtime" },
    ],
  },
}))
