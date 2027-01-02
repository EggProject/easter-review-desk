import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, TestGlobalEvents } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  MediaPlayer,
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerFullscreen,
  MediaPlayerPlay,
  MediaPlayerPlaybackSpeed,
  MediaPlayerSeek,
  MediaPlayerShortcuts,
  MediaPlayerShortcutsEvents,
  MediaPlayerTime,
  MediaPlayerVideo,
  PlaybackIntent,
  ShortcutLabels,
  clampPlaybackTime,
  normalizePlaybackRate,
  normalizePlaybackState,
  normalizeVolume
} from "../src/media-player.ts"
import type { PlaybackState } from "../src/media-player.ts"
import { ObservePlaybackGestures } from "../src/gestures.ts"
import { ObserveSeekPointer } from "../src/seek-preview.ts"

const HarnessLabels = Schema.Struct({
  player: Schema.String,
  play: Schema.String,
  pause: Schema.String,
  seek: Schema.String,
  speed: Schema.String,
  fullscreen: Schema.String,
  exitFullscreen: Schema.String,
  shortcuts: ShortcutLabels
})

type HarnessLabels = typeof HarnessLabels.Type

const HarnessProps = Schema.Struct({
  state: Schema.Struct({
    paused: Schema.Boolean,
    currentTime: Schema.Number,
    duration: Schema.Number,
    playbackRate: Schema.Number,
    muted: Schema.Boolean,
    volume: Schema.Number,
    fullscreen: Schema.Boolean
  }),
  labels: HarnessLabels,
  speeds: Schema.optional(Schema.Array(Schema.Number)),
  disabled: Schema.optional(Schema.Boolean),
  showTooltip: Schema.optional(Schema.Boolean)
})

type HarnessProps = typeof HarnessProps.Type

const english: HarnessLabels = {
  player: "Recording player",
  play: "Play",
  pause: "Pause",
  seek: "Seek",
  speed: "Speed",
  fullscreen: "Enter fullscreen",
  exitFullscreen: "Exit fullscreen",
  shortcuts: {
    title: "Keyboard shortcuts",
    close: "Close",
    playPause: "Play or pause",
    seekShort: "Seek 5 seconds",
    seekLong: "Seek 10 seconds",
    frame: "Step one frame",
    seekPercent: "Seek to percent",
    seekEnds: "Start or end",
    volume: "Change volume",
    mute: "Mute",
    speed: "Change speed",
    fullscreen: "Fullscreen"
  }
}

const hungarian: HarnessLabels = {
  player: "Felvétel lejátszója",
  play: "Lejátszás",
  pause: "Szünet",
  seek: "Keresés",
  speed: "Sebesség",
  fullscreen: "Teljes képernyő",
  exitFullscreen: "Kilépés a teljes képernyőből",
  shortcuts: {
    title: "Billentyűparancsok",
    close: "Bezárás",
    playPause: "Lejátszás vagy szünet",
    seekShort: "Ugrás 5 másodpercet",
    seekLong: "Ugrás 10 másodpercet",
    frame: "Képkocka léptetése",
    seekPercent: "Ugrás százalékra",
    seekEnds: "Elejére vagy végére",
    volume: "Hangerő módosítása",
    mute: "Némítás",
    speed: "Sebesség módosítása",
    fullscreen: "Teljes képernyő"
  }
}

const baseState: PlaybackState = {
  paused: true,
  currentTime: 10,
  duration: 100,
  playbackRate: 1,
  muted: false,
  volume: 0.5,
  fullscreen: false
}

