import { expect, test } from "@playwright/test"
import { readdir, readFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { config } from "@easter-review-desk/browser-harness/config"
import { pairs, requirePlatform } from "./config.ts"
import { archivedPictures } from "./klasszikus-changes.ts"
import { dimensions, inventory } from "./inventory.ts"

test("the committed pictures cover every screen at its exact device size", { tag: config.goldenReaderTag }, async () => {
  requirePlatform()
  const root = fileURLToPath(new URL("../../goldens/theme-screens/", import.meta.url))
  const files = await readdir(root, { recursive: true, withFileTypes: true })
  const paths = files.filter((entry) => !entry.isDirectory()).map((entry) => relative(root, join(entry.parentPath, entry.name)))
  const released = inventory(pairs.map(({ folder }) => folder))
  const retired = released.filter(({ path }) => path.endsWith("/temavalaszto.png"))
  const current = released.filter(({ path }) => !path.endsWith("/temavalaszto.png"))
  const classic = inventory(["klasszikus-light", "klasszikus-dark"])
  const history = [...classic, ...archivedPictures(classic)]
  expect(released).toHaveLength(106)
  expect(current).toHaveLength(104)
  expect(retired).toHaveLength(2)
  expect(history).toHaveLength(419)
  const expected = [...current, ...retired, ...history]
  expect(paths.sort()).toEqual(expected.map(({ path }) => path).sort())
  for (const { path, size } of expected) {
    expect(dimensions(await readFile(join(root, path))), path).toEqual(size)
  }
})
