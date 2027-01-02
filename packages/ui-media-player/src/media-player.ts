import { Schema } from "effect"
import { MediaStatus, StatusAnnouncer } from "./status.ts"
export { MediaStatus } from "./status.ts"
import { Mount, UiSchema } from "effect/ui"
import { ObservePlaybackGestures, PlaybackGesture } from "./gestures.ts"
import { Html, HtmlSubscription } from "effect/ui/html"
import { Dialog } from "effect/ui/kit"
import { mediaPlayerIcon } from "./controls.ts"
import {
  PlaybackIntent,
  PlaybackState,
  keyboardIntent,
  normalizePlaybackRates,
  PLAYBACK_SEEK_LONG_STEP_SECONDS,
  seekBy
} from "./playback.ts"

export {
  DEFAULT_PLAYBACK_RATES,
  PLAYBACK_SEEK_LONG_STEP_SECONDS,
  PLAYBACK_SEEK_SLIDER_LARGE_STEP,
  PLAYBACK_SEEK_SLIDER_STEP,
  PLAYBACK_SEEK_STEP_SECONDS,
  PLAYBACK_VOLUME_STEP,
  PlaybackIntent,
  PlaybackSpeedEvents,
  PlaybackState,
  clampPlaybackTime,
  formatPlaybackRate,
  formatPlaybackTime,
  normalizeDuration,
  normalizePlaybackRate,
  normalizePlaybackRates,
  normalizePlaybackState,
  normalizeVolume,
  seekBy,
  seekToPercent,
  stepPlaybackRate,
  stepVolume
} from "./playback.ts"
export type { PlaybackKeyboardInput } from "./playback.ts"
export {
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerFullscreen,
  MediaPlayerPlay,
  MediaPlayerPlaybackSpeed,
  MediaPlayerSeek,
  MediaPlayerTime
} from "./controls.ts"
export type {
  MediaPlayerControlsOptions,
  MediaPlayerControlsOverlayOptions,
  MediaPlayerFullscreenOptions,
  MediaPlayerPlayOptions,
  MediaPlayerSeekOptions,
  MediaPlayerTimeOptions,
  PlaybackSpeedProps
} from "./controls.ts"

export const ShortcutLabels = Schema.Struct({
  title: Schema.String,
  close: Schema.String,
  playPause: Schema.String,
  seekShort: Schema.String,
  seekLong: Schema.String,
  frame: Schema.String,
  seekPercent: Schema.String,
  seekEnds: Schema.String,
  volume: Schema.String,
  mute: Schema.String,
  speed: Schema.String,
  fullscreen: Schema.String
})

export type ShortcutLabels = typeof ShortcutLabels.Type

const MediaPlayerProps = Schema.Struct({
  label: Schema.String,
  state: PlaybackState,
  status: Schema.optional(MediaStatus),
  shortcuts: Schema.optional(ShortcutLabels),
  speeds: Schema.optional(Schema.Array(Schema.Number)),
  disabled: Schema.optional(Schema.Boolean),
  dir: Schema.optional(Schema.Literals(["ltr", "rtl"]))
})

export type MediaPlayerProps = typeof MediaPlayerProps.Type

const PlayerMessage = UiSchema.TaggedEnum({
  FocusWithinChanged: { within: Schema.Boolean },
  RegionFocusChanged: { focused: Schema.Boolean },
  ShortcutsChanged: { open: Schema.Boolean },
  Requested: { intent: PlaybackIntent },
  Gesture: { gesture: PlaybackGesture }
})

