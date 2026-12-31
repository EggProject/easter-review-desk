import { expect, it } from "@effect/vitest"
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { themeSheets } from "@easter-review-desk/theme-styles/theme-styles"
import { writeThemesFile } from "@easter-review-desk/theme-registry/vite/themes-file"

it("writes complete, ordered imports and shares only identical lists in one cache", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-files-"))
  try {
    const cache = join(root, "cache")
    const regular = themeSheets([])
    const extra = { id: "sample", file: join(root, "new theme.css") }
    const extended = themeSheets([extra])
    const [one, two, same] = await Promise.all([
      writeThemesFile(cache, regular), writeThemesFile(cache, extended), writeThemesFile(cache, regular),
    ])
    expect(same).toBe(one)
    expect(two).not.toBe(one)
    expect(await readdir(cache)).toHaveLength(2)
    const imports = themeConfig.themes.map(({ file }) =>
      `@import ${JSON.stringify(join(import.meta.dirname, "../../theme-styles", file))};\n`
    ).join("")
    expect(await readFile(one, "utf8")).toBe(imports)
    expect(await readFile(two, "utf8")).toBe(`${imports}@import ${JSON.stringify(extra.file)};\n`)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it("rejects ambiguous registries and unsafe entries before writing a script or stylesheet", () => {
  const sample = { id: "sample", file: join(tmpdir(), "sample.css") }
  expect(() => themeSheets([{ ...sample, id: "</script>" }])).toThrow(TypeError)
  expect(() => themeSheets([{ ...sample, file: "relative.css" }])).toThrow(TypeError)
  expect(() => themeSheets([{ ...sample, file: `${sample.file}.js` }])).toThrow(TypeError)
  expect(() => themeSheets([{ ...sample, id: themeConfig.default }])).toThrow(RangeError)
  expect(() => themeSheets([sample, { ...sample, id: "other" }])).toThrow(RangeError)
})
