import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { containsMachinePath, decodePortableRuntimeResult } from "./portable-diagnostics.ts"

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  reactRuntime: Schema.String, bareRuntime: Schema.String, subpath: Schema.String, diagnostic: Schema.String,
})))

it.live("resolves the bare Video.js runtime import and preserves subpaths and directive diagnostics", () => Effect.promise(async () => {
  const file = new URL("./dist/compiler-runtime.json", import.meta.url)
  const contents = await readFile(file, "utf8")
  expect(containsMachinePath(contents), "saved compiler runtime file must not contain a machine path").toBe(false)
  const { reactRuntime, bareRuntime, subpath, diagnostic } = decode(contents)
  for (const text of [reactRuntime, bareRuntime, subpath, diagnostic]) {
    expect(containsMachinePath(text), "saved compiler runtime text must not contain a machine path").toBe(false)
  }
  expect(reactRuntime.startsWith("<workspace>/node_modules/"), "react runtime resolves from a portable module directory").toBe(true)
  expect(reactRuntime.endsWith("/react/compiler-runtime.js"), "react runtime keeps its module identity").toBe(true)
  expect(bareRuntime === reactRuntime, "bare runtime alias resolves to the same module").toBe(true)
  expect(subpath.startsWith("<workspace>/node_modules/"), "runtime subpath resolves from a portable module directory").toBe(true)
  expect(subpath.endsWith("/react-compiler-runtime/dist/index.js"), "runtime subpath keeps its package and path").toBe(true)
  expect(reactRuntime !== subpath, "distinct packages keep distinct module identifiers").toBe(true)
  expect(diagnostic.includes("<probe>/"), "diagnostic names the probe directory portably").toBe(true)
  expect(/\[MODULE_LEVEL_DIRECTIVE\].*"use memo".*directive\.js/.test(diagnostic), "diagnostic keeps the code, text, file and order").toBe(true)
}))

it.effect("keeps quoted paths out of compiler results without changing the directive", () =>
  Effect.sync(() => {
    const workspace = '/checkout "one"'
    const probe = 'temp "two"/compiler-runtime-abcdef'
    const runtime = workspace + "/node_modules/react/compiler-runtime.js"
    const contents = JSON.stringify({
      reactRuntime: runtime,
      bareRuntime: runtime,
      subpath: workspace + "/node_modules/react-compiler-runtime/dist/index.js",
      diagnostic: '[MODULE_LEVEL_DIRECTIVE] "use memo" ' + probe + "/directive.js:1:1",
    })
    expect(decodePortableRuntimeResult(contents, [[workspace, "<workspace>"], [probe, "<probe>"]])).toEqual({
      reactRuntime: "<workspace>/node_modules/react/compiler-runtime.js",
      bareRuntime: "<workspace>/node_modules/react/compiler-runtime.js",
      subpath: "<workspace>/node_modules/react-compiler-runtime/dist/index.js",
      diagnostic: '[MODULE_LEVEL_DIRECTIVE] "use memo" <probe>/directive.js:1:1',
    })
  }))