export const MediaPlayer = Html.component({
  name: "MediaPlayer",
  props: MediaPlayerProps,
  model: Schema.Struct({ within: Schema.Boolean, focused: Schema.Boolean, open: Schema.Boolean, hidden: Schema.Boolean }),
  message: PlayerMessage,
  events: PlaybackIntent,
  slots: ["content"]
}).make({
  init: () => ({ within: false, focused: false, open: false, hidden: false }),
  update: {
    FocusWithinChanged: ($, { within }) => $.evolve({ within }),
    RegionFocusChanged: ($, { focused }) => $.evolve({ focused }),
    ShortcutsChanged: ($, { open }) => $.evolve({ open }),
    Requested: ($, { intent }) => $.emit(intent),
    Gesture: ($, { gesture }) => {
      if ($.props.disabled === true || $.model.open) return $.model
      switch (gesture) {
        case "ToggleControls": return $.evolve({ hidden: !$.model.hidden })
        case "TogglePlayback": return $.emit(PlaybackIntent.TogglePlaybackRequested())
        case "ToggleFullscreen": return $.emit(PlaybackIntent.FullscreenToggleRequested())
        case "IncreaseVolume":
        case "DecreaseVolume": {
          const key = gesture === "IncreaseVolume" ? "ArrowUp" : "ArrowDown"
          const intent = keyboardIntent($.props.state, [], { key })
          return intent === undefined ? $.model : $.emit(intent)
        }
        case "SeekBackward":
        case "SeekForward": {
          const { currentTime, duration } = $.props.state
          const direction = gesture === "SeekForward" ? 1 : -1
          const time = seekBy(currentTime, duration, direction * PLAYBACK_SEEK_LONG_STEP_SECONDS)
          return time === currentTime ? $.model : $.emit(PlaybackIntent.SeekRequested({ time }))
        }
      }
    }
  },
  subscriptions: ({ props, model }) => {
    if (!model.within || model.open || props.disabled === true) return []
    const speeds = normalizePlaybackRates(props.speeds)
    return [
      HtmlSubscription.onDocument("keydown", (payload) => {
        if (payload.defaultPrevented || payload.modal || (payload.key === " " && !model.focused)) return undefined
        const intent = keyboardIntent(props.state, speeds, payload)
        return intent === undefined ? undefined : PlayerMessage.Requested({ intent })
      }, { preventDefault: true })
    ]
  },
  view: (h, model) => {
    const disabled = h.props.disabled === true
    return h.div
      .class("review-desk-media-player")
      .attr("role", "region")
      .attr("aria-label", h.props.label)
      .attr("aria-disabled", disabled ? "true" : undefined)
      .attr("data-disabled", disabled ? "" : undefined)
      .attr("data-slot", "media-player")
      .attr("data-controls-hidden", model.hidden ? "" : undefined)
      .onMount(ObservePlaybackGestures({}).pipe(Mount.map(gesture => PlayerMessage.Gesture({ gesture }))))
      .attr("data-mode", "dark")
      .attr("dir", h.props.dir ?? "ltr")
      .attr("tabindex", String(0))
      .on("focus", PlayerMessage.RegionFocusChanged({ focused: true }))
      .on("blur", PlayerMessage.RegionFocusChanged({ focused: false }))
      .on("focusin", PlayerMessage.FocusWithinChanged({ within: true }))
      .on("focusout", ({ within }) => PlayerMessage.FocusWithinChanged({ within }))
      .children(
        h.slots.content,
        h.props.status === undefined ? undefined : StatusAnnouncer(h, {
          props: { state: h.props.state, status: h.props.status }
        }),
        h.props.shortcuts === undefined ? undefined : MediaPlayerShortcuts(h, {
          props: {
            labels: h.props.shortcuts,
            active: model.within,
            disabled,
            ...(h.props.speeds === undefined ? {} : { speeds: h.props.speeds })
          },
          onEmit: {
            Opened: () => PlayerMessage.ShortcutsChanged({ open: true }),
            Closed: () => PlayerMessage.ShortcutsChanged({ open: false })
          }
        })
      )
  }
})

export interface MediaPlayerVideoOptions {
  readonly src?: string | undefined
  readonly poster?: string | undefined
  readonly muted?: boolean | undefined
  readonly loop?: boolean | undefined
  readonly autoPlay?: boolean | undefined
  readonly playsInline?: boolean | undefined
  readonly preload?: "none" | "metadata" | "auto" | undefined
  readonly class?: string | undefined
}

export const MediaPlayerVideo = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerVideoOptions = {}
) => {
  return h.video
    .class("review-desk-media-player-video", options.class)
    .attr("data-slot", "media-player-video")
    .attr("src", options.src)
    .attr("poster", options.poster)
    .attr("muted", options.muted === true ? "" : undefined)
    .props({ muted: options.muted === true })
    .attr("loop", options.loop === true ? "" : undefined)
    .attr("autoplay", options.autoPlay === true ? "" : undefined)
    .attr("playsinline", options.playsInline === false ? undefined : "")
    .attr("preload", options.preload)
}


const MediaPlayerShortcutsProps = Schema.Struct({
  labels: ShortcutLabels,
  active: Schema.Boolean,
  disabled: Schema.optional(Schema.Boolean),
  speeds: Schema.optional(Schema.Array(Schema.Number))
})

