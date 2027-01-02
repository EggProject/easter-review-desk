import { Schema } from "effect"
import { UiSchema } from "effect/ui"

export const PlaybackState = Schema.Struct({
  paused: Schema.Boolean,
  currentTime: Schema.Number,
  duration: Schema.Number,
  playbackRate: Schema.Number,
  muted: Schema.Boolean,
  volume: Schema.Number,
  fullscreen: Schema.Boolean
})

export type PlaybackState = typeof PlaybackState.Type

export const PlaybackIntent = UiSchema.TaggedEnum({
  TogglePlaybackRequested: {},
  SeekRequested: { time: Schema.Number },
  PlaybackRateRequested: { rate: Schema.Number },
  MuteToggleRequested: {},
  VolumeRequested: { volume: Schema.Number },
  FullscreenToggleRequested: {},
  FrameStepRequested: { direction: Schema.Literals([-1, 1]) }
})

export type PlaybackIntent = typeof PlaybackIntent.Type

export const PlaybackSpeedEvents = UiSchema.TaggedEnum({
  PlaybackRateRequested: { rate: Schema.Number }
})

export type PlaybackSpeedEvents = typeof PlaybackSpeedEvents.Type

export const DEFAULT_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const

export const PLAYBACK_SEEK_STEP_SECONDS = 5
export const PLAYBACK_SEEK_LONG_STEP_SECONDS = 10
export const PLAYBACK_VOLUME_STEP = 0.05
export const PLAYBACK_SEEK_SLIDER_STEP = 1
export const PLAYBACK_SEEK_SLIDER_LARGE_STEP = 10

export interface PlaybackKeyboardInput {
  readonly key: string
  readonly shift?: boolean | undefined
  readonly ctrl?: boolean | undefined
  readonly alt?: boolean | undefined
  readonly meta?: boolean | undefined
  readonly repeat?: boolean | undefined
  readonly editable?: boolean | undefined
  readonly composing?: boolean | undefined
}

export function normalizeDuration(duration: number): number {
  return Number.isFinite(duration) && duration > 0 ? duration : 0
}

export function clampPlaybackTime(time: number, duration: number): number {
  const maximum = normalizeDuration(duration)
  if (!Number.isFinite(time) || time <= 0 || maximum === 0) return 0
  return Math.min(maximum, time)
}

export function normalizePlaybackRate(rate: number): number {
  return Number.isFinite(rate) && rate > 0 ? rate : 1
}

export function normalizePlaybackRates(
  rates: ReadonlyArray<number> | undefined
): ReadonlyArray<number> {
  if (rates === undefined) return [...DEFAULT_PLAYBACK_RATES]
  const unique: Array<number> = []
  for (const rate of rates) {
    if (!Number.isFinite(rate) || rate <= 0 || unique.includes(rate)) continue
    unique.push(rate)
  }
  return unique.sort((left, right) => left - right)
}

export function normalizeVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1
  return Math.min(1, Math.max(0, volume))
}

export function normalizePlaybackState(state: PlaybackState): PlaybackState {
  const duration = normalizeDuration(state.duration)
  return {
    paused: state.paused,
    currentTime: clampPlaybackTime(state.currentTime, duration),
    duration,
    playbackRate: normalizePlaybackRate(state.playbackRate),
    muted: state.muted,
    volume: normalizeVolume(state.volume),
    fullscreen: state.fullscreen
  }
}

export function formatPlaybackTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remaining = total % 60
  const paddedSeconds = String(remaining).padStart(2, String(0))
  if (hours > 0) {
    return String(hours) + ":" + String(minutes).padStart(2, String(0)) + ":" + paddedSeconds
  }
  return String(minutes) + ":" + paddedSeconds
}

export function formatPlaybackRate(rate: number): string {
  return String(normalizePlaybackRate(rate)) + "x"
}

export function seekBy(currentTime: number, duration: number, seconds: number): number {
  const maximum = normalizeDuration(duration)
  const current = clampPlaybackTime(currentTime, maximum)
  if (!Number.isFinite(seconds)) return current
  return clampPlaybackTime(current + seconds, maximum)
}

