import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import type { Plugin } from "vite"
import { themeBoot, type InitialMode } from "./boot.ts"
import { fontLicenses, themeSheets, writeThemesFile, type ThemeSheet } from "./themes-file.ts"

export interface ThemeOptions {
  readonly boot: "inline" | "external"
  readonly initialMode: InitialMode
  readonly extraThemes?: readonly ThemeSheet[]
}

const script = "theme-boot.js"

export function themePlugin({ boot, initialMode, extraThemes = [] }: ThemeOptions): Plugin {
  const sheets = themeSheets(extraThemes)
  const external = boot === "external"
  const source = themeBoot(sheets.map(({ id }) => id), initialMode, external)

  return {
    name: "review-desk-theme",
    async config(config) {
      const cacheDir = resolve(config.root ?? ".", config.cacheDir ?? "node_modules/.vite")
      const file = await writeThemesFile(cacheDir, sheets)
      return {
        cacheDir,
        define: { __REVIEW_DESK_EXTRA_THEMES__: JSON.stringify(extraThemes.map(({ id }) => id)) },
        resolve: { alias: { "@easter-review-desk/theme/themes.css": file } },
      }
    },
    transformIndexHtml: {
      order: "post",
      handler() {
        return [{
          tag: "script",
          injectTo: "head-prepend",
          ...(external ? { attrs: { src: `/${script}` } } : { children: source }),
        }]
      },
    },
    generateBundle: {
      order: "post",
      async handler(_, bundle) {
        if (!Object.keys(bundle).some((file) => file.endsWith(".html"))) return
        for (const { file, output } of fontLicenses(sheets)) {
          this.emitFile({ type: "asset", fileName: output, source: await readFile(file) })
        }
        if (external) {
          this.emitFile({ type: "asset", fileName: script, source })
        }
      },
    },
  }
}
