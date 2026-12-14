import { readFile } from "node:fs/promises"
import { isAbsolute, relative } from "node:path"
import { expect } from "@effect/vitest"

export async function expectPicture(folder: string, path: string, bytes: Buffer) {
  expect(isAbsolute(path)).toBe(true)
  expect(relative(folder, path)).toMatch(/^review-crops-[^/]+\/[^/]+\.png$/)
  expect(await readFile(path)).toStrictEqual(bytes)
}

export const expectedCrop = () => readFile(new URL("./crop.png", import.meta.url))
export const expectedHtmlSelection = () => readFile(new URL("./html-selection.png", import.meta.url))
