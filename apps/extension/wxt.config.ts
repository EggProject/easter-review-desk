import { themePlugin } from "@easter-review-desk/theme-boot/vite/plugin"
import { sourceDirectory } from "@easter-review-desk/extension-sign-in/source"
import tsconfig from "./tsconfig.json" with { type: "json" }
import { config } from "./src/config/settings.ts"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"
import { defineConfig } from "wxt"

const settingsFile = fileURLToPath(new URL("./src/config/settings.ts", import.meta.url))

const icons = {
  16: "icon/16.png",
  32: "icon/32.png",
  48: "icon/48.png",
  128: "icon/128.png",
}

export default defineConfig({
  srcDir: sourceDirectory(tsconfig.compilerOptions.paths),
  browser: config.browser,
  // The controllers receive browser and storage as arguments. Parse that scope before injecting WXT imports.
  imports: { parser: "acorn" },
  manifestVersion: 3,
  manifest: {
    name: "Review Desk",
    minimum_chrome_version: "148",
    message_serialization: "structured_clone",
    // A release passes its own version. Every other build keeps this one.
    version: process.env["REVIEW_DESK_EXTENSION_VERSION"] ?? "0.1.0",
    host_permissions: [...config.hostPermissions],
    permissions: [...config.permissions],
    icons,
    action: { default_title: "Review Desk", default_icon: icons },
  },
  zip: { artifactTemplate: "review-desk-chrome-extension.zip" },
  vite: () => ({
    define: { __LIVE_HOLD_INPUT_WHILE_DRAFT__: config.holdInputWhileDraft },
    plugins: [
      {
        // The build has decoded the settings, so the scripts hold plain values and no decoder.
        name: "extension-settings",
        enforce: "pre",
        load(id) {
          return id === settingsFile ? `export const config = ${JSON.stringify(config)}` : undefined
        },
      },
      {
        ...themePlugin({ boot: "external", initialMode: "dark" }),
        // WXT also runs Vite to discover entrypoints on the server, using the project root as its cache.
        apply: ({ environments, build }) => environments?.inline?.consumer !== "server" && !build?.lib,
      },
      {
        name: "extension-page-translations",
        apply: ({ build }, { command }) => command === "build" && !build?.lib,
        config() {
          const groups = [
            {
              name: "translations",
              test: /[\\/](?:node_modules[\\/]i18next|packages[\\/]translation-catalogues[\\/]src[\\/]locales)[\\/]/,
            },
          ]
          return { build: { rolldownOptions: { output: { codeSplitting: { groups } } } } }
        },
      },
      react(),
      tailwindcss(),
    ],
  }),
})
