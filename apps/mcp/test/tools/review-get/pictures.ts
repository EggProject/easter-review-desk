import { readFile } from "node:fs/promises"
import { isAbsolute, relative } from "node:path"
import { expect } from "@effect/vitest"
import sharp from "../../../../server/node_modules/sharp"

export async function expectPicture(folder: string, path: string, bytes: Buffer) {
  expect(isAbsolute(path)).toBe(true)
  expect(relative(folder, path)).toMatch(/^review-crops-[^/]+\/[^/]+\.png$/)
  expect(await readFile(path)).toStrictEqual(bytes)
}

export const expectedCrop = (source: Buffer) =>
  sharp(source).extract({ left: 39, top: 10, width: 117, height: 20 }).png().toBuffer()
