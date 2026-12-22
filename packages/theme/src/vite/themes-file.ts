import { createHash, randomUUID } from "node:crypto"
import { globSync } from "node:fs"
import { mkdir, rename, rm, writeFile } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import { isIdentifier, themeConfig, type Theme } from "../config.ts"

export type ThemeSheet = Pick<Theme, "id" | "file">

export function themeSheets(extra: readonly ThemeSheet[]) {
  const registry = themeConfig.themes.map(({ id, file }) => ({ id, file: resolve(import.meta.dirname, "../..", file) }))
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

export async function writeThemesFile(cacheDir: string, sheets: readonly ThemeSheet[]) {
  const source = sheets.map(({ file }) => `@import ${JSON.stringify(file)};\n`).join("")
  const hash = createHash("sha256").update(source).digest("hex")
  const target = join(cacheDir, `themes-${hash}.css`)
  await mkdir(cacheDir, { recursive: true })
  // Builds with the same registry can share a cache. Publish a complete file in one rename.
  const temporary = `${target}.${randomUUID()}`
  try {
    await writeFile(temporary, source)
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
  return target
}
