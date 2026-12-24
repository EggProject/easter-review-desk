import { describe, expect, it } from "@effect/vitest"
import { CaptureError } from "./lib/capture-errors/reason"
import { vi } from "vitest"
import settings from "../config.json" with { type: "json" }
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
    { capture: { availabilityMs: "1", requestMs: 0 } },
    { capture: { availabilityMs: 0, requestMs: 2 ** 31 } },
    { marks: { ...config.marks, minDrag: 1.01 } },
    { marks: { ...config.marks, minDrag: 0 } },
    { marks: { ...config.marks, textMarginPx: -1 } },
    { marks: { ...config.marks, imageGapPx: NaN } },
    { marks: { ...config.marks, color: "orange" } },
    { inbox: { firstPct: 80, minPct: 21 } },
    { review: { viewerPct: 20, viewerMinPct: 21, sideMinPx: 1 } },
    { review: { viewerPct: 100, viewerMinPct: 0, sideMinPx: 0 } },
    { review: { ...config.review, sideMinPx: -1 } },
    { nested: { firstPct: 40, minPct: 41 } },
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
    { theme: "sepia" }, { reviewTab: "invalid" }, { batchWidth: 0 }, { htmlWidth: 1.5 },
    { test: { dragDecimals: -1 } }, { test: { dragDecimals: 16 } },
  ])("rejects malformed or inconsistent settings %j", (change) => {
    expect(() => decodeConfig({ ...config, ...change })).toThrow()
  })

  it("accepts inclusive endpoints and preserves zero", () => {
    const boundaries = {
      messages: { minWidthPx: 1, maxWidthPx: 1, maxIds: 0 },
      htmlWidth: 1,
      capture: { availabilityMs: 0, requestMs: 0x7fffffff },
      inbox: { firstPct: 50, minPct: 50 },
      marks: { ...config.marks, minDrag: 1, textMarginPx: 0, imageGapPx: 0 },
      image: { ...config.image, opacityPct: 0 },
      thumbnails: { minimum: 0, perSide: 0, list: 0, preview: 0 },
      test: { dragDecimals: 0 },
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

it("keeps availability and capture deadlines independent", async () => {
  vi.useFakeTimers()
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    postMessage: vi.fn(),
    location: { origin: "https://desk.example" },
    setTimeout, clearTimeout,
  })
  try {
    const { observeCaptureBridge } = await import("./lib/capture-bridge")
    const { requestTabCapture } = await import("./lib/capture-requests")
    const state = vi.fn()
    const stop = observeCaptureBridge(state)
    const { availabilityMs, requestMs } = config.capture
    if (availabilityMs > 0) vi.advanceTimersByTime(availabilityMs - 1)
    expect(state).not.toHaveBeenCalled()
    vi.advanceTimersByTime(Math.min(1, availabilityMs))
    expect(state).toHaveBeenCalledWith("missing")
    stop()
    const failure = vi.fn()
    const request = requestTabCapture().catch(failure)
    if (requestMs > 0) await vi.advanceTimersByTimeAsync(requestMs - 1)
    expect(failure).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(Math.min(1, requestMs))
    await request
    expect(failure).toHaveBeenCalledExactlyOnceWith(expect.any(CaptureError))
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ reason: "timeout" }))
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it("rejects ambiguous frame controls, invalid playback rates and slider limits", () => {
  for (const patch of [
    { clock: { ...config.clock, next: config.clock.previous } },
    ...[0, 1].map((framePosition) => ({ clock: { ...config.clock, framePosition } })),
    ...[[], [0], [1, 1]].map((speeds) => ({ player: { ...config.player, speeds } })),
    ...[0, 101].map((step) => ({ comparison: { ...config.comparison, step } })),
    { build: { ...config.build, logLevel: "silent" } },
  ]) expect(() => decodeConfig({ ...config, ...patch })).toThrow()
  expect(Object.isFrozen(config.player.speeds)).toBe(true)
})
