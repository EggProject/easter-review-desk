import { realpathSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"

const workspace = resolve(fileURLToPath(new URL("../../../", import.meta.url)))
const packageDirectory = resolve(fileURLToPath(new URL("../", import.meta.url)))
const testDirectory = resolve(fileURLToPath(new URL("./", import.meta.url)))

function pathFragments(directory: string): string[] {
  const resolved = resolve(directory)
  const real = realpathSync(resolved)
  const paths = resolved === real ? [resolved] : [resolved, real]
  return paths.flatMap((path) => [path, pathToFileURL(path).href])
}

const machinePathFragments = [
  ...pathFragments(workspace),
  ...pathFragments(packageDirectory),
  ...pathFragments(testDirectory),
  ...pathFragments(tmpdir()),
  basename(workspace),
]
const probeNamePrefixes = ["web-build-warnings-", "compiler-runtime-"]

function containsMachinePath(text: string): boolean {
  return machinePathFragments.some((fragment) => text.includes(fragment))
    || probeNamePrefixes.some((prefix) => text.includes(prefix))
}

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  reactRuntime: Schema.String, bareRuntime: Schema.String, subpath: Schema.String, diagnostic: Schema.String,
})))

it.live("resolves the bare Video.js runtime import and preserves subpaths and directive diagnostics", () => Effect.promise(async () => {
  const file = new URL("./dist/compiler-runtime.json", import.meta.url)
  const { reactRuntime, bareRuntime, subpath, diagnostic } = decode(await readFile(file, "utf8"))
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
