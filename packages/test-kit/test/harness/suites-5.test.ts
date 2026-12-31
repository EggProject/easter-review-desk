import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import * as editor from "../../browser/batch-editor/config.ts"
import * as marking from "../../browser/batch-marking/config.ts"
import * as results from "../../browser/batch-results/config.ts"
import * as storage from "../../browser/batch-storage/config.ts"
import * as changes from "../../browser/review-changes/config.ts"
import * as frame from "../../browser/review-frame/config.ts"
import * as send from "../../browser/review-send/config.ts"
import { config, decodeConfig } from "@easter-review-desk/browser-harness/config"

it.effect("validates shared viewport, and gesture limits", () => Effect.sync(() => {
  const { scenarios } = config
  expect(scenarios).toEqual({
    interactionSteps: 4, coordinateDigits: 2, seekDigits: 3,
    desktopWidth: 1400, desktopHeight: 900, tallHeight: 1300, dragSteps: 6,
  })
  for (const key of Object.keys(scenarios)) {
    const read = (value: unknown) => decodeConfig({ ...config, scenarios: { ...scenarios, [key]: value } })
    const [min, max] = key === "coordinateDigits" || key === "seekDigits" ? [0, 100] : [1, 2 ** 31 - 1]
    for (const invalid of [min - 1, -1, 1.5, max + 1, 2 ** 31, "1"]) expect(() => read(invalid)).toThrow()
    for (const value of [min, max]) expect(read(value).scenarios).toHaveProperty(key, value)
  }
}))

it.effect("checks each batch and review setting including alternate evidence and resolver inputs", () => Effect.sync(() => {
  for (const { suite, decodeSuite } of [editor, marking, results, storage, changes, frame, send]) {
    expect(Object.isFrozen(suite)).toBe(true)
    expect(decodeSuite({ ...suite, evidence: "other" }).evidence).toBe("other")
    expect(() => decodeSuite({ ...suite, extra: true })).toThrow()
    for (const [key, current] of Object.entries(suite)) {
      const read = (value: unknown) => decodeSuite({ ...suite, [key]: value })
      for (const invalid of [undefined, null, "", "..", "-x", -1, 0.5]) expect(() => read(invalid)).toThrow()
      if (typeof current !== "number") continue
      const [min, max] = key === "ellipseDigits" ? [0, 100] : [1, 2 ** 31 - 1]
      for (const value of [min, max]) expect(read(value)).toHaveProperty(key, value)
      for (const value of [min - 1, max + 1]) expect(() => read(value)).toThrow()
    }
  }
  expect(send.decodeSuite({ ...send.suite, insecureHost: "example.invalid" }).insecureHost).toBe("example.invalid")
  expect(() => send.decodeSuite({ ...send.suite, insecureHost: "localhost" })).toThrow()
  expect(() => send.decodeSuite({ ...send.suite, resolver: "--disable-web-security" })).toThrow()
}))

it.effect("allows supported regions and preserves the exact screenshot contract", () => Effect.sync(() => {
  const read = (change: object) => decodeConfig({ ...config, rendering: { ...config.rendering, ...change } })
  const alternate = { locale: "en-US", timezoneId: "UTC", colorScheme: "dark" }
  expect(read(alternate).rendering).toMatchObject(alternate)
  for (const change of [
    { browserName: "firefox" }, { headless: true }, { locale: "?" }, { timezoneId: "Invalid/Zone" },
    { animations: "allow" }, { scale: "css" }, { cssScale: "device" }, { threshold: 0.1 },
    { maxDiffPixels: 1 }, { colorScheme: "other" },
  ]) expect(() => read(change)).toThrow()
}))

it.effect("keeps the common unpacked extension path relative to the product", () => Effect.sync(() => {
  expect(config.extensionBuild).toBe(".output/chrome-mv3")
  expect(decodeConfig({ ...config, extensionBuild: "dist/other" }).extensionBuild).toBe("dist/other")
  for (const extensionBuild of ["", "../out", "/tmp", "a/../b", "a//b", "file:///tmp/", "a/%2e%2e/"]) {
    expect(() => decodeConfig({ ...config, extensionBuild })).toThrow()
  }
}))
