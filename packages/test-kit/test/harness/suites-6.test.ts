import * as driver from "../../browser/chrome-driver/config.ts"
import * as smoke from "../../browser/ci-browser-smoke/config.ts"
import * as capture from "../../browser/extension-capture/config.ts"
import * as frame from "../../browser/frame-messages/config.ts"
import * as errors from "../../browser/html-capture-errors/config.ts"
import { decodeProbeConfig } from "@easter-review-desk/browser-harness/browser/extension-install/settings"
import probe from "@easter-review-desk/browser-harness/config/extension-install.json" with { type: "json" }
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { config } from "@easter-review-desk/browser-harness/config"

it.effect("requires complete capture settings and rejects malformed fields", () => Effect.sync(() => {
  for (const { config, decodeConfig } of [driver, smoke, capture, frame, errors]) {
    expect(Object.isFrozen(config)).toBe(true)
    expect(decodeConfig(config)).toEqual(config)
    expect(() => decodeConfig({ ...config, extra: true })).toThrow()
    for (const [key, value] of Object.entries(config)) {
      expect(() => decodeConfig(Object.fromEntries(Object.entries(config).filter(([k]) => k !== key)))).toThrow()
      const invalid = typeof value === "number" ? [0, -1, Infinity, "1"] : [false, "", "../outside"]
      for (const item of invalid) expect(() => decodeConfig({ ...config, [key]: item })).toThrow()
      if (key.endsWith("Ms") || key === "pointerSteps") {
        for (const item of [1.5, 2 ** 31]) expect(() => decodeConfig({ ...config, [key]: item })).toThrow()
        for (const item of [1, 2 ** 31 - 1]) expect(decodeConfig({ ...config, [key]: item })).toMatchObject({ [key]: item })
      }
    }
  }
  expect(() => errors.decodeConfig({ ...errors.config, pendingDirectory: errors.config.errorsDirectory })).toThrow()
  expect(() => errors.decodeConfig({ ...errors.config, pointerTolerancePx: 1.01 })).toThrow()
  expect(() => frame.decodeConfig({ ...frame.config, rectangleTolerancePx: 1.01 })).toThrow()
  for (const buildDirectory of ["/tmp/", "../escape/", "dir/../", "file:///tmp/", "dir", "a/%2e%2e/"]) {
    expect(() => capture.decodeConfig({ ...capture.config, buildDirectory })).toThrow()
  }
  for (const input of [{}, { ...probe, extra: true }, ...[0, 0.1, "1", 2 ** 31].map(replyTimeoutMs => ({ ...probe, replyTimeoutMs }))]) {
    expect(() => decodeProbeConfig(input)).toThrow()
  }
  expect(decodeProbeConfig(probe)).toEqual(probe)
}))

it.effect("applies alternate caret behavior to Playwright screenshot expectations", () => Effect.promise(async () => {
  const caret = config.caret === "hide" ? "initial" : "hide"
  vi.resetModules()
  vi.doMock("@easter-review-desk/browser-harness/config/shared.json", () => ({ default: { ...config, caret } }))
  try {
    const alternate = (await import("../../playwright.config.ts")).default
    expect(alternate.expect?.toHaveScreenshot).toMatchObject({ caret, maxDiffPixels: 0, threshold: 0 })
  } finally {
    vi.doUnmock("@easter-review-desk/browser-harness/config/shared.json")
    vi.resetModules()
  }
}))
