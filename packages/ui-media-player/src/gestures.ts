import { Effect, Queue, Schema, Stream } from "effect"
import { Mount } from "effect/ui"

export const PlaybackGesture = Schema.Literals([
  "TogglePlayback", "ToggleControls", "SeekBackward", "SeekForward", "ToggleFullscreen",
  "IncreaseVolume", "DecreaseVolume"
])

type PlaybackGesture = typeof PlaybackGesture.Type

interface Tap {
  readonly gesture: PlaybackGesture
  readonly single: boolean
}

// The reference recognizes a tap up to 250 ms and pairs releases less than 200 ms apart.
const tapLimit = 250
const doubleTapWindow = 200

function doubleTap(region: HTMLElement, clientX: number): PlaybackGesture {
  const box = region.getBoundingClientRect()
  const fraction = (clientX - box.left) / box.width
  if (fraction < 1 / 3) return "SeekBackward"
  if (fraction > 2 / 3) return "SeekForward"
  return "ToggleFullscreen"
}

export const ObservePlaybackGestures = Mount.makeStream(
  "ObservePlaybackGestures",
  {},
  (region: HTMLDivElement) => Stream.callback<Tap>(queue => Effect.acquireRelease(
    Effect.sync(() => {
      const owner = new AbortController()
      const options = { signal: owner.signal }
      // The speed trigger also opens its menu on the first vertical arrow.
      // Later arrows belong to the menu items and do not adjust the volume.
      region.addEventListener("keydown", event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
          !(event.target instanceof HTMLElement) || event.target.dataset.slot !== "media-player-playback-speed") return
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          Queue.offerUnsafe(queue, {
            single: false,
            gesture: event.key === "ArrowUp" ? "IncreaseVolume" : "DecreaseVolume"
          })
        }
      }, { ...options, capture: true })
      let press: PointerEvent | undefined
      let previous: number | undefined
      region.addEventListener("pointerdown", event => {
        press = event.isPrimary && event.button === 0 && event.target === region.querySelector("video")
          ? event
          : undefined
      }, options)
      region.addEventListener("pointercancel", () => { press = undefined }, options)
      region.addEventListener("pointerup", event => {
        const start = press
        press = undefined
        if (!start || event.pointerId !== start.pointerId || event.target !== start.target ||
          event.timeStamp - start.timeStamp > tapLimit) return
        const single = previous === undefined || event.timeStamp - previous >= doubleTapWindow
        previous = single ? event.timeStamp : undefined
        const gesture = single
          ? event.pointerType === "touch" ? "ToggleControls" : "TogglePlayback"
          : doubleTap(region, event.clientX)
        Queue.offerUnsafe(queue, { gesture, single })
      }, options)
      return owner
    }),
    owner => Effect.sync(() => { owner.abort() })
  )).pipe(
    Stream.switchMap(({ gesture, single }) => single
      ? Stream.fromEffect(Effect.delay(Effect.succeed(gesture), doubleTapWindow))
      : Stream.make(gesture))
  )
)
