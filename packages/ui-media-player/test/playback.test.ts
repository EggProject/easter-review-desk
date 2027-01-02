import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  DEFAULT_PLAYBACK_RATES,
  PLAYBACK_SEEK_LONG_STEP_SECONDS,
  PLAYBACK_SEEK_STEP_SECONDS,
  PLAYBACK_VOLUME_STEP,
  PlaybackIntent,
  clampPlaybackTime,
  formatPlaybackRate,
  formatPlaybackTime,
  keyboardIntent,
  normalizeDuration,
  normalizePlaybackRate,
  normalizePlaybackRates,
  normalizePlaybackState,
  normalizeVolume,
  seekBy,
  seekToPercent,
  stepPlaybackRate,
  stepVolume
} from "../src/playback.ts"
import type { PlaybackState } from "../src/playback.ts"

const baseState: PlaybackState = {
  paused: true,
  currentTime: 20,
  duration: 100,
  playbackRate: 1,
  muted: false,
  volume: 0.5,
  fullscreen: false
}

const stateWith = (changes: Partial<PlaybackState>): PlaybackState => ({
  ...baseState,
  ...changes
})

describe("playback data and normalization", () => {
  it.effect("restores sound at zero and at the muted upper limit", () =>
    Effect.sync(() => {
      for (const muted of [true, false]) {
        const silent = stateWith({ volume: 0, muted })
        expect(keyboardIntent(silent, [], { key: "m" }))
          .toStrictEqual(PlaybackIntent.VolumeRequested({ volume: 0.25 }))
        expect(keyboardIntent(silent, [], { key: "m", repeat: true })).toBeUndefined()
      }
      expect(keyboardIntent(stateWith({ volume: 1, muted: true }), [], { key: "ArrowUp" }))
        .toStrictEqual(PlaybackIntent.VolumeRequested({ volume: 1 }))
    }))

  it.effect("keeps the original default steps and rates", () =>
    Effect.gen(function*() {
      expect(DEFAULT_PLAYBACK_RATES).toStrictEqual([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2])
      expect(PLAYBACK_SEEK_STEP_SECONDS).toBe(5)
      expect(PLAYBACK_SEEK_LONG_STEP_SECONDS).toBe(10)
      expect(PLAYBACK_VOLUME_STEP).toBe(0.05)
    }))

  it.effect("normalizes durations and clamps times", () =>
    Effect.gen(function*() {
      expect(normalizeDuration(0)).toBe(0)
      expect(normalizeDuration(-4)).toBe(0)
      expect(normalizeDuration(Number.NaN)).toBe(0)
      expect(normalizeDuration(Number.POSITIVE_INFINITY)).toBe(0)
      expect(normalizeDuration(12.5)).toBe(12.5)

      expect(clampPlaybackTime(5, 10)).toBe(5)
      expect(clampPlaybackTime(-3, 10)).toBe(0)
      expect(clampPlaybackTime(15, 10)).toBe(10)
      expect(clampPlaybackTime(Number.NaN, 10)).toBe(0)
      expect(clampPlaybackTime(5, 0)).toBe(0)
      expect(clampPlaybackTime(5, Number.NaN)).toBe(0)
    }))

  it.effect("normalizes rates and volumes", () =>
    Effect.gen(function*() {
      expect(normalizePlaybackRate(1.5)).toBe(1.5)
      expect(normalizePlaybackRate(0)).toBe(1)
      expect(normalizePlaybackRate(-1)).toBe(1)
      expect(normalizePlaybackRate(Number.NaN)).toBe(1)
      expect(normalizePlaybackRate(Number.POSITIVE_INFINITY)).toBe(1)

      expect(normalizePlaybackRates(undefined)).toStrictEqual([...DEFAULT_PLAYBACK_RATES])
      expect(normalizePlaybackRates([2, 0.5, 2, -1, Number.NaN, Number.POSITIVE_INFINITY, 1]))
        .toStrictEqual([0.5, 1, 2])
      expect(normalizePlaybackRates([])).toStrictEqual([])

      expect(normalizeVolume(0.4)).toBe(0.4)
      expect(normalizeVolume(-0.2)).toBe(0)
      expect(normalizeVolume(1.7)).toBe(1)
      expect(normalizeVolume(Number.NaN)).toBe(1)
      expect(normalizeVolume(Number.POSITIVE_INFINITY)).toBe(1)
      expect(normalizeVolume(Number.NEGATIVE_INFINITY)).toBe(1)
    }))

  it.effect("normalizes every field of the playback state", () =>
    Effect.gen(function*() {
      expect(normalizePlaybackState({
        paused: false,
        currentTime: 120,
        duration: 90,
        playbackRate: 0,
        muted: true,
        volume: 2,
        fullscreen: true
      })).toStrictEqual({
        paused: false,
        currentTime: 90,
        duration: 90,
        playbackRate: 1,
        muted: true,
        volume: 1,
        fullscreen: true
      })
      expect(normalizePlaybackState({
        paused: true,
        currentTime: -5,
        duration: Number.NaN,
        playbackRate: -2,
        muted: false,
        volume: -1,
        fullscreen: false
      })).toStrictEqual({
        paused: true,
        currentTime: 0,
        duration: 0,
        playbackRate: 1,
        muted: false,
        volume: 0,
        fullscreen: false
      })
    }))

  it.effect("formats times and rates", () =>
    Effect.gen(function*() {
      expect(formatPlaybackTime(0)).toBe("0:00")
      expect(formatPlaybackTime(5.9)).toBe("0:05")
      expect(formatPlaybackTime(59.99)).toBe("0:59")
      expect(formatPlaybackTime(60)).toBe("1:00")
      expect(formatPlaybackTime(3599)).toBe("59:59")
      expect(formatPlaybackTime(3600)).toBe("1:00:00")
      expect(formatPlaybackTime(3661.9)).toBe("1:01:01")
      expect(formatPlaybackTime(-1)).toBe("0:00")
      expect(formatPlaybackTime(Number.NaN)).toBe("0:00")
      expect(formatPlaybackTime(Number.POSITIVE_INFINITY)).toBe("0:00")

      expect(formatPlaybackRate(1)).toBe("1x")
      expect(formatPlaybackRate(0.5)).toBe("0.5x")
      expect(formatPlaybackRate(1.25)).toBe("1.25x")
      expect(formatPlaybackRate(0)).toBe("1x")
      expect(formatPlaybackRate(Number.NaN)).toBe("1x")
    }))

  it.effect("seeks by seconds and percent within the known duration", () =>
    Effect.gen(function*() {
      expect(seekBy(10, 100, 5)).toBe(15)
      expect(seekBy(10, 100, -15)).toBe(0)
      expect(seekBy(95, 100, 10)).toBe(100)
      expect(seekBy(10, 0, 5)).toBe(0)
      expect(seekBy(10, 100, Number.NaN)).toBe(10)

      expect(seekToPercent(100, 50)).toBe(50)
      expect(seekToPercent(100, 0)).toBe(0)
      expect(seekToPercent(100, 100)).toBe(100)
      expect(seekToPercent(100, 150)).toBe(100)
      expect(seekToPercent(100, -20)).toBe(0)
      expect(seekToPercent(200, 25)).toBe(50)
      expect(seekToPercent(0, 50)).toBe(0)
      expect(seekToPercent(100, Number.NaN)).toBe(0)
    }))

  it.effect("steps playback rates through the offered speeds", () =>
    Effect.gen(function*() {
      expect(stepPlaybackRate(1, DEFAULT_PLAYBACK_RATES, 1)).toBe(1.25)
      expect(stepPlaybackRate(1, DEFAULT_PLAYBACK_RATES, -1)).toBe(0.75)
      expect(stepPlaybackRate(2, DEFAULT_PLAYBACK_RATES, 1)).toBeUndefined()
      expect(stepPlaybackRate(0.5, DEFAULT_PLAYBACK_RATES, -1)).toBeUndefined()
      expect(stepPlaybackRate(1.5, [0.5, 1, 2], 1)).toBe(2)
      expect(stepPlaybackRate(1.5, [0.5, 1, 2], -1)).toBe(1)
      expect(stepPlaybackRate(0.8, [0.5, 1, 2], 1)).toBe(1)
      expect(stepPlaybackRate(0.8, [0.5, 1, 2], -1)).toBe(0.5)
      expect(stepPlaybackRate(1, [], 1)).toBeUndefined()
      expect(stepPlaybackRate(1, DEFAULT_PLAYBACK_RATES, 0)).toBeUndefined()
    }))

  it.effect("steps and clamps the volume without float dust", () =>
    Effect.gen(function*() {
      expect(stepVolume(0.5, 0.1)).toBe(0.6)
      expect(stepVolume(0.1, 0.2)).toBe(0.3)
      expect(stepVolume(0.5, -0.1)).toBe(0.4)
      expect(stepVolume(0.95, 0.1)).toBe(1)
      expect(stepVolume(0.05, -0.1)).toBe(0)
      expect(stepVolume(1, 0.1)).toBe(1)
      expect(stepVolume(0, -0.1)).toBe(0)
      expect(stepVolume(Number.NaN, -0.1)).toBe(0.9)
      expect(stepVolume(0.5, Number.NaN)).toBe(0.5)
    }))
})

