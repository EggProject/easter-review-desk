import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"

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
      const result = decode(await readFile(new URL(`../../test/dist/${probe}.json`, import.meta.url), "utf8"))
      expect(result.source).toBe(probe)
      expect(result.signal, result.stderr).toBeNull()
      if (warning) {
        expect(result.status, result.stderr).toBeGreaterThan(0)
        expect(result.stderr).toMatch(diagnostic)
        if (source === "rolldown plugin") {
          expect(result.stderr).toContain("PROBE_CODE")
          expect(result.stderr).toContain("probe frame")
        }
        if (location) expect(result.stderr).toContain(location)
      } else {
        expect(result.status, result.stderr).toBe(0)
        expect(result.stderr).toBe("")
        expect(result.stdout).toContain("ordinary warning text")
      }
    }
  }))
