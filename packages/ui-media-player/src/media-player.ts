import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { Dialog } from "effect/ui/kit"
import { mediaPlayerIcon } from "./controls.ts"
import {
  PlaybackIntent,
  PlaybackState,
  keyboardIntent,
  normalizePlaybackRates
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

const MediaPlayerProps = Schema.Struct({
  label: Schema.String,
  state: PlaybackState,
  speeds: Schema.optional(Schema.Array(Schema.Number)),
  disabled: Schema.optional(Schema.Boolean),
  dir: Schema.optional(Schema.Literals(["ltr", "rtl"]))
})

export type MediaPlayerProps = typeof MediaPlayerProps.Type

export const MediaPlayer = Html.component({
  name: "MediaPlayer",
  props: MediaPlayerProps,
  model: Schema.Null,
  message: PlaybackIntent,
  events: PlaybackIntent,
  slots: ["content"]
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) => {
    const disabled = h.props.disabled === true
    const speeds = normalizePlaybackRates(h.props.speeds)
    return h.div
      .class("review-desk-media-player")
      .attr("role", "region")
      .attr("aria-label", h.props.label)
      .attr("aria-disabled", disabled ? "true" : undefined)
      .attr("data-disabled", disabled ? "" : undefined)
      .attr("data-slot", "media-player")
      .attr("data-mode", "dark")
      .attr("dir", h.props.dir ?? "ltr")
      .attr("tabindex", String(0))
      .on(
        "keydown",
        (payload) =>
          disabled
            ? undefined
            : keyboardIntent(h.props.state, speeds, payload),
        { preventDefault: true }
      )
      .children(h.slots.content)
  }
})

export interface MediaPlayerVideoOptions<Msg> {
  readonly src?: string | undefined
  readonly poster?: string | undefined
  readonly muted?: boolean | undefined
  readonly loop?: boolean | undefined
  readonly autoPlay?: boolean | undefined
  readonly playsInline?: boolean | undefined
  readonly preload?: "none" | "metadata" | "auto" | undefined
  readonly class?: string | undefined
  readonly onPress?: Msg | undefined
}

export const MediaPlayerVideo = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerVideoOptions<Msg> = {}
) => {
  const video = h.video
    .class("review-desk-media-player-video", options.class)
    .attr("data-slot", "media-player-video")
    .attr("src", options.src)
    .attr("poster", options.poster)
    .attr("muted", options.muted === true ? "" : undefined)
    .attr("loop", options.loop === true ? "" : undefined)
    .attr("autoplay", options.autoPlay === true ? "" : undefined)
    .attr("playsinline", options.playsInline === false ? undefined : "")
    .attr("preload", options.preload)
  return options.onPress === undefined
    ? video
    : video.on("click", options.onPress)
}

export const ShortcutLabels = Schema.Struct({
  title: Schema.String,
  close: Schema.String,
  playPause: Schema.String,
  seekShort: Schema.String,
  seekLong: Schema.String,
  seekPercent: Schema.String,
  seekEnds: Schema.String,
  volume: Schema.String,
  mute: Schema.String,
  speed: Schema.String,
  fullscreen: Schema.String
})

export type ShortcutLabels = typeof ShortcutLabels.Type

const MediaPlayerShortcutsProps = Schema.Struct({
  labels: ShortcutLabels,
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
  Toggled: {},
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
    Toggled: ($) => {
      if ($.props.disabled === true) return $.model
      if ($.model.open) {
        return $.evolve({ open: false })
          .emit(MediaPlayerShortcutsEvents.Closed())
      }
      return $.evolve({ open: true })
        .emit(MediaPlayerShortcutsEvents.Opened())
    },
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
  subscriptions: ({ model }) =>
    model.open
      ? []
      : [
        HtmlSubscription.keySequences([
          { key: "?", message: ShortcutsMessage.Toggled() }
        ])
      ],
  view: (h, model) => {
    const labels = h.props.labels
    const rates = normalizePlaybackRates(h.props.speeds)
    const rows: Array<{ readonly keys: ReadonlyArray<string>, readonly label: string }> = [
      { keys: ["Space", "K"], label: labels.playPause },
      { keys: ["←", "→"], label: labels.seekShort },
      { keys: ["J", "L"], label: labels.seekLong },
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
