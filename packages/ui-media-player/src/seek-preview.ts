import { Schema, Stream } from "effect"
import { Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import { formatPlaybackTime } from "./playback.ts"

export const ObserveSeekPointer = Mount.makeStream(
  "ObserveSeekPointer",
  {},
  (preview: HTMLDivElement) => {
    const timeline = preview.parentElement
    if (!timeline) return Stream.empty
    return Stream.merge(
      Stream.fromEventListener<PointerEvent>(timeline, "pointermove").pipe(
        Stream.map(event => {
          const { left, width } = timeline.getBoundingClientRect()
          return width > 0 ? Math.max(0, Math.min(1, (event.clientX - left) / width)) : null
        })
      ),
      Stream.fromEventListener(timeline, "pointerleave").pipe(Stream.map(() => null))
    )
  }
)

const PointerPosition = Schema.NullOr(Schema.Number)

export const SeekPreview = Html.component({
  name: "SeekPreview",
  props: Schema.Struct({ currentTime: Schema.Number, duration: Schema.Number }),
  model: PointerPosition,
  message: Schema.Struct({ fraction: PointerPosition })
}).make({
  init: () => null,
  update: (_, { fraction }) => fraction,
  view: (h, fraction) => {
    const preview = h.div
      .class("review-desk-media-player-seek-preview")
      .attr("data-slot", "media-player-seek-preview")
      .attr("aria-hidden", "true")
      .onMount(ObserveSeekPointer({}).pipe(Mount.map(position => ({ fraction: position }))))
    return fraction === null
      ? preview.children(formatPlaybackTime(h.props.currentTime))
      : preview.style({
        "--review-desk-media-player-seek-position": String(fraction * 100) + "%"
      }).children(formatPlaybackTime(fraction * h.props.duration))
  }
})