const VideoHarness = Html.component({
  name: "MediaPlayerHarness",
  props: HarnessProps,
  model: Schema.Struct({
    paused: Schema.Boolean,
    currentTime: Schema.Number,
    duration: Schema.Number,
    playbackRate: Schema.Number,
    muted: Schema.Boolean,
    volume: Schema.Number,
    fullscreen: Schema.Boolean
  }),
  message: PlaybackIntent,
  events: PlaybackIntent
}).make({
  init: ($): PlaybackState => normalizePlaybackState($.props.state),
  update: {
    TogglePlaybackRequested: ($) =>
      $.evolve({ paused: !$.model.paused })
        .emit(PlaybackIntent.TogglePlaybackRequested()),
    SeekRequested: ($, { time }) =>
      $.evolve({ currentTime: clampPlaybackTime(time, $.model.duration) })
        .emit(PlaybackIntent.SeekRequested({ time })),
    PlaybackRateRequested: ($, { rate }) =>
      $.evolve({ playbackRate: normalizePlaybackRate(rate) })
        .emit(PlaybackIntent.PlaybackRateRequested({ rate })),
    MuteToggleRequested: ($) =>
      $.evolve({ muted: !$.model.muted })
        .emit(PlaybackIntent.MuteToggleRequested()),
    VolumeRequested: ($, { volume }) =>
      $.evolve({ volume: normalizeVolume(volume) })
        .emit(PlaybackIntent.VolumeRequested({ volume })),
    FrameStepRequested: ($, { direction }) => $.emit(PlaybackIntent.FrameStepRequested({ direction })),
    FullscreenToggleRequested: ($) =>
      $.evolve({ fullscreen: !$.model.fullscreen })
        .emit(PlaybackIntent.FullscreenToggleRequested())
  },
  view: (h, model) => {
    const disabled = h.props.disabled
    const speeds = h.props.speeds
    return MediaPlayer(h, {
      props: {
        label: h.props.labels.player,
        shortcuts: h.props.labels.shortcuts,
        state: model,
        ...(speeds === undefined ? {} : { speeds }),
        ...(disabled === undefined ? {} : { disabled })
      },
      onEmit: {
        TogglePlaybackRequested: (event) => event,
        SeekRequested: (event) => event,
        PlaybackRateRequested: (event) => event,
        MuteToggleRequested: (event) => event,
        VolumeRequested: (event) => event,
        FrameStepRequested: (event) => event,
        FullscreenToggleRequested: (event) => event
      },
      slots: {
        content: [
          MediaPlayerVideo(h, {
            src: "/recording.webm",
            muted: true,
            playsInline: true,
            class: "size-full"
          }),
          MediaPlayerControls(h, {
            class: "grid grid-cols-[auto_1fr_auto_auto]",
            children: [
              MediaPlayerControlsOverlay(h),
              MediaPlayerSeek(h, {
                currentTime: model.currentTime,
                duration: model.duration,
                label: h.props.labels.seek,
                ...(disabled === undefined ? {} : { disabled }),
                ...(h.props.showTooltip === undefined
                  ? {}
                  : { showTooltip: h.props.showTooltip }),
                onSeek: (time) => PlaybackIntent.SeekRequested({ time })
              }),
              MediaPlayerPlay(h, {
                paused: model.paused,
                label: model.paused ? h.props.labels.play : h.props.labels.pause,
                ...(disabled === undefined ? {} : { disabled }),
                onPress: PlaybackIntent.TogglePlaybackRequested()
              }),
              MediaPlayerTime(h, {
                currentTime: model.currentTime,
                duration: model.duration
              }),
              MediaPlayerPlaybackSpeed(h, {
                props: {
                  label: h.props.labels.speed,
                  playbackRate: model.playbackRate,
                  ...(speeds === undefined ? {} : { speeds }),
                  ...(disabled === undefined ? {} : { disabled })
                },
                onEmit: {
                  PlaybackRateRequested: ({ rate }) =>
                    PlaybackIntent.PlaybackRateRequested({ rate })
                }
              }),
              MediaPlayerFullscreen(h, {
                fullscreen: model.fullscreen,
                label: model.fullscreen
                  ? h.props.labels.exitFullscreen
                  : h.props.labels.fullscreen,
                ...(disabled === undefined ? {} : { disabled }),
                onPress: PlaybackIntent.FullscreenToggleRequested()
              })
            ]
          })
        ]
      }
    })
  }
})

const ShortcutsHarnessMessage = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {}
})

