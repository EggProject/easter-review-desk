import {
  MediaPlayer, MediaPlayerControls, MediaPlayerControlsOverlay, MediaPlayerFullscreen, MediaPlayerPlay,
  MediaPlayerPlaybackSpeed, MediaPlayerSeek, MediaPlayerTime, MediaPlayerVideo,
  PlaybackIntent, PlaybackState, ShortcutLabels, normalizePlaybackState,
} from "@easter-review-desk/ui-media-player/media-player"
import { Effect, Queue, Schema, Stream } from "effect"
import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

export const MediaLabels = Schema.Struct({
  recording: Schema.String,
  timeline: Schema.String,
  shortcuts: ShortcutLabels,
})

const Message = UiSchema.TaggedEnum({
  Send: { intent: PlaybackIntent },
  Observed: { state: PlaybackState, buffered: Schema.Number },
})

function stateOf(video: HTMLVideoElement) {
  const ranges = video.buffered
  const buffered = ranges.length ? ranges.end(ranges.length - 1) : 0
  const state = normalizePlaybackState({
    currentTime: video.currentTime, duration: video.duration, playbackRate: video.playbackRate,
    paused: video.paused, volume: video.volume, muted: video.muted,
    fullscreen: video.ownerDocument.fullscreenElement === video.parentElement,
  })
  return { state, buffered }
}

// The recording fixture has 192 frames over eight seconds at a constant frame rate.
const recordingFramesPerSecond = 24

async function applyIntent(video: HTMLVideoElement, request: PlaybackIntent) {
  switch (request._tag) {
    case "TogglePlaybackRequested":
      if (video.paused) await video.play()
      else video.pause()
      break
    case "SeekRequested":
      video.currentTime = request.time
      break
    case "FrameStepRequested": {
      if (!video.paused || !Number.isFinite(video.duration)) break
      const frame = Math.floor(video.currentTime * recordingFramesPerSecond) + request.direction
      video.currentTime = Math.min(video.duration, Math.max(0, (frame + 0.5) / recordingFramesPerSecond))
      break
    }
    case "PlaybackRateRequested":
      video.playbackRate = request.rate
      break
    case "MuteToggleRequested":
      video.muted = !video.muted
      break
    case "VolumeRequested":
      video.volume = request.volume
      break
    case "FullscreenToggleRequested":
      if (video.ownerDocument.fullscreenElement) await video.ownerDocument.exitFullscreen()
      else await video.parentElement?.requestFullscreen()
  }
}

export const AttachVideo = Mount.makeStream(
  "AttachVideo",
  { args: { intent: Schema.NullOr(PlaybackIntent), sequence: Schema.Number } },
  (video: HTMLVideoElement, _initial, changes) => Stream.merge(
    Stream.callback<ReturnType<typeof stateOf>>(queue => Effect.acquireRelease(
      Effect.sync(() => {
        const events = new AbortController()
        const observe = () => { Queue.offerUnsafe(queue, stateOf(video)) }
        for (const event of ["loadedmetadata", "progress", "canplay", "durationchange", "timeupdate", "seeked", "play", "pause", "ratechange", "volumechange"]) {
          video.addEventListener(event, observe, { signal: events.signal })
        }
        video.ownerDocument.addEventListener("fullscreenchange", observe, { signal: events.signal })
        observe()
        return events
      }),
      events => Effect.sync(() => { events.abort() }),
    )),
    changes.pipe(Stream.mapEffect(({ intent }) => Effect.promise(async () => {
      if (intent) await applyIntent(video, intent)
      return stateOf(video)
    }))),
  ),
)

export const ComplexMedia = Html.component({
  name: "ComplexMedia",
  props: MediaLabels,
  model: Schema.Struct({ state: PlaybackState, buffered: Schema.Number, intent: Schema.NullOr(PlaybackIntent), sequence: Schema.Number }),
  message: Message,
}).make({
  init: () => ({
    state: { paused: true, currentTime: 0, duration: 0, playbackRate: 1, muted: true, volume: 1, fullscreen: false },
    intent: null, sequence: 0, buffered: 0,
  }),
  update: {
    Send: ($, { intent }) => $.evolve({ intent, sequence: $.model.sequence + 1 }),
    Observed: ($, { state, buffered }) => $.evolve({ state, buffered }),
  },
  view: (h, model) => {
    const { state, intent, sequence } = model
    const { recording, timeline, shortcuts } = h.props
    const play = Message.Send({ intent: PlaybackIntent.TogglePlaybackRequested() })
    return h.div.class("control-example-group").children(
      h.div.attr("data-example", "media-player").children(
        h.div.class("control-example-recording").children(MediaPlayer(h, {
          props: { label: recording, state, shortcuts },
          onEmit: event => Message.Send({ intent: event }),
          slots: { content: [
            MediaPlayerVideo(h, {
              src: "/recording.mp4", muted: state.muted,
            }).onMount(AttachVideo({ intent, sequence }).pipe(Mount.map(snapshot => Message.Observed(snapshot)))),
            MediaPlayerControls(h, { children: [
              MediaPlayerControlsOverlay(h),
              MediaPlayerSeek(h, {
                currentTime: state.currentTime, duration: state.duration, label: timeline, buffered: model.buffered,
                onSeek: time => Message.Send({ intent: PlaybackIntent.SeekRequested({ time }) }),
              }),
              MediaPlayerPlay(h, { paused: state.paused, label: shortcuts.playPause, onPress: play }),
              MediaPlayerTime(h, { currentTime: state.currentTime, duration: state.duration }),
              MediaPlayerPlaybackSpeed(h, {
                props: { label: shortcuts.speed, playbackRate: state.playbackRate },
                onEmit: { PlaybackRateRequested: ({ rate }) => Message.Send({ intent: PlaybackIntent.PlaybackRateRequested({ rate }) }) },
              }),
              MediaPlayerFullscreen(h, {
                fullscreen: state.fullscreen, label: shortcuts.fullscreen,
                onPress: Message.Send({ intent: PlaybackIntent.FullscreenToggleRequested() }),
              }),
            ] }),
          ] },
        })),
      ),
    )
  },
})
