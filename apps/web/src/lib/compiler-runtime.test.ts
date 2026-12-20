import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  reactRuntime: Schema.String, bareRuntime: Schema.String, subpath: Schema.String, diagnostic: Schema.String,
})))

it.live("resolves the bare Video.js runtime import and preserves subpaths and directive diagnostics", () => Effect.promise(async () => {
  const file = new URL("../../test/dist/compiler-runtime.json", import.meta.url)
  const { reactRuntime, bareRuntime, subpath, diagnostic } = decode(await readFile(file, "utf8"))
  expect(reactRuntime).toMatch(/\/react\/compiler-runtime\.js$/)
  expect(bareRuntime).toBe(reactRuntime)
  expect(subpath).toMatch(/\/react-compiler-runtime\/dist\/index\.js$/)
  expect(diagnostic).toMatch(/\[MODULE_LEVEL_DIRECTIVE\].*"use memo".*directive\.js/)
}))
