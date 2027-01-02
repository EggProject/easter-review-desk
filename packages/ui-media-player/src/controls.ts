import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import { Schema } from "effect"
import { SeekPreview } from "./seek-preview.ts"
import type { View } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Button as KitButton, Menu } from "effect/ui/kit"
import type { ButtonElement, MenuProps } from "effect/ui/kit"
import {
  PlaybackSpeedEvents,
  PLAYBACK_SEEK_SLIDER_LARGE_STEP,
  PLAYBACK_SEEK_SLIDER_STEP,
  clampPlaybackTime,
  formatPlaybackRate,
  formatPlaybackTime,
  normalizeDuration,
  normalizePlaybackRate,
  normalizePlaybackRates
} from "./playback.ts"

const ROUND_STROKE = "round" as const

const PLAYBACK_SPEED_MENU_SIDE_OFFSET = 10
const playbackRateLabel = (rate: number) => String(rate) + "×"

export type MediaPlayerIconName =
  | "play"
  | "pause"
  | "maximize"
  | "minimize"
  | "check"
  | "close"

export const mediaPlayerIcon = <Msg>(
  h: Html.H<Msg>,
  name: MediaPlayerIconName
) => {
  const svg = h.svg
    .class("review-desk-media-player-icon", "review-desk-media-player-icon-" + name)
    .attrs({
      viewBox: "0 0 24 24",
      width: String(24),
      height: String(24),
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "stroke-linecap": ROUND_STROKE,
      "stroke-linejoin": ROUND_STROKE,
      "aria-hidden": "true"
    })
  switch (name) {
    case "play":
      return svg.children(h.path.attr("d", "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"))
    case "pause":
      return svg.children(
        [14, 5].map(x => h.rect.attrs({
          x: String(x), y: String(3), width: String(5), height: String(18), rx: String(1)
        }))
      )
    case "maximize":
      return svg.children(
        h.path.attr("d", "M15 3h6v6"),
        h.path.attr("d", "m21 3-7 7"),
        h.path.attr("d", "m3 21 7-7"),
        h.path.attr("d", "M9 21H3v-6")
      )
    case "minimize":
      return svg.children(
        h.path.attr("d", "m14 10 7-7"),
        h.path.attr("d", "M20 10h-6V4"),
        h.path.attr("d", "m3 21 7-7"),
        h.path.attr("d", "M4 14h6v6")
      )
    case "check":
      return svg.children(
        h.polyline.attr("points", "20 6 9 17 4 12")
      )
    case "close":
      return svg.children(
        h.path.attr("d", "M18 6 6 18"),
        h.path.attr("d", "m6 6 12 12")
      )
  }
}

export interface MediaPlayerControlsOptions<Msg> {
  readonly class?: string | undefined
  readonly children?: View.Input<Msg> | undefined
}

export const MediaPlayerControls = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerControlsOptions<Msg> = {}
) =>
  h.div
    .class("review-desk-media-player-controls", options.class)
    .attr("data-slot", "media-player-controls")
    .attr("data-mode", "dark")
    .attr("data-visible", "")
    .children(options.children)

export interface MediaPlayerControlsOverlayOptions<Msg> {
  readonly class?: string | undefined
  readonly children?: View.Input<Msg> | undefined
}

export const MediaPlayerControlsOverlay = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerControlsOverlayOptions<Msg> = {}
) =>
  h.div
    .class("review-desk-media-player-controls-overlay", options.class)
    .attr("data-slot", "media-player-controls-overlay")
    .attr("aria-hidden", "true")
    .children(options.children)

interface MediaTooltipOptions {
  readonly label: string
  readonly showTooltip?: boolean | undefined
  readonly tooltipSideOffset?: number | undefined
  readonly disabled?: boolean | undefined
}

