import { Effect, Schema, Stream } from "effect"
import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { PlaybackState } from "./playback.ts"

// The host formats each value in the active locale. Only confirmed changes
// are announced. A normal timeupdate must never read out the running clock.
export const MediaStatus = Schema.Struct({
  playback: Schema.String,
  fullscreen: Schema.String,
  speed: Schema.String,
  volume: Schema.String,
  seek: Schema.String,
  seeking: Schema.Boolean,
})

const Message = UiSchema.TaggedEnum({
  Changed: { text: Schema.String, delayed: Schema.Boolean },
  Elapsed: { generation: Schema.Number },
})

export const StatusAnnouncer = Html.component({
  name: "MediaPlayerStatus",
  props: Schema.Struct({ state: PlaybackState, status: MediaStatus }),
  model: Schema.Struct({ text: Schema.String, pending: Schema.String, generation: Schema.Number }),
  message: Message,
}).make({
  init: () => ({ text: "", pending: "", generation: 0 }),
  onPropsChange: ({ state, status }, previous) => {
    const before = previous.state
    const immediate = []
    if (state.paused !== before.paused) immediate.push(status.playback)
    if (state.fullscreen !== before.fullscreen) immediate.push(status.fullscreen)
    if (state.playbackRate !== before.playbackRate) immediate.push(status.speed)
    if (immediate.length > 0) return Message.Changed({ text: immediate.join(". "), delayed: false })
    if (previous.status.seeking && !status.seeking) {
      return Message.Changed({ text: status.seek, delayed: true })
    }
    if (state.volume !== before.volume || state.muted !== before.muted) {
      return Message.Changed({ text: status.volume, delayed: true })
    }
    return undefined
  },
  update: {
    Changed: ($, { text, delayed }) => ({
      generation: $.model.generation + 1,
      text: delayed ? "" : text,
      pending: delayed ? text : "",
    }),
    Elapsed: ($, { generation }) => generation === $.model.generation
      ? $.evolve({ text: $.model.pending, pending: "" })
      : $.model,
  },
  subscriptions: ({ model }) => {
    if (!model.pending && !model.text) return []
    const delay = model.pending ? 200 : 800
    return [Subscription.make("MediaStatus", [model.generation, delay], ([generation, milliseconds]) =>
      Stream.fromEffect(Effect.succeed(Message.Elapsed({ generation })).pipe(Effect.delay(milliseconds))))]
  },
  view: (h, model) => h.div.class("review-desk-media-player-status")
    .attr("role", "status")
    .children(model.text ? h.span.key(String(model.generation)).children(model.text) : undefined),
})