const ShortcutsHarness = Html.component({
  name: "ShortcutsHarness",
  props: Schema.Struct({ labels: ShortcutLabels }),
  model: Schema.Null,
  message: ShortcutsHarnessMessage,
  events: MediaPlayerShortcutsEvents
}).make({
  init: () => null,
  update: {
    Opened: ($) => $.emit(MediaPlayerShortcutsEvents.Opened()),
    Closed: ($) => $.emit(MediaPlayerShortcutsEvents.Closed())
  },
  view: (h) =>
    MediaPlayerShortcuts(h, {
      props: { labels: h.props.labels, active: true },
      onEmit: {
        Opened: () => ShortcutsHarnessMessage.Opened(),
        Closed: () => ShortcutsHarnessMessage.Closed()
      }
    })
})

const player = Locator.attr("data-slot", "media-player")
const video = Locator.attr("data-slot", "media-player-video")
const controls = Locator.attr("data-slot", "media-player-controls")
const overlay = Locator.attr("data-slot", "media-player-controls-overlay")
const seek = Locator.attr("data-slot", "media-player-seek")
const time = Locator.attr("data-slot", "media-player-time")
const playButton = Locator.attr("data-slot", "media-player-play")
const speedButton = Locator.attr("data-slot", "media-player-playback-speed")
const fullscreenButton = Locator.attr("data-slot", "media-player-fullscreen")
const shortcuts = Locator.attr("data-slot", "media-player-shortcuts")
const seekSlider = HtmlLocator.role("slider", { name: "Seek" })

const layer = Layer.merge(TestHost.layer(), TestGlobalEvents.layer)

