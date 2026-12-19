import { createI18n } from "@videojs/react/i18n"
import hungarian from "@videojs/react/i18n/locales/hu"
import { useEffect, useRef, type ComponentProps, type KeyboardEvent } from "react"
import {
  MediaPlayer,
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerFullscreen,
  MediaPlayerPlay,
  MediaPlayerPlaybackSpeed,
  MediaPlayerSeek,
  MediaPlayerTime,
  MediaPlayerVideo,
} from "@/components/ui/media-player"
import { FALLBACK_FRAME_DURATION } from "@/lib/video-view"

const { I18nProvider } = createI18n()

export interface PresentedFrame {
  readonly mediaTime: number
  readonly frameDuration: number | null
  readonly playbackTime: number
}

type StepVideo = Pick<HTMLVideoElement, "currentTime" | "duration" | "seeking" | "paused">

export class FrameClock {
  mediaTime: number | null = null
  frameDuration: number | null = null
  previous: { mediaTime: number; presentedFrames: number } | null = null
  private readonly pendingSteps: Array<1 | -1> = []
  private stepTarget: {
    time: number
    offset: number
    settled: boolean
  } | null = null

  step(video: StepVideo, direction: 1 | -1) {
    this.pendingSteps.push(direction)
    this.advance(video)
  }

  cancel() {
    this.pendingSteps.length = 0
    this.stepTarget = null
  }

  seeking(video: StepVideo) {
    this.previous = null
    if (this.stepTarget?.time !== video.currentTime) this.cancel()
  }

  seeked(video: StepVideo) {
    if (!video.paused || video.seeking) return
    if (this.stepTarget !== null) {
      if (this.stepTarget.time !== video.currentTime) {
        this.cancel()
        return
      }
      this.stepTarget.settled = true
    }
    this.advance(video)
  }

  presented(video: StepVideo, mediaTime: number) {
    const target = this.stepTarget
    if (target !== null && target.time === video.currentTime) {
      // The first adjacent picture can arrive after seeked started another step.
      // Measure from the last real picture, never from an estimated timestamp.
      if (this.mediaTime !== null && target.offset !== 0) {
        const delta = (mediaTime - this.mediaTime) * Math.sign(target.offset)
        if (delta <= 0) return
        if (delta <= 1.5 * FALLBACK_FRAME_DURATION) this.frameDuration ??= delta
        if (
          this.frameDuration !== null &&
          Math.round(delta / this.frameDuration) !== Math.abs(target.offset)
        ) return
      }
      const duration = this.frameDuration ?? FALLBACK_FRAME_DURATION
      if (mediaTime > target.time || target.time - mediaTime >= duration) return
      target.offset = 0
    }
    this.mediaTime = mediaTime
    if (target === null && video.paused) this.advance(video)
  }

  private advance(video: StepVideo) {
    const { mediaTime } = this
    if (mediaTime === null || this.stepTarget?.settled === false || video.seeking) return
    let direction = this.pendingSteps.shift()
    while (direction !== undefined) {
      const frameDuration = this.frameDuration ?? FALLBACK_FRAME_DURATION
      const currentTime = video.currentTime
      // Aim inside the adjacent picture so timestamp rounding cannot pick the preceding one.
      const offset = (this.stepTarget?.offset ?? 0) + direction
      const time = mediaTime + frameDuration * (offset + 0.5)
      // A clamped seek on the same boundary frame would count a phantom step
      // and swallow the first press in the opposite direction.
      if (time > 0 && time < video.duration && time !== currentTime) {
        video.currentTime = time
        this.stepTarget = { time: video.currentTime, offset, settled: false }
        return
      }
      direction = this.pendingSteps.shift()
    }
  }
}

export function RecordingPlayer({
  onPresentedFrame,
  ...props
}: Pick<
  ComponentProps<typeof MediaPlayerVideo>,
  "src" | "onLoadedMetadata" | "onTimeUpdate" | "onSeeked" | "onSeeking" | "onPlay"
> & {
  onPresentedFrame?: (frame: PresentedFrame) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const clockRef = useRef<FrameClock | null>(null)
  if (clockRef.current === null) clockRef.current = new FrameClock()
  const onPresentedFrameRef = useRef(onPresentedFrame)
  onPresentedFrameRef.current = onPresentedFrame

  // The media player can miss the presented frame of a paused seek, so the recording keeps its own.
  useEffect(() => {
    const video = containerRef.current?.querySelector("video")
    if (!video || typeof video.requestVideoFrameCallback !== "function") return
    const clock = clockRef.current
    if (!clock) return
    let handle: number | null = null
    const watch = () => {
      if (handle !== null) return
      handle = video.requestVideoFrameCallback((_now, frame) => {
        handle = null
        const previous = clock.previous
        if (
          previous !== null &&
          !video.paused &&
          video.playbackRate <= 1 &&
          frame.presentedFrames > previous.presentedFrames &&
          frame.mediaTime > previous.mediaTime
        ) {
          const duration =
            (frame.mediaTime - previous.mediaTime) /
            (frame.presentedFrames - previous.presentedFrames)
          clock.frameDuration = Math.min(
            clock.frameDuration ?? duration,
            duration
          )
        }
        clock.previous = {
          mediaTime: frame.mediaTime,
          presentedFrames: frame.presentedFrames,
        }
        onPresentedFrameRef.current?.({
          mediaTime: frame.mediaTime,
          frameDuration: clock.frameDuration,
          playbackTime: video.currentTime,
        })
        clock.presented(video, frame.mediaTime)
        watch()
      })
    }
    const resetPrevious = () => {
      clock.seeking(video)
    }
    const cancelSteps = () => {
      clock.cancel()
    }
    const continueSteps = () => {
      clock.seeked(video)
    }
    const onSourceChange = () => {
      clock.frameDuration = null
      clock.mediaTime = null
      clock.previous = null
      cancelSteps()
    }
    watch()
    video.addEventListener("seeking", resetPrevious)
    video.addEventListener("seeked", continueSteps)
    video.addEventListener("loadstart", onSourceChange)
    video.addEventListener("play", cancelSteps)
    return () => {
      video.removeEventListener("seeking", resetPrevious)
      video.removeEventListener("seeked", continueSteps)
      video.removeEventListener("loadstart", onSourceChange)
      video.removeEventListener("play", cancelSteps)
      if (handle !== null) video.cancelVideoFrameCallback(handle)
    }
  }, [])

  function stepFrame(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "," && event.key !== ".") return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return
    }
    const video = event.currentTarget.querySelector("video")
    if (
      !video ||
      !video.paused ||
      !Number.isFinite(video.duration) ||
      video.duration <= 0
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    clockRef.current?.step(video, event.key === "." ? 1 : -1)
  }

  return (
    <I18nProvider locale="hu" translations={hungarian}>
      <div
        ref={containerRef}
        className="aspect-video w-full"
        onKeyDownCapture={stepFrame}
      >
        <MediaPlayer label="Felvétel lejátszása">
          <MediaPlayerVideo
            {...props}
            className="size-full"
            fallback={null}
            muted
            loop={false}
            autoPlay={false}
          />
          <MediaPlayerControls className="grid grid-cols-[auto_1fr_auto_auto]">
            <MediaPlayerControlsOverlay />
            <MediaPlayerSeek className="col-span-full" showChapter={false} />
            <MediaPlayerPlay />
            <MediaPlayerTime />
            <MediaPlayerPlaybackSpeed />
            <MediaPlayerFullscreen />
          </MediaPlayerControls>
        </MediaPlayer>
      </div>
    </I18nProvider>
  )
}
