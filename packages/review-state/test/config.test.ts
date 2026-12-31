import { describe, expect, it } from "@effect/vitest"
import settings from "../config.json" with { type: "json" }
import { config, decodeConfig } from "@easter-review-desk/review-state/config"

describe("public review settings", () => {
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
    expect(Object.isFrozen(config.image.zooms)).toBe(true)
  })

  it("loads the configured video settings and accepts the prototype values", () => {
    expect(config.video).toStrictEqual(settings.video)
    const video = {
      framesPerSecond: 30, frameEpsilonSeconds: 1e-6, nearestSeconds: 0.25, overlaySeconds: 0.05,
    }
    expect(decodeConfig({ ...config, video }).video).toStrictEqual(video)
  })

  it.each([
    { video: { ...config.video, framesPerSecond: 0 } },
    { video: { ...config.video, frameEpsilonSeconds: NaN } },
    { video: { ...config.video, nearestSeconds: -1 } },
    { video: { ...config.video, overlaySeconds: Infinity } },
    { messages: { maxIds: -1, minWidthPx: 1, maxWidthPx: 1 } },
    { messages: { maxIds: 2, minWidthPx: 3, maxWidthPx: 2 } },
    { messages: { maxIds: 2, minWidthPx: 0, maxWidthPx: 2 } },
    { messages: { maxIds: 2, minWidthPx: 3, maxWidthPx: 4 }, htmlWidth: 5 },
    { marks: { ...config.marks, minDrag: 1.01 } },
    { marks: { ...config.marks, minDrag: 0 } },
    { marks: { ...config.marks, textMarginPx: -1 } },
    { marks: { ...config.marks, imageGapPx: NaN } },
    { marks: { ...config.marks, color: "orange" } },
    { time: { ...config.time, msPerMinute: 0 } },
    { time: { ...config.time, showMinutesFrom: config.time.minutesPerHour } },
    { time: { ...config.time, minutesPerHour: 3, minutesPerDay: 7, showMinutesFrom: 1 } },
    { image: { ...config.image, zooms: [], zoom: "fit" } },
    { image: { ...config.image, zooms: [125, 125], zoom: 125 } },
    { image: { ...config.image, zooms: [0], zoom: 0 } },
    { image: { ...config.image, zooms: ["fit"], zoom: 125 } },
    { image: { ...config.image, layout: "invalid" } },
    { image: { ...config.image, opacityPct: 101 } },
    { thumbnails: { ...config.thumbnails, list: 0, minimum: 1 } },
    { thumbnails: { ...config.thumbnails, perSide: -1 } },
    { keys: { ...config.keys, edit: config.keys.accept } },
    { keys: { ...config.keys, palette: "b" } },
    { keys: { ...config.keys, palette: config.keys.edit } },
    { keys: { ...config.keys, accept: "AA" } },
    { keys: { ...config.keys, cancel: "Esc" } },
    { keys: { ...config.keys, notifications: "Tab" } },
    { htmlWidth: 1.5 },
    { test: { dragDecimals: -1 } }, { test: { dragDecimals: 16 } },
  ])("rejects malformed or inconsistent settings %j", (change) => {
    expect(() => decodeConfig({ ...config, ...change })).toThrow()
  })

  it("accepts inclusive endpoints and preserves zero", () => {
    const boundaries = {
      messages: { minWidthPx: 1, maxWidthPx: 1, maxIds: 0 },
      htmlWidth: 1,
      test: { dragDecimals: 0 },
      marks: { ...config.marks, minDrag: 1, textMarginPx: 0, imageGapPx: 0 },
      image: { ...config.image, opacityPct: 0 },
      thumbnails: { minimum: 0, perSide: 0, list: 0, preview: 0 },
    }
    expect(decodeConfig({ ...config, ...boundaries })).toMatchObject(boundaries)
  })
})

it("rejects ambiguous frame controls and invalid frame positions", () => {
  for (const patch of [
    { clock: { ...config.clock, next: config.clock.previous } },
    ...[0, 1].map((framePosition) => ({ clock: { ...config.clock, framePosition } })),
  ]) expect(() => decodeConfig({ ...config, ...patch })).toThrow()
})
