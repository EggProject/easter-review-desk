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

interface FrameClock {
  mediaTime: number | null
  frameDuration: number | null
  previous: { mediaTime: number; presentedFrames: number } | null
  pendingSteps: Array<1 | -1>
  stepTarget: number | null
}

/** Applies one queued step at a time, so the next one starts from the picture the previous step presented. */
function advanceStep(video: HTMLVideoElement, clock: FrameClock): void {
  const { mediaTime } = clock
  if (mediaTime === null || clock.stepTarget !== null || video.seeking) return
  let direction = clock.pendingSteps.shift()
  while (direction !== undefined) {
    const frameDuration = clock.frameDuration ?? FALLBACK_FRAME_DURATION
    const currentTime = video.currentTime
    // Aim inside the adjacent picture so timestamp rounding cannot pick the preceding one.
    const time = mediaTime + frameDuration * (direction > 0 ? 1.5 : -0.5)
    const target = Math.min(Math.max(time, 0), video.duration)
    if (target !== currentTime) {
      video.currentTime = target
      clock.stepTarget = video.currentTime
      return
    }
    direction = clock.pendingSteps.shift()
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
  const clockRef = useRef<FrameClock>({
    mediaTime: null,
    frameDuration: null,
    previous: null,
    pendingSteps: [],
    stepTarget: null,
  })
  const onPresentedFrameRef = useRef(onPresentedFrame)
  onPresentedFrameRef.current = onPresentedFrame

  // The media player can miss the presented frame of a paused seek, so the recording keeps its own.
  useEffect(() => {
    const video = containerRef.current?.querySelector("video")
    if (!video || typeof video.requestVideoFrameCallback !== "function") return
    const clock = clockRef.current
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
        clock.mediaTime = frame.mediaTime
        onPresentedFrameRef.current?.({
          mediaTime: frame.mediaTime,
          frameDuration: clock.frameDuration,
          playbackTime: video.currentTime,
        })
        if (clock.stepTarget === video.currentTime) clock.stepTarget = null
        if (video.paused) advanceStep(video, clock)
        watch()
      })
    }
    const resetPrevious = () => {
      clock.previous = null
      if (clock.stepTarget !== video.currentTime) cancelSteps()
    }
    const cancelSteps = () => {
      clock.pendingSteps.length = 0
      clock.stepTarget = null
    }
    const continueSteps = () => {
      if (video.paused) advanceStep(video, clock)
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
    const clock = clockRef.current
    clock.pendingSteps.push(event.key === "." ? 1 : -1)
    advanceStep(video, clock)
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