function withMediaTooltip<Msg>(
  h: Html.H<Msg>,
  options: MediaTooltipOptions,
  slot: string,
  shortcut: string,
  button: ButtonElement<Msg>
) {
  if (options.showTooltip === false) return button
  return Tooltip(h, {
    key: slot,
    props: { sideOffset: options.tooltipSideOffset ?? 10, delay: 600, disabled: options.disabled === true },
    view: tooltip => h.div.class("review-desk-media-player-tooltip-root").children(
      tooltip.trigger(button).attr("data-slot", slot),
      tooltip.positioner(h.div).children(
        tooltip.popup(h.div).attr("data-slot", "media-player-tooltip").attr("data-mode", "dark").children(
          options.label, h.kbd.children(shortcut)
        )
      )
    )
  })
}

export interface MediaPlayerPlayOptions<Msg> extends MediaTooltipOptions {
  readonly paused: boolean
  readonly label: string
  readonly disabled?: boolean | undefined
  readonly onPress?: Msg | undefined
  readonly class?: string | undefined
  readonly children?: View.Input<Msg> | undefined
}

export const MediaPlayerPlay = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerPlayOptions<Msg>
) =>
  withMediaTooltip(h, options, "media-player-play", "K",
    KitButton(h, {
      props: { disabled: options.disabled === true },
      onPress: options.onPress
    })
      .class("review-desk-media-player-button", "review-desk-media-player-play", options.class)
      .attr("data-slot", "media-player-play")
      .attr("data-paused", options.paused ? "" : undefined)
      .attr("aria-label", options.label)
      .children(
        options.children ?? [
          mediaPlayerIcon(h, "play"),
          mediaPlayerIcon(h, "pause")
        ]
      )
  )

export interface MediaPlayerFullscreenOptions<Msg> extends MediaTooltipOptions {
  readonly fullscreen: boolean
  readonly label: string
  readonly disabled?: boolean | undefined
  readonly onPress?: Msg | undefined
  readonly class?: string | undefined
  readonly children?: View.Input<Msg> | undefined
}

export const MediaPlayerFullscreen = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerFullscreenOptions<Msg>
) =>
  withMediaTooltip(h, options, "media-player-fullscreen", "F",
    KitButton(h, {
      props: { disabled: options.disabled === true },
      onPress: options.onPress
    })
      .class("review-desk-media-player-button", "review-desk-media-player-fullscreen", options.class)
      .attr("data-slot", "media-player-fullscreen")
      .attr("data-fullscreen", options.fullscreen ? "" : undefined)
      .attr("aria-label", options.label)
      .children(
        options.children ?? [
          mediaPlayerIcon(h, "maximize"),
          mediaPlayerIcon(h, "minimize")
        ]
      )
  )

export interface MediaPlayerTimeOptions {
  readonly currentTime: number
  readonly duration: number
  readonly separator?: string | undefined
  readonly class?: string | undefined
}

export const MediaPlayerTime = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerTimeOptions
) => {
  const duration = normalizeDuration(options.duration)
  const currentTime = clampPlaybackTime(options.currentTime, duration)
  return h.span
    .class("review-desk-media-player-time", options.class)
    .attr("data-slot", "media-player-time")
    .children(
      h.time
        .class("review-desk-media-player-time-current")
        .attr("data-slot", "media-player-current-time")
        .children(formatPlaybackTime(currentTime)),
      h.span
        .class("review-desk-media-player-time-separator")
        .attr("aria-hidden", "true")
        .children(options.separator ?? "/"),
      h.time
        .class("review-desk-media-player-time-duration")
        .attr("data-slot", "media-player-duration")
        .children(formatPlaybackTime(duration))
    )
}

export interface MediaPlayerSeekOptions<Msg> {
  readonly buffered?: number | undefined
  readonly currentTime: number
  readonly duration: number
  readonly label: string
  readonly disabled?: boolean | undefined
  readonly showTooltip?: boolean | undefined
  readonly class?: string | undefined
  readonly onSeek?: ((time: number) => Msg | undefined) | undefined
}

