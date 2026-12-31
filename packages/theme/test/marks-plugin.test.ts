import { expect, it } from "@effect/vitest"
import { palette } from "@easter-review-desk/mark-drawing/palette"
import { compile } from "tailwindcss"
import marks from "@easter-review-desk/theme-styles/marks-plugin"

it("emits the complete mark-drawing palette on :root in the base layer", async () => {
  const sheet = await compile('@plugin "./marks-plugin.ts";', {
    loadModule: (path, base) => Promise.resolve({ module: marks, base, path }),
  })
  const css = sheet.build([])
  expect(css).toMatch(/@layer base\s*\{\s*:root\s*\{/)
  const declarations = Array.from(css.matchAll(/--mark-[\w-]+:[^;]+;/g), ([line]) => line)
  const expected = Object.entries(palette).flatMap(([name, { value, foreground }]) => [
    `--mark-${name}: ${value};`, `--mark-${name}-foreground: ${foreground};`,
  ])
  expect(declarations.sort()).toEqual(expected.sort())
})