export function seekToPercent(duration: number, percent: number): number {
  const maximum = normalizeDuration(duration)
  if (maximum === 0 || !Number.isFinite(percent)) return 0
  const clampedPercent = Math.min(100, Math.max(0, percent))
  return clampPlaybackTime(maximum * clampedPercent / 100, maximum)
}

export function stepPlaybackRate(
  currentRate: number,
  rates: ReadonlyArray<number>,
  direction: number
): number | undefined {
  const normalizedRates = normalizePlaybackRates(rates)
  if (normalizedRates.length === 0 || direction === 0) return undefined
  const current = normalizePlaybackRate(currentRate)
  if (direction > 0) {
    return normalizedRates.find((rate) => rate > current)
  }
  for (let index = normalizedRates.length - 1; index >= 0; index--) {
    const rate = normalizedRates[index]
    if (rate !== undefined && rate < current) return rate
  }
  return undefined
}

export function stepVolume(volume: number, delta: number): number {
  if (!Number.isFinite(delta)) return normalizeVolume(volume)
  const next = normalizeVolume(volume) + delta
  return normalizeVolume(Math.round(next * 100) / 100)
}

export function keyboardIntent(
  state: PlaybackState,
  rates: ReadonlyArray<number>,
  input: PlaybackKeyboardInput
): PlaybackIntent | undefined {
  if (
    input.editable === true ||
    input.composing === true ||
    input.ctrl === true ||
    input.alt === true ||
    input.meta === true
  ) return undefined

  const normalized = normalizePlaybackState(state)
  const normalizedRates = normalizePlaybackRates(rates)
  const key = input.key
  const lowercase = key.length === 1 ? key.toLowerCase() : key

  if (key === "," || key === ".") {
    return normalized.paused && normalized.duration > 0
      ? PlaybackIntent.FrameStepRequested({ direction: key === "," ? -1 : 1 })
      : undefined
  }
  if (key === " " || lowercase === "k") {
    return input.repeat === true
      ? undefined
      : PlaybackIntent.TogglePlaybackRequested()
  }
  if (lowercase === "m") {
    if (input.repeat === true) return undefined
    return normalized.volume === 0
      ? PlaybackIntent.VolumeRequested({ volume: 0.25 })
      : PlaybackIntent.MuteToggleRequested()
  }
  if (lowercase === "f") {
    return input.repeat === true
      ? undefined
      : PlaybackIntent.FullscreenToggleRequested()
  }

  if (key === "ArrowLeft" || key === "ArrowRight") {
    const direction = key === "ArrowLeft" ? -1 : 1
    const time = seekBy(
      normalized.currentTime,
      normalized.duration,
      direction * PLAYBACK_SEEK_STEP_SECONDS
    )
    return time === normalized.currentTime ? undefined : PlaybackIntent.SeekRequested({ time })
  }
  if (lowercase === "j" || lowercase === "l") {
    const direction = lowercase === "j" ? -1 : 1
    const time = seekBy(
      normalized.currentTime,
      normalized.duration,
      direction * PLAYBACK_SEEK_LONG_STEP_SECONDS
    )
    return time === normalized.currentTime ? undefined : PlaybackIntent.SeekRequested({ time })
  }
  if (key === "ArrowUp" || key === "ArrowDown") {
    const direction = key === "ArrowUp" ? 1 : -1
    const volume = stepVolume(normalized.volume, direction * PLAYBACK_VOLUME_STEP)
    if (volume === normalized.volume && !(normalized.muted && volume > 0)) return undefined
    return PlaybackIntent.VolumeRequested({ volume })
  }
  if (key.length === 1 && key >= "0" && key <= "9") {
    const percent = Number(key) * 10
    const time = seekToPercent(normalized.duration, percent)
    return time === normalized.currentTime ? undefined : PlaybackIntent.SeekRequested({ time })
  }
  if (key === "Home" || key === "End") {
    const time = key === "Home" ? 0 : normalized.duration
    return time === normalized.currentTime ? undefined : PlaybackIntent.SeekRequested({ time })
  }
  if (key === ">" || key === "<") {
    const rate = stepPlaybackRate(
      normalized.playbackRate,
      normalizedRates,
      key === ">" ? 1 : -1
    )
    return rate === undefined ? undefined : PlaybackIntent.PlaybackRateRequested({ rate })
  }
  return undefined
}
