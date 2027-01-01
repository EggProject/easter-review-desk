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
  source: Schema.String, signal: Schema.NullOr(Schema.String), status: Schema.NullOr(Schema.Int),
  stdout: Schema.String, stderr: Schema.String,
})))

const cases = [
  { source: "rolldown", diagnostic: /MODULE_LEVEL_DIRECTIVE.*"use memo".*directive\.js/, location: "directive.js:1:1" },
  { source: "circular dependency", diagnostic: /CIRCULAR_DEPENDENCY.*entry\.js.*directive\.js/ },
  { source: "rolldown plugin", diagnostic: /Plugin warning probe/, location: "directive.js:2:1" },
  { source: "warn", diagnostic: /Vite warn probe/, location: "vite-logger.ts:7:2" },
  { source: "warnOnce", diagnostic: /Vite warnOnce probe/, location: "vite-logger.ts:7:2" },
  { source: "chunk size", diagnostic: /Some chunks are larger than 1 kB after minification/ },
]

it.live.each(cases)("$source fails a real build and accepts the clean control", ({ source, diagnostic, location }) =>
  Effect.promise(async () => {
    for (const warning of [false, true]) {
      const probe = warning ? source : "clean"
      const result = decode(await readFile(new URL(`./dist/${probe}.json`, import.meta.url), "utf8"))
      for (const text of [result.source, result.signal ?? "", result.stdout, result.stderr]) {
        expect(containsMachinePath(text), "saved probe text must not contain a machine path").toBe(false)
      }
      expect(result.source === probe, "saved source names the probe").toBe(true)
      expect(result.signal).toBeNull()
      if (warning) {
        expect(result.status !== null && result.status > 0, "warning probe exits with a failure status").toBe(true)
        expect(diagnostic.test(result.stderr), "saved stderr contains the expected diagnostic").toBe(true)
        if (source === "rolldown" || source === "circular dependency" || source === "rolldown plugin") {
          expect(result.stderr.includes("<probe>/"), "saved stderr names the probe directory portably").toBe(true)
        }
        if (source === "rolldown plugin") {
          expect(result.stderr.includes("PROBE_CODE"), "saved stderr keeps the plugin warning code").toBe(true)
          expect(result.stderr.includes("probe frame"), "saved stderr keeps the plugin warning frame").toBe(true)
        }
        if (location) expect(result.stderr.includes(location), "saved stderr keeps the expected location").toBe(true)
      } else {
        expect(result.status === 0, "clean control exits with success").toBe(true)
        expect(result.stderr === "", "clean control writes no diagnostic").toBe(true)
        expect(result.stdout.includes("ordinary warning text"), "clean control keeps its ordinary warning text").toBe(true)
      }
    }
  }))
