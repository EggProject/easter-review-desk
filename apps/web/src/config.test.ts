import { describe, expect, it } from "@effect/vitest"
import { config, decodeConfig } from "./config"

describe("public web settings", () => {
  it("requires the complete schema and rejects unknown keys at both levels", () => {
    for (const key of Object.keys(config)) {
      const partial = { ...config }
      Reflect.deleteProperty(partial, key)
      expect(() => decodeConfig(partial)).toThrow()
    }
    expect(() => decodeConfig({ ...config, extra: true })).toThrow()
    for (const [section, fields] of Object.entries(config)) {
      if (typeof fields !== "object") continue
      expect(Object.isFrozen(fields)).toBe(true)
      expect(() => decodeConfig({ ...config, [section]: { ...fields, extra: true } })).toThrow()
      for (const key of Object.keys(fields)) {
        const partial = { ...fields }
        Reflect.deleteProperty(partial, key)
        expect(() => decodeConfig({ ...config, [section]: partial })).toThrow()
      }
    }
    expect(Object.isFrozen(config)).toBe(true)
  })

  it.each([
    { capture: { availabilityMs: "1", requestMs: 0 } },
    { capture: { availabilityMs: 0, requestMs: 2 ** 31 } },
    { inbox: { firstPct: 80, minPct: 21 } },
    { review: { viewerPct: 20, viewerMinPct: 21, sideMinPx: 1 } },
    { review: { viewerPct: 100, viewerMinPct: 0, sideMinPx: 0 } },
    { review: { ...config.review, sideMinPx: -1 } },
    { nested: { firstPct: 40, minPct: 41 } },
    { theme: "sepia" }, { reviewTab: "invalid" }, { batchWidth: 0 },
  ])("rejects malformed or inconsistent settings %j", (change) => {
    expect(() => decodeConfig({ ...config, ...change })).toThrow()
  })

  it("accepts inclusive endpoints and preserves zero", () => {
    const boundaries = {
      capture: { availabilityMs: 0, requestMs: 0x7fffffff },
      inbox: { firstPct: 50, minPct: 50 },
    }
    expect(decodeConfig({ ...config, ...boundaries })).toMatchObject(boundaries)
  })
})

it("rejects invalid playback rates and slider limits", () => {
  for (const patch of [
    ...[[], [0], [1, 1]].map((speeds) => ({ player: { ...config.player, speeds } })),
    ...[0, 101].map((step) => ({ comparison: { ...config.comparison, step } })),
    { build: { ...config.build, logLevel: "silent" } },
  ]) expect(() => decodeConfig({ ...config, ...patch })).toThrow()
  expect(Object.isFrozen(config.player.speeds)).toBe(true)
})
