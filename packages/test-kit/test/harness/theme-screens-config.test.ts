import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeScreens, pairs, screenPairs, requirePlatform, settings } from "../../browser/theme-screens/config.ts"

it.effect("compares both modes of each registered theme on the recorded platform", () => Effect.sync(() => {
  expect(pairs).toEqual([
    { theme: "klasszikus", mode: "light", folder: "klasszikus-light" },
    { theme: "klasszikus", mode: "dark", folder: "klasszikus-dark" },
    { theme: "eggproject", mode: "light", folder: "eggproject-light" },
    { theme: "eggproject", mode: "dark", folder: "eggproject-dark" },
  ])
  expect(screenPairs).toEqual([...pairs,
    { theme: settings.probe.id, mode: "light", folder: settings.probe.id + "-light" },
    { theme: settings.probe.id, mode: "dark", folder: settings.probe.id + "-dark" },
  ])
  expect(() => { requirePlatform("linux-arm64") }).not.toThrow()
  for (const other of ["linux-x64", "darwin-arm64", ""]) expect(() => { requirePlatform(other) }).toThrow("linux-arm64")
}))

it.effect("rejects incomplete or unsafe screen settings before recording", () => Effect.sync(() => {
  for (const key of Object.keys(settings)) {
    const incomplete = { ...settings }
    Reflect.deleteProperty(incomplete, key)
    expect(() => decodeScreens(incomplete)).toThrow()
    expect(() => decodeScreens({ ...settings, [key]: null })).toThrow()
  }
  for (const change of [
    { probe: {} }, { probe: { ...settings.probe, id: "eggproject" } },
    { probe: { ...settings.probe, id: "../extra" } }, { probe: { ...settings.probe, id: "" } },
    { probe: { ...settings.probe, file: "packages/test-kit/fixtures/theme-screens/../probe.css" } },
    { probe: { ...settings.probe, file: "/tmp/other.css" } }, { probe: { ...settings.probe, file: null } },
    { probe: { ...settings.probe, file: "packages/test-kit/fixtures/theme-screens/other.js" } },
    { probe: { ...settings.probe, unknown: true } }, { bootEvidence: "../outside" }, { bootEvidence: "/tmp/x" },
    { rasterFlag: "--ignored" }, { darkModeFlag: "--ignored" }, { unknown: true }, { platform: "linux-x64" }, { themes: [] }, { themes: ["unknown"] },
    { themes: ["klasszikus", "klasszikus"] }, { themes: [null] }, { captureAttempts: 1 }, { captureAttempts: 2.5 },
    { captureAttempts: 2 ** 31 }, { maskColor: "gray" }, { masks: {} }, { masks: { ...settings.masks, all: ["body"] } },
    { masks: { hozzajarulas: [] } }, { masks: { hozzajarulas: [""] } },
    { splash: { ...settings.splash, lineRestsMs: settings.splash.lineMovesMs } },
    { splash: { ...settings.splash, linePositions: { ...settings.splash.linePositions, shrinking: 1 } } }, { splash: { ...settings.splash, linePositions: {} } },
    { splash: { ...settings.splash, lineTolerancePx: -1 } }, { splash: { ...settings.splash, bleedPx: 0 } }, { splash: { ...settings.splash, deskScale: 0 } }, { splash: { ...settings.splash, colorTolerance: 256 } },
    { splash: { ...settings.splash, resized: { width: 480 } } }, { splash: { ...settings.splash, resized: { width: 480, height: 301 } } },
    { splash: { ...settings.splash, resized: settings.splash.viewport } }, { splash: { ...settings.splash, viewport: { width: 0, height: 0 } } },
    { splash: { ...settings.splash, unknown: true } },
  ]) expect(() => decodeScreens({ ...settings, ...change })).toThrow()
  expect(decodeScreens({ ...settings, captureAttempts: 2 }).captureAttempts).toBe(2)
}))