export const MediaPlayerSeek = <Msg>(
  h: Html.H<Msg>,
  options: MediaPlayerSeekOptions<Msg>
) => {
  const duration = normalizeDuration(options.duration)
  const currentTime = clampPlaybackTime(options.currentTime, duration)
  const disabled = options.disabled === true || duration <= 0
  const percent = duration === 0 ? 0 : Math.min(100, Math.max(0, currentTime / duration * 100))
  const buffered = duration > 0 ? clampPlaybackTime(options.buffered ?? 0, duration) / duration * 100 : 0
  const seek = (value: number) => {
    const time = clampPlaybackTime(value, duration)
    return disabled ? undefined : options.onSeek?.(time)
  }
  // Pointer positions are continuous. Keyboard navigation snaps to whole
  // seconds before adding the step, independently of the track width.
  const input = h.input.class("review-desk-media-player-seek-input")
    .attr("type", "range")
    .attr("min", String(0))
    .attr("max", String(duration || 1))
    .attr("step", "any")
    .attr("aria-label", options.label)
    .attr("aria-valuenow", String(currentTime))
    .attr("aria-valuetext", formatPlaybackTime(currentTime))
    .value(String(currentTime))
    .disabled(disabled)
    .on("input", ({ value }) => seek(Number(value)))
    .on("keydown", ({ key, shift, ctrl, alt, meta, composing }) => {
      if (disabled || ctrl || alt || meta || composing) return undefined
      if (key === "Home") return seek(0)
      if (key === "End") return seek(duration)
      const step = shift || key === "PageUp" || key === "PageDown"
        ? PLAYBACK_SEEK_SLIDER_LARGE_STEP
        : PLAYBACK_SEEK_SLIDER_STEP
      if (key === "ArrowRight" || key === "ArrowUp" || key === "PageUp") {
        return seek(Math.round(currentTime) + step)
      }
      if (key === "ArrowLeft" || key === "ArrowDown" || key === "PageDown") {
        return seek(Math.round(currentTime) - step)
      }
      return undefined
    }, { preventDefault: true })
  return h.div
    .class("review-desk-media-player-seek", options.class)
    .attr("data-slot", "media-player-seek")
    .attr("data-disabled", disabled ? "" : undefined)
    .style({
      "--review-desk-media-player-seek-position": String(percent) + "%",
      "--review-desk-media-player-buffer": String(buffered) + "%"
    })
    .children(
      h.div.class("review-desk-media-player-seek-control").children(
        h.div.class("review-desk-media-player-seek-track").children(
          h.div.class("review-desk-media-player-seek-fill")
        ),
        h.div.class("review-desk-media-player-seek-thumb"),
        input
      ),
      options.showTooltip === false
        ? undefined
        : SeekPreview(h, { props: { currentTime, duration } })
    )
}

export const PlaybackSpeedProps = Schema.Struct({
  label: Schema.String,
  playbackRate: Schema.Number,
  showTooltip: Schema.optional(Schema.Boolean),
  tooltipSideOffset: Schema.optional(Schema.Number),
  tooltip: Schema.optional(Schema.String),
  speeds: Schema.optional(Schema.Array(Schema.Number)),
  disabled: Schema.optional(Schema.Boolean),
  modal: Schema.optional(Schema.Boolean),
  sideOffset: Schema.optional(Schema.Number),
  class: Schema.optional(Schema.String)
})

export type PlaybackSpeedProps = typeof PlaybackSpeedProps.Type

const PlaybackSpeedModel = Schema.Struct({ open: Schema.Boolean })

type PlaybackSpeedModel = typeof PlaybackSpeedModel.Type

const PlaybackSpeedMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  PickedRate: { rate: Schema.Number }
})

