import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { containsMachinePath } from "./portable-diagnostics.ts"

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
      const contents = await readFile(new URL(`./dist/${probe}.json`, import.meta.url), "utf8")
      expect(containsMachinePath(contents), "saved probe file must not contain a machine path").toBe(false)
      const result = decode(contents)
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

it.live("rejects a parent reference before a portable probe location", () =>
  Effect.sync(() => {
    expect(containsMachinePath("../<probe>/directive.js"), "one parent reference before the probe is rejected").toBe(true)
    expect(containsMachinePath("../../../../<probe>/entry.js"), "repeated parent references before the probe are rejected").toBe(true)
    expect(containsMachinePath("../other/<probe>/entry.js"), "a parent reference earlier in the path is rejected").toBe(true)
    expect(containsMachinePath("<probe>/directive.js"), "a portable probe path without parent references is accepted").toBe(false)
  }))
