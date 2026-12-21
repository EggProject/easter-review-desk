import { readFile } from "node:fs/promises"
import { expect } from "@effect/vitest"

export const command = (path: string) => ({ type: "text", text: "curl --fail --output \"$(mktemp)\" '" + path + "'" })

export async function expectPicture(_folder: string, path: string, bytes: Buffer) {
  const url = new URL(path)
  expect(url.pathname).toBe("/mcp/file")
  expect(url.searchParams.has("ticket")).toBe(true)
  const response = await fetch(url)
  expect(response.status).toBe(200)
  expect(Buffer.from(await response.arrayBuffer())).toStrictEqual(bytes)
}

export const expectedCrop = () => readFile(new URL("./crop.png", import.meta.url))
export const expectedHtmlSelection = () => readFile(new URL("./html-selection.png", import.meta.url))