describe("playback keyboard intents", () => {
  it.effect("maps play, mute and fullscreen keys to typed intents", () =>
    Effect.gen(function*() {
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: " " }))
        .toStrictEqual(PlaybackIntent.TogglePlaybackRequested())
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "k" }))
        .toStrictEqual(PlaybackIntent.TogglePlaybackRequested())
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "K" }))
        .toStrictEqual(PlaybackIntent.TogglePlaybackRequested())
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "m" }))
        .toStrictEqual(PlaybackIntent.MuteToggleRequested())
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "M" }))
        .toStrictEqual(PlaybackIntent.MuteToggleRequested())
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "f" }))
        .toStrictEqual(PlaybackIntent.FullscreenToggleRequested())
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "F" }))
        .toStrictEqual(PlaybackIntent.FullscreenToggleRequested())
    }))

  it.effect("seeks with arrows, long keys, percent keys and boundaries", () =>
    Effect.gen(function*() {
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "ArrowLeft" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 15 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "ArrowRight" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 25 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "j" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 10 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "l" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 30 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "L" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 30 }))

      expect(keyboardIntent(stateWith({ currentTime: 2, duration: 10 }), DEFAULT_PLAYBACK_RATES, { key: "ArrowLeft" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 0 }))
      expect(keyboardIntent(stateWith({ currentTime: 8, duration: 10 }), DEFAULT_PLAYBACK_RATES, { key: "ArrowRight" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 10 }))
      expect(keyboardIntent(stateWith({ currentTime: 0 }), DEFAULT_PLAYBACK_RATES, { key: "ArrowLeft" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ currentTime: 100 }), DEFAULT_PLAYBACK_RATES, { key: "ArrowRight" }))
        .toBeUndefined()

      expect(keyboardIntent(stateWith({ currentTime: 0 }), DEFAULT_PLAYBACK_RATES, { key: "1" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 10 }))
      expect(keyboardIntent(stateWith({ currentTime: 0 }), DEFAULT_PLAYBACK_RATES, { key: "5" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 50 }))
      expect(keyboardIntent(stateWith({ currentTime: 0 }), DEFAULT_PLAYBACK_RATES, { key: "9" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 90 }))
      expect(keyboardIntent(stateWith({ currentTime: 50 }), DEFAULT_PLAYBACK_RATES, { key: "5" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ duration: 0, currentTime: 0 }), DEFAULT_PLAYBACK_RATES, { key: "5" }))
        .toBeUndefined()

      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "Home" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 0 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "End" }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 100 }))
      expect(keyboardIntent(stateWith({ currentTime: 0 }), DEFAULT_PLAYBACK_RATES, { key: "Home" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ currentTime: 100 }), DEFAULT_PLAYBACK_RATES, { key: "End" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ duration: 0, currentTime: 0 }), DEFAULT_PLAYBACK_RATES, { key: "End" }))
        .toBeUndefined()
    }))

  it.effect("requests one frame in either direction only for a paused recording", () =>
    Effect.gen(function*() {
      const shortcut = (key: string, state = baseState) => keyboardIntent(state, DEFAULT_PLAYBACK_RATES, { key })
      expect(shortcut(",")).toStrictEqual({ _tag: "FrameStepRequested", direction: -1 })
      expect(shortcut(".")).toStrictEqual({ _tag: "FrameStepRequested", direction: 1 })
      expect(shortcut(".", stateWith({ paused: false }))).toBeUndefined()
      expect(shortcut(",", stateWith({ duration: 0 }))).toBeUndefined()
      expect(shortcut("<")).toStrictEqual(PlaybackIntent.PlaybackRateRequested({ rate: 0.75 }))
    }).pipe(Effect.scoped))

  it.effect("steps volume and playback rate with the arrow and speed keys", () =>
    Effect.gen(function*() {
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "ArrowUp" }))
        .toStrictEqual(PlaybackIntent.VolumeRequested({ volume: 0.55 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "ArrowDown" }))
        .toStrictEqual(PlaybackIntent.VolumeRequested({ volume: 0.45 }))
      expect(keyboardIntent(stateWith({ volume: 1 }), DEFAULT_PLAYBACK_RATES, { key: "ArrowUp" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ volume: 0 }), DEFAULT_PLAYBACK_RATES, { key: "ArrowDown" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ volume: Number.NaN }), DEFAULT_PLAYBACK_RATES, { key: "ArrowUp" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ volume: Number.NaN }), DEFAULT_PLAYBACK_RATES, { key: "ArrowDown" }))
        .toStrictEqual(PlaybackIntent.VolumeRequested({ volume: 0.95 }))

      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: ">" }))
        .toStrictEqual(PlaybackIntent.PlaybackRateRequested({ rate: 1.25 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "<" }))
        .toStrictEqual(PlaybackIntent.PlaybackRateRequested({ rate: 0.75 }))
      expect(keyboardIntent(stateWith({ playbackRate: 2 }), DEFAULT_PLAYBACK_RATES, { key: ">" }))
        .toBeUndefined()
      expect(keyboardIntent(stateWith({ playbackRate: 0.5 }), DEFAULT_PLAYBACK_RATES, { key: "<" }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, [], { key: ">" })).toBeUndefined()
      expect(keyboardIntent(baseState, [0.5, 1, 2], { key: ">" }))
        .toStrictEqual(PlaybackIntent.PlaybackRateRequested({ rate: 2 }))
    }))

  it.effect("ignores editable targets, composition, modifiers, repeats and unknown keys", () =>
    Effect.gen(function*() {
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: " ", editable: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: " ", composing: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "k", ctrl: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "f", alt: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "f", meta: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: " ", repeat: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "k", repeat: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "m", repeat: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "f", repeat: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "ArrowRight", repeat: true }))
        .toStrictEqual(PlaybackIntent.SeekRequested({ time: 25 }))
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "Enter" }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: ",", ctrl: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: ".", editable: true }))
        .toBeUndefined()
      expect(keyboardIntent(baseState, DEFAULT_PLAYBACK_RATES, { key: "?" }))
        .toBeUndefined()
    }))
})