export const MediaPlayerPlaybackSpeed = Html.component({
  name: "MediaPlayerPlaybackSpeed",
  props: PlaybackSpeedProps,
  model: PlaybackSpeedModel,
  message: PlaybackSpeedMessage,
  events: PlaybackSpeedEvents
}).make({
  init: (): PlaybackSpeedModel => ({ open: false }),
  update: {
    RequestedOpen: ($) =>
      $.props.disabled === true || $.model.open
        ? $.model
        : $.evolve({ open: true }),
    RequestedClose: ($) =>
      $.model.open ? $.evolve({ open: false }) : $.model,
    PickedRate: ($, { rate }) => {
      if ($.props.disabled === true) return $.model
      const event = PlaybackSpeedEvents.PlaybackRateRequested({
        rate: normalizePlaybackRate(rate)
      })
      return $.evolve({ open: false }).emit(event)
    }
  },
  view: (h, model) => {
    const rates = normalizePlaybackRates(h.props.speeds)
    if (rates.length === 0) {
      return h.span
        .attr("hidden", "")
        .attr("aria-hidden", "true")
    }
    const currentRate = normalizePlaybackRate(h.props.playbackRate)
    const items = rates.map((rate) => ({
      value: String(rate),
      label: playbackRateLabel(rate),
      checked: rate === currentRate
    }))
    const menuProps: MenuProps = {
      open: model.open,
      items,
      disabled: h.props.disabled === true,
      modal: h.props.modal ?? false,
      align: "center",
      sideOffset: h.props.sideOffset ?? PLAYBACK_SPEED_MENU_SIDE_OFFSET
    }
    return Menu(h, {
      props: menuProps,
      onEmit: {
        RequestedOpen: () => PlaybackSpeedMessage.RequestedOpen(),
        RequestedClose: () => PlaybackSpeedMessage.RequestedClose(),
        Picked: ({ value }) => {
          const rate = Number(value)
          return rates.includes(rate)
            ? PlaybackSpeedMessage.PickedRate({ rate })
            : undefined
        },
        Highlighted: () => undefined,
        RequestedQuery: () => undefined,
        Settled: () => undefined
      },
      view: (menu) =>
        h.div.class("review-desk-media-player-playback-speed-root").children(
          withMediaTooltip(h, {
            ...h.props,
            label: h.props.tooltip ?? h.props.label,
            disabled: model.open || h.props.disabled === true
          }, "media-player-playback-speed", ["<", ">"].join(" "),
            menu.trigger({
              element: h.button.class(
                "review-desk-media-player-button",
                "review-desk-media-player-playback-speed",
                h.props.class
              )
            })
              .attr("data-slot", "media-player-playback-speed")
              .attr("aria-label", h.props.label)
              .children(formatPlaybackRate(currentRate))
          ),
          menu.positioner(
            h.div.class("review-desk-media-player-menu-positioner")
          ).children(
            menu.popup(
              h.div
                .class("review-desk-media-player-menu")
                .attr("data-slot", "media-player-playback-speed-menu")
                .attr("data-mode", "dark")
            ).children(
              menu.radioGroup(
                h.div
                  .class("review-desk-media-player-menu-group")
                  .attr("data-slot", "media-player-playback-speed-group")
              ).children(
                rates.map((rate) => {
                  const value = String(rate)
                  const indicator = h.span
                    .class("review-desk-media-player-menu-indicator")
                    .attr("data-slot", "media-player-playback-speed-indicator")
                    .attr("aria-hidden", "true")
                    .children(mediaPlayerIcon(h, "check"))
                  const marked = menu.radioItemIndicator({
                    element: indicator,
                    value,
                    keepMounted: true
                  }) ?? indicator
                  return menu.radioItem({
                    element: h.div
                      .class("review-desk-media-player-menu-item")
                      .attr("data-slot", "media-player-playback-speed-item"),
                    value
                  }).children(marked, playbackRateLabel(rate))
                })
              )
            )
          )
        )
    })
  }
})
