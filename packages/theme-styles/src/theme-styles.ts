import { isIdentifier } from "@easter-review-desk/theme-registry/config"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import type { ThemeSheet } from "@easter-review-desk/theme-registry/vite/themes-file"
import { globSync } from "node:fs"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"

export function themeSheets(extra: readonly ThemeSheet[]) {
  const registry = themeConfig.themes.map(({ id, file }) => ({ id, file: resolve(import.meta.dirname, "..", file) }))
  for (const { id, file } of extra) {
    if (!isIdentifier(id) || !isAbsolute(file) || !file.endsWith(".css"))
      throw new TypeError("An extra theme needs an id and an absolute CSS path")
    if (registry.some((entry) => entry.id === id || entry.file === file))
      throw new RangeError("Duplicate theme id or file")
    registry.push({ id, file })
  }
  return registry
}

// Include the complete font notices in both distributable builds.
export function fontLicenses(sheets: readonly ThemeSheet[]) {
  return sheets.flatMap(({ id, file }) => {
    const cwd = dirname(file)
    return globSync("assets/fonts/OFL-*.txt", { cwd }).sort().map(path => ({
      file: join(cwd, path),
      output: `licenses/${id}/${basename(path)}`,
    }))
  })
}