describe("MediaPlayer", () => {
  it.effect("composes the real video, control bar, time, seek and speed controls", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english
      })

      yield* play.expect(player).toHaveAttributes({
        class: "review-desk-media-player",
        role: "region",
        "aria-label": english.player,
        "aria-disabled": false,
        "data-disabled": false,
        "data-slot": "media-player",
        "data-mode": "dark",
        dir: "ltr",
        tabindex: "0"
      })
      yield* play.expect(Locator.tag("video")).toExist()
      yield* play.expect(video).toHaveAttributes({
        class: "review-desk-media-player-video size-full",
        "data-slot": "media-player-video",
        src: "/recording.webm",
        muted: "",
        playsinline: ""
      })
      yield* play.expect(video).toHaveAttribute("loop", false)
      yield* play.expect(video).toHaveAttribute("autoplay", false)
      yield* play.expect(controls).toHaveAttributes({
        class: "review-desk-media-player-controls grid grid-cols-[auto_1fr_auto_auto]",
        "data-slot": "media-player-controls",
        "data-mode": "dark",
        "data-visible": ""
      })
      yield* play.expect(overlay).toHaveAttributes({
        class: "review-desk-media-player-controls-overlay",
        "data-slot": "media-player-controls-overlay",
        "aria-hidden": "true"
      })
      yield* play.expect(time).toHaveAttributes({
        class: "review-desk-media-player-time",
        "data-slot": "media-player-time"
      })
      yield* play.expect(time).toHaveText("0:10/1:40")
      yield* play.expect(
        Locator.inside(time, Locator.attr("data-slot", "media-player-current-time"))
      ).toHaveText("0:10")
      yield* play.expect(
        Locator.inside(time, Locator.attr("data-slot", "media-player-duration"))
      ).toHaveText("1:40")
      yield* play.expect(playButton).toHaveAttributes({
        class: "review-desk-media-player-button review-desk-media-player-play review-desk-tooltip-trigger",
        "data-slot": "media-player-play",
        "data-paused": "",
        "aria-label": english.play,
        type: "button"
      })
      yield* play.expect(
        Locator.inside(playButton, Locator.className("review-desk-media-player-icon-play"))
      ).toExist()
      yield* play.expect(
        Locator.inside(playButton, Locator.className("review-desk-media-player-icon-pause"))
      ).toExist()
      yield* play.expect(fullscreenButton).toHaveAttributes({
        class: "review-desk-media-player-button review-desk-media-player-fullscreen review-desk-tooltip-trigger",
        "data-slot": "media-player-fullscreen",
        "aria-label": english.fullscreen,
        type: "button"
      })
      yield* play.expect(fullscreenButton).toHaveAttribute("data-fullscreen", false)
      yield* play.expect(
        Locator.inside(fullscreenButton, Locator.className("review-desk-media-player-icon-maximize"))
      ).toExist()
      yield* play.expect(
        Locator.inside(fullscreenButton, Locator.className("review-desk-media-player-icon-minimize"))
      ).toExist()
      yield* play.expect(speedButton).toHaveAttributes({
        class: "review-desk-media-player-button review-desk-media-player-playback-speed review-desk-tooltip-trigger",
        "data-slot": "media-player-playback-speed",
        "aria-label": english.speed
      })
      yield* play.expect(speedButton).toHaveText("1x")
      yield* play.expect(
        Locator.inside(speedButton, Locator.tag("svg"))
      ).toBeAbsent()
      yield* play.expect(seek).toHaveAttribute("data-slot", "media-player-seek")
      yield* play.expect(seekSlider).toHaveAttributes({
        type: "range",
        "aria-label": english.seek,
        "aria-valuetext": "0:10",
        "aria-valuenow": "10",
        min: "0",
        max: "100"
      })
      yield* play.expect(
        Locator.inside(seek, Locator.className("review-desk-media-player-seek-preview"))
      ).toHaveText("0:10")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("keeps whole-second keyboard steps independent of the continuous pointer position", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, { state: { ...baseState, currentTime: 12.4 }, labels: english })
      yield* play.keydown(seekSlider, "ArrowRight")
      yield* play.expect(seekSlider).toHaveAttribute("aria-valuenow", "13")
      yield* play.keydown(seekSlider, "PageUp")
      yield* play.expect(seekSlider).toHaveAttribute("aria-valuenow", "23")
      yield* play.keydown(seekSlider, "ArrowLeft", { shift: true })
      yield* play.expect(seekSlider).toHaveAttribute("aria-valuenow", "13")
      yield* play.keydown(seekSlider, "PageDown")
      yield* play.expect(seekSlider).toHaveAttribute("aria-valuenow", "3")
      yield* play.keydown(seekSlider, "ArrowDown")
      yield* play.expect(seekSlider).toHaveAttribute("aria-valuenow", "2")
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("previews the pointer position without seeking and pairs taps by region", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, { state: baseState, labels: english })
      const preview = Locator.attr("data-slot", "media-player-seek-preview")
      yield* play.mounted(ObserveSeekPointer, 0.39)
      yield* play.expect(preview).toHaveText("0:39")
      yield* play.expect(time).toHaveText("0:10/1:40")
      yield* play.mounted(ObserveSeekPointer, null)
      yield* play.expect(preview).toHaveText("0:10")
      yield* play.mounted(ObservePlaybackGestures, "ToggleControls")
      yield* play.expect(player).toHaveAttribute("data-controls-hidden")
      yield* play.mounted(ObservePlaybackGestures, "ToggleControls")
      yield* play.expect(player).toHaveAttribute("data-controls-hidden", false)
      yield* play.mounted(ObservePlaybackGestures, "SeekBackward")
      yield* play.mounted(ObservePlaybackGestures, "SeekForward")
      yield* play.mounted(ObservePlaybackGestures, "ToggleFullscreen")
      expect(play.root.emitted).toStrictEqual([
        PlaybackIntent.SeekRequested({ time: 0 }),
        PlaybackIntent.SeekRequested({ time: 10 }),
        PlaybackIntent.FullscreenToggleRequested()
      ])
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("toggles playback from the video and play button and emits typed intents", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english
      })

      yield* play.mounted(ObservePlaybackGestures, "TogglePlayback")
      yield* play.expect(playButton).toHaveAttribute("data-paused", false)
      yield* play.expect(
        HtmlLocator.role("button", { name: english.pause })
      ).toExist()

      yield* play.click(playButton)
      yield* play.expect(playButton).toHaveAttribute("data-paused")
      yield* play.expect(
        HtmlLocator.role("button", { name: english.play })
      ).toExist()

      yield* play.click(fullscreenButton)
      yield* play.expect(fullscreenButton).toHaveAttribute("data-fullscreen")
      yield* play.expect(
        HtmlLocator.role("button", { name: english.exitFullscreen })
      ).toExist()

      expect(play.root.emitted).toStrictEqual([
        PlaybackIntent.TogglePlaybackRequested(),
        PlaybackIntent.TogglePlaybackRequested(),
        PlaybackIntent.FullscreenToggleRequested()
      ])
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("opens the speed menu, marks the current rate and emits the picked rate", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english
      })
      const menu = Locator.attr("data-slot", "media-player-playback-speed-menu")
      const currentRate = HtmlLocator.role("menuitemradio", { name: "1×" })
      const slowerRate = HtmlLocator.role("menuitemradio", { name: "0.5×" })
      const pickedRate = HtmlLocator.role("menuitemradio", { name: "1.5×" })

      yield* play.expect(speedButton).toHaveAttribute("aria-expanded", "false")
      yield* play.click(speedButton)
      yield* play.expect(menu).toExist()
      yield* play.expect(speedButton).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(currentRate).toHaveAttribute("aria-checked", "true")
      yield* play.expect(slowerRate).toHaveAttribute("aria-checked", "false")
      yield* play.expect(pickedRate).toHaveAttribute("aria-checked", "false")

      yield* play.keydown(pickedRate, "Enter")
      yield* play.expect(speedButton).toHaveText("1.5x")
      yield* play.expect(speedButton).toHaveAttribute("aria-expanded", "false")

      yield* play.click(speedButton)
      yield* play.expect(
        HtmlLocator.role("menuitemradio", { name: "1.5×" })
      ).toHaveAttribute("aria-checked", "true")
      yield* play.focus(HtmlLocator.role("menuitemradio", { name: "2×" }))
      yield* play.press("Escape")
      yield* play.expect(speedButton).toHaveAttribute("aria-expanded", "false")

      expect(play.root.emitted).toStrictEqual([
        PlaybackIntent.PlaybackRateRequested({ rate: 1.5 })
      ])
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("maps keyboard shortcuts and the seek slider to typed intents", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english
      })

      yield* play.focus(player)
      yield* play.press("ArrowRight")
      yield* play.expect(time).toHaveText("0:15/1:40")
      yield* play.expect(seekSlider).toHaveAttribute("aria-valuenow", "15")
      yield* play.press("l")
      yield* play.expect(time).toHaveText("0:25/1:40")
      yield* play.press("j")
      yield* play.expect(time).toHaveText("0:15/1:40")
      yield* play.press("1")
      yield* play.expect(time).toHaveText("0:10/1:40")
      yield* play.press("End")
      yield* play.expect(time).toHaveText("1:40/1:40")
      yield* play.press("Home")
      yield* play.expect(time).toHaveText("0:00/1:40")

      yield* play.press("ArrowUp")
      yield* play.press("ArrowDown")
      yield* play.press("m")
      yield* play.press(" ")
      yield* play.expect(playButton).toHaveAttribute("data-paused", false)
      yield* play.press("k")
      yield* play.expect(playButton).toHaveAttribute("data-paused")
      yield* play.press(">")
      yield* play.expect(speedButton).toHaveText("1.25x")
      yield* play.press("<")
      yield* play.expect(speedButton).toHaveText("1x")
      yield* play.press("f")
      yield* play.expect(fullscreenButton).toHaveAttribute("data-fullscreen")

      yield* play.press("f", { ctrl: true })
      yield* play.expectIgnored()
      yield* play.press(" ", { repeat: true })
      yield* play.expectIgnored()
      yield* play.press(" ", { editable: true })
      yield* play.expectIgnored()
      yield* play.press("Home")
      yield* play.expectIgnored()

      yield* play.keydown(seekSlider, "End")
      yield* play.expect(time).toHaveText("1:40/1:40")
      yield* play.keydown(seekSlider, "Home")
      yield* play.expect(time).toHaveText("0:00/1:40")

      expect(play.root.emitted).toStrictEqual([
        PlaybackIntent.SeekRequested({ time: 15 }),
        PlaybackIntent.SeekRequested({ time: 25 }),
        PlaybackIntent.SeekRequested({ time: 15 }),
        PlaybackIntent.SeekRequested({ time: 10 }),
        PlaybackIntent.SeekRequested({ time: 100 }),
        PlaybackIntent.SeekRequested({ time: 0 }),
        PlaybackIntent.VolumeRequested({ volume: 0.55 }),
        PlaybackIntent.VolumeRequested({ volume: 0.5 }),
        PlaybackIntent.MuteToggleRequested(),
        PlaybackIntent.TogglePlaybackRequested(),
        PlaybackIntent.TogglePlaybackRequested(),
        PlaybackIntent.PlaybackRateRequested({ rate: 1.25 }),
        PlaybackIntent.PlaybackRateRequested({ rate: 1 }),
        PlaybackIntent.FullscreenToggleRequested(),
        PlaybackIntent.SeekRequested({ time: 100 }),
        PlaybackIntent.SeekRequested({ time: 0 })
      ])
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("keeps unknowns normalized and shows disabled and tooltip states", () =>
    Effect.gen(function*() {
      const unknown = yield* HtmlPlay.make(VideoHarness, {
        state: { ...baseState, duration: 0, currentTime: 5 },
        labels: english
      })
      yield* unknown.expect(time).toHaveText("0:00/0:00")
      yield* unknown.expect(seekSlider).toHaveAttribute("disabled", "")
      yield* unknown.expect(playButton).toHaveAttribute("disabled", false)

      const disabled = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english,
        disabled: true
      })
      yield* disabled.expect(player).toHaveAttributes({
        "aria-disabled": "true",
        "data-disabled": ""
      })
      yield* disabled.expect(playButton).toHaveAttribute("disabled", "")
      yield* disabled.expect(fullscreenButton).toHaveAttribute("disabled", "")
      yield* disabled.expect(speedButton).toHaveAttribute("disabled", "")
      yield* disabled.expect(seekSlider).toHaveAttribute("disabled", "")
      yield* disabled.focus(player)
      expect(yield* TestGlobalEvents.fire("document", "keydown", { key: " " })).toBe(false)
      expect(yield* TestGlobalEvents.fire("document", "keydown", { key: "?" })).toBe(false)
      yield* disabled.expect(
        HtmlLocator.role("dialog", { name: english.shortcuts.title })
      ).toBeAbsent()
      expect(disabled.root.emitted).toStrictEqual([])

      const noTooltip = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english,
        showTooltip: false
      })
      yield* noTooltip.expect(
        Locator.inside(seek, Locator.className("review-desk-media-player-seek-preview"))
      ).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("keeps native button activation and lets nested controls use the remaining player shortcuts", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, { state: baseState, labels: english })
      yield* play.focus(fullscreenButton)
      yield* play.press(" ")
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([])
      yield* play.click(fullscreenButton)
      yield* play.focus(seekSlider)
      yield* play.press("k")
      yield* play.focus(speedButton)
      yield* play.press("m")
      expect(play.root.emitted).toStrictEqual([
        PlaybackIntent.FullscreenToggleRequested(),
        PlaybackIntent.TogglePlaybackRequested(),
        PlaybackIntent.MuteToggleRequested()
      ])
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("leaves shortcuts closed while the player has no focus", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english
      })
      expect(yield* TestGlobalEvents.fire("document", "keydown", { key: "?" })).toBe(false)
      yield* play.expect(shortcuts).toBeAbsent()
      yield* play.focus(player)
      yield* play.press("?")
      yield* play.expect(shortcuts).toExist()
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("opens shortcuts with '?', marks the initial focus, lists the keys and closes on '?' and click", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english
      })
      const dialog = HtmlLocator.role("dialog", { name: english.shortcuts.title })
      const close = HtmlLocator.role("button", { name: english.shortcuts.close })
      const list = Locator.inside(shortcuts, Locator.tag("dl"))

      yield* play.focus(player)
      yield* play.press("?")
      yield* play.expect(dialog).toExist()
      yield* play.expect(shortcuts).toHaveAttributes({
        class: "review-desk-media-player-shortcuts",
        "data-slot": "media-player-shortcuts"
      })
      yield* play.expect(
        HtmlLocator.role("heading", { name: english.shortcuts.title, level: 2 })
      ).toExist()
      yield* play.expect(list).toHaveAttributes({
        tabindex: "0",
        "aria-label": english.shortcuts.title
      })
      for (const label of [
        english.shortcuts.playPause,
        english.shortcuts.seekShort,
        english.shortcuts.seekLong,
        english.shortcuts.frame,
        english.shortcuts.seekPercent,
        english.shortcuts.seekEnds,
        english.shortcuts.volume,
        english.shortcuts.mute,
        english.shortcuts.speed,
        english.shortcuts.fullscreen
      ]) {
        yield* play.expect(Locator.inside(shortcuts, Locator.text(label))).toExist()
      }
      for (const key of [
        "Space", "K", "←", "→", "J", "L", ",", ".", "0–9", "Home", "End", "↑", "↓", "M", "<", ">", "F", "?"
      ]) {
        yield* play.expect(Locator.inside(shortcuts, Locator.text(key))).toExist()
      }

      yield* play.expect(close).toHaveAttribute("autofocus")
      yield* play.keydown(dialog, "?")
      yield* play.expect(dialog).toBeAbsent()

      yield* play.focus(player)
      yield* play.press("?")
      yield* play.expect(dialog).toExist()
      yield* play.click(close)
      yield* play.expect(dialog).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("updates the labels of the controls and the open shortcuts dialog in place", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english
      })
      yield* play.focus(player)
      yield* play.press("?")

      yield* play.expect(
        HtmlLocator.role("dialog", { name: english.shortcuts.title })
      ).toExist()

      play.root.setProps({ state: baseState, labels: hungarian })

      yield* play.expect(
        HtmlLocator.role("dialog", { name: hungarian.shortcuts.title })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("heading", { name: hungarian.shortcuts.title, level: 2 })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.shortcuts.close })
      ).toExist()
      yield* play.expect(
        Locator.inside(shortcuts, Locator.text(hungarian.shortcuts.playPause))
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.play })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.speed })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("slider", { name: hungarian.seek })
      ).toExist()
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("omits the speed row and hides the speed menu when no speeds are offered", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(VideoHarness, {
        state: baseState,
        labels: english,
        speeds: []
      })

      yield* play.expect(speedButton).toBeAbsent()
      yield* play.focus(player)
      yield* play.press("?")
      yield* play.expect(
        HtmlLocator.role("dialog", { name: english.shortcuts.title })
      ).toExist()
      yield* play.expect(
        Locator.inside(shortcuts, Locator.text(english.shortcuts.speed))
      ).toBeAbsent()
      yield* play.expect(
        Locator.inside(shortcuts, Locator.text("<"))
      ).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(layer)))

  it.effect("emits typed events when the shortcuts dialog opens and closes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ShortcutsHarness, {
        labels: english.shortcuts
      })
      const dialog = HtmlLocator.role("dialog", { name: english.shortcuts.title })

      yield* play.expect(dialog).toBeAbsent()
      yield* play.press("?")
      yield* play.expect(dialog).toExist()
      yield* play.keydown(dialog, "?")
      yield* play.expect(dialog).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        MediaPlayerShortcutsEvents.Opened(),
        MediaPlayerShortcutsEvents.Closed()
      ])
    }).pipe(Effect.scoped, Effect.provide(layer)))
})
