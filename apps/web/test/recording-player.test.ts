import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { FrameClock } from "../src/components/review/video/recording-player"

it.effect.each([-1, 1] as const)(
  "finishes four queued steps in direction %i when only the first callback arrives",
  (direction) => Effect.sync(() => {
    const clock = new FrameClock()
    const video = { currentTime: 3, duration: 8, seeking: false, paused: true }
    clock.presented(video, 3)
    for (let press = 0; press < 4; press++) clock.step(video, direction)
    for (let step = 1; step <= 4; step++) {
      const target = video.currentTime
      assert.strictEqual(Math.floor(target * 24), 72 + direction * step)
      video.seeking = true
      clock.seeking(video)
      if (step === 1) clock.presented(video, 3 + direction / 24)
      video.seeking = false
      clock.seeked(video)
      if (step === 4) assert.strictEqual(video.currentTime, target)
    }
  })
)

it.effect("uses a late first picture without consuming a second step twice", () =>
  Effect.sync(() => {
    const clock = new FrameClock()
    const video = { currentTime: 3, duration: 8, seeking: false, paused: true }
    clock.presented(video, 3)
    for (let press = 0; press < 4; press++) clock.step(video, 1)
    clock.seeked(video)
    const second = video.currentTime
    clock.presented(video, 3.041667)
    assert.strictEqual(video.currentTime, second)
    clock.seeked(video)
    assert.strictEqual(Math.floor(video.currentTime * 24), 75)
    clock.seeked(video)
    assert.strictEqual(Math.floor(video.currentTime * 24), 76)
  })
)

it.effect.each([-1, 1] as const)("reverses immediately after stepping past boundary %i", (direction) =>
  Effect.sync(() => {
    const clock = new FrameClock()
    const frame = direction === -1 ? 0 : 23
    const video = { currentTime: (frame + 0.5) / 24, duration: 1, seeking: false, paused: true }
    clock.frameDuration = 1 / 24
    clock.presented(video, frame / 24)
    clock.step(video, direction)
    assert.strictEqual(video.currentTime, (frame + 0.5) / 24)
    clock.step(video, direction === 1 ? -1 : 1)
    assert.strictEqual(Math.floor(video.currentTime * 24), frame - direction)
  })
)

it.effect.each([-1, 1] as const)("combines measured steps waiting behind an active seek in direction %i", direction =>
  Effect.sync(() => {
    const clock = new FrameClock()
    const video = { currentTime: 3, duration: 8, seeking: false, paused: true }
    clock.presented(video, 3)
    clock.frameDuration = 1 / 24
    for (let press = 0; press < 4; press++) clock.step(video, direction)
    assert.strictEqual(Math.floor(video.currentTime * 24), 72 + direction)
    clock.seeked(video)
    assert.strictEqual(Math.floor(video.currentTime * 24), 72 + 4 * direction)
    clock.presented(video, 3 + 4 * direction / 24)
    clock.seeked(video)
    clock.step(video, direction === 1 ? -1 : 1)
    assert.strictEqual(Math.floor(video.currentTime * 24), 72 + 3 * direction)
  })
)

it.effect("stops a queued run at the last frame and keeps the following reverse step", () =>
  Effect.sync(() => {
    const clock = new FrameClock()
    const video = { currentTime: 21 / 24, duration: 1, seeking: false, paused: true }
    clock.presented(video, video.currentTime)
    clock.frameDuration = 1 / 24
    for (let press = 0; press < 4; press++) clock.step(video, 1)
    clock.step(video, -1)
    clock.seeked(video)
    assert.strictEqual(Math.floor(video.currentTime * 24), 23)
    clock.seeked(video)
    assert.strictEqual(Math.floor(video.currentTime * 24), 22)
  })
)

it.effect.each([-1, 1] as const)("issues one calibrated seek per same-task key burst in direction %i", direction =>
  Effect.promise(async () => {
    const clock = new FrameClock()
    const video = { currentTime: 3, duration: 8, seeking: false, paused: true }
    clock.presented(video, 3)
    clock.frameDuration = 1 / 24
    for (let press = 0; press < 4; press++) clock.keyStep(video, direction)
    assert.strictEqual(video.currentTime, 3)
    await Promise.resolve()
    assert.strictEqual(Math.floor(video.currentTime * 24), 72 + 4 * direction)
    clock.seeked(video)
    assert.strictEqual(Math.floor(video.currentTime * 24), 72 + 4 * direction)
  })
)
