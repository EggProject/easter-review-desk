import { createHash, randomUUID } from "node:crypto"
import { mkdir, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Theme } from "../config.ts"

export type ThemeSheet = Pick<Theme, "id" | "file">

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
