import { config } from "../../../src/config.ts"
import { readFile } from "node:fs/promises"
import { isAbsolute, relative } from "node:path"
import { expect } from "@effect/vitest"

export async function expectPicture(folder: string, path: string, bytes: Buffer) {
  expect(isAbsolute(path)).toBe(true)
  const parts = relative(folder, path).split("/")
  expect(parts).toHaveLength(2)
  expect(parts[0]?.startsWith(config.picturePrefix)).toBe(true)
  expect(parts[0]).not.toBe(config.picturePrefix)
  expect(parts[1]?.endsWith(config.pictureExtension)).toBe(true)
  expect(parts[1]).not.toBe(config.pictureExtension)
  expect(await readFile(path)).toStrictEqual(bytes)
}

export const expectedCrop = () => readFile(new URL("./crop.png", import.meta.url))
export const expectedHtmlSelection = () => readFile(new URL("./html-selection.png", import.meta.url))