export type MediaPlayerShortcutsProps = typeof MediaPlayerShortcutsProps.Type

export const MediaPlayerShortcutsEvents = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {}
})

export type MediaPlayerShortcutsEvents = typeof MediaPlayerShortcutsEvents.Type

const ShortcutsMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {}
})

const ShortcutsModel = Schema.Struct({ open: Schema.Boolean })

type ShortcutsModel = typeof ShortcutsModel.Type

export const MediaPlayerShortcuts = Html.component({
  name: "MediaPlayerShortcuts",
  props: MediaPlayerShortcutsProps,
  model: ShortcutsModel,
  message: ShortcutsMessage,
  events: MediaPlayerShortcutsEvents
}).make({
  init: (): ShortcutsModel => ({ open: false }),
  update: {
    RequestedOpen: ($) => {
      if ($.props.disabled === true || $.model.open) return $.model
      return $.evolve({ open: true })
        .emit(MediaPlayerShortcutsEvents.Opened())
    },
    RequestedClose: ($) => {
      if (!$.model.open) return $.model
      return $.evolve({ open: false })
        .emit(MediaPlayerShortcutsEvents.Closed())
    }
  },
  subscriptions: ({ model, props }) =>
    model.open || !props.active || props.disabled === true
      ? []
      : [HtmlSubscription.shortcuts([
        { key: "?", message: ShortcutsMessage.RequestedOpen() }
      ])],
  view: (h, model) => {
    const labels = h.props.labels
    const rates = normalizePlaybackRates(h.props.speeds)
    const rows: Array<{ readonly keys: ReadonlyArray<string>, readonly label: string }> = [
      { keys: ["Space", "K"], label: labels.playPause },
      { keys: ["←", "→"], label: labels.seekShort },
      { keys: ["J", "L"], label: labels.seekLong },
      { keys: [",", "."], label: labels.frame },
      { keys: ["0–9"], label: labels.seekPercent },
      { keys: ["Home", "End"], label: labels.seekEnds },
      { keys: ["↑", "↓"], label: labels.volume },
      { keys: ["M"], label: labels.mute },
      ...(rates.length === 0
        ? []
        : [{ keys: ["<", ">"], label: labels.speed }]),
      { keys: ["F"], label: labels.fullscreen },
      { keys: ["?"], label: labels.title }
    ]
    return h.div.class("review-desk-media-player-shortcuts-root").children(
      Dialog(h, {
        props: { open: model.open, topLayer: false },
        onEmit: {
          RequestedOpen: () => ShortcutsMessage.RequestedOpen(),
          RequestedClose: () => ShortcutsMessage.RequestedClose(),
          Settled: () => undefined
        },
        view: (dialog) =>
          h.div.class("review-desk-media-player-shortcuts-dialog").children(
            dialog.portal(
              h.div.class("review-desk-media-player-shortcuts-portal")
            )?.children(
              dialog.popup(
                h.div
                  .class("review-desk-media-player-shortcuts")
                  .attr("data-slot", "media-player-shortcuts")
                  .on(
                    "keydown",
                    ({ key, repeat }) =>
                      key === "?" && !repeat ? ShortcutsMessage.RequestedClose() : undefined
                  )
              ).children(
                h.div.class("review-desk-media-player-shortcuts-header").children(
                  dialog.title(
                    h.h2.class("review-desk-media-player-shortcuts-title")
                  ).children(labels.title),
                  dialog.initialFocus(dialog.close(
                    h.button
                      .class(
                        "review-desk-media-player-button",
                        "review-desk-media-player-shortcuts-close"
                      )
                      .attr("data-slot", "media-player-shortcuts-close")
                      .attr("aria-label", labels.close)
                  )).children(mediaPlayerIcon(h, "close"))
                ),
                h.dl
                  .class("review-desk-media-player-shortcuts-list")
                  .attr("tabindex", String(0))
                  .attr("aria-label", labels.title)
                  .children(
                    rows.map((row) =>
                      h.div.class("review-desk-media-player-shortcuts-row").children(
                        h.dt
                          .class("review-desk-media-player-shortcuts-label")
                          .children(row.label),
                        h.dd
                          .class("review-desk-media-player-shortcuts-keys")
                          .children(
                            row.keys.map((key) =>
                              h.kbd
                                .class("review-desk-media-player-shortcuts-key")
                                .children(key)
                            )
                          )
                      )
                    )
                  )
              )
            )
          )
      })
    )
  }
})
