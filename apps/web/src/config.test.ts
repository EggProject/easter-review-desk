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

it("rejects splash settings that cannot crumple a sheet", () => {
  const { grabs: [grab], knuckles: [knuckle], floorShadow, wallShadow } = config.splash
  for (const change of [
    { particleCount: 99 }, { particleCount: 20001 }, { particleCount: 5400.5 }, { plateCount: 0 }, { facetCount: 5001 },
    { frameCount: 106 }, { stepsPerFrame: 0 }, { contactSearchInterval: 0 }, { maximumStep: 0 }, { creaseFlow: 1.1 }, { foldLimit: 2.1 },
    { backWall: 0.01 }, { holdStarts: [] }, { holdStarts: [0.1, 0.5] }, { holdStarts: [0, 0.5, 0.5] }, { fingerCount: 65 }, { curlCount: 1.5 },
    { squeeze: [] }, { squeeze: [[0, 1], [0, 0.5]] }, { squeeze: [[0, 1.1]] }, { squeeze: [[0]] }, { damping: [[0, -1]] }, { ballRadius: [[0, 0]] },
    { grabs: [{ ...grab, x: 1.1 }] }, { grabs: [{ ...grab, target: [0, 0] }] }, { grabs: [{ ...grab, extra: 1 }] }, { knuckles: [{ ...knuckle, radius: 0 }] },
    { releaseMs: -1 }, { lightFadeMs: 0 }, { playedFrames: [[0, 0]] }, { playedFrames: [[10, 0], [20, 5]] }, { playedFrames: [[0, 0], [10, 5], [20, 5]] },
    { playedFrames: [[0, 0], [1000, config.splash.frameCount]] }, { hitSpot: [0, 1.1] }, { hitSpeed: 0 }, { hitDent: 1 }, { reboundSpeed: 0 },
    { bounceRestitution: 1.1 }, { bounceDepthGrowth: 0 }, { bounceCount: -1 }, { bounceCount: 21 }, { flightPace: [[0, 0]] }, { shakeStrength: -1 },
    { vanishSeconds: Infinity }, { wallShadow: { ...wallShadow, strength: 1.1 } }, { floorShadow: { ...floorShadow, softness: 0 } }, { spinning: true },
  ]) expect(() => decodeConfig({ ...config, splash: { ...config.splash, ...change } }), JSON.stringify(change)).toThrow()
  const boundaries = { ...config.splash, particleCount: 100, holdStarts: [0], grabs: [], knuckles: [], bounceCount: 0, playedFrames: [[0, 0], [1, config.splash.frameCount - 1]] }
  expect(decodeConfig({ ...config, splash: boundaries }).splash).toStrictEqual(boundaries)
})

it("rejects invalid playback rates and slider limits", () => {
  for (const patch of [
    ...[[], [0], [1, 1]].map((speeds) => ({ player: { ...config.player, speeds } })),
    ...[0, 101].map((step) => ({ comparison: { ...config.comparison, step } })),
    { build: { ...config.build, logLevel: "silent" } },
  ]) expect(() => decodeConfig({ ...config, ...patch })).toThrow()
  expect(Object.isFrozen(config.player.speeds)).toBe(true)
})
