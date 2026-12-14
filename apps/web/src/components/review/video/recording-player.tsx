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

const { I18nProvider } = createI18n()

const FALLBACK_FRAME_DURATION = 1 / 30

export interface PresentedFrame {
  readonly mediaTime: number
  readonly frameDuration: number
}

interface FrameClock {
  mediaTime: number | null
  frameDuration: number | null
  previous: { mediaTime: number; presentedFrames: number } | null
}

export function RecordingPlayer({
  onPresentedFrame,
  ...props
}: Pick<
  ComponentProps<typeof MediaPlayerVideo>,
  "src" | "onLoadedMetadata" | "onTimeUpdate" | "onSeeked"
> & {
  onPresentedFrame?: (frame: PresentedFrame) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const clockRef = useRef<FrameClock>({
    mediaTime: null,
    frameDuration: null,
    previous: null,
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
          frameDuration: clock.frameDuration ?? FALLBACK_FRAME_DURATION,
        })
        watch()
      })
    }
    const resetPrevious = () => {
      clock.previous = null
    }
    const onSourceChange = () => {
      clock.frameDuration = null
      clock.mediaTime = null
      clock.previous = null
    }
    watch()
    video.addEventListener("seeking", resetPrevious)
    video.addEventListener("loadstart", onSourceChange)
    return () => {
      video.removeEventListener("seeking", resetPrevious)
      video.removeEventListener("loadstart", onSourceChange)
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
    const frameDuration = clock.frameDuration ?? FALLBACK_FRAME_DURATION
    const direction = event.key === "." ? 1 : -1
    const currentTime = video.currentTime
    const mediaTime = clock.mediaTime
    const time =
      mediaTime !== null && Math.abs(currentTime - mediaTime) < frameDuration
        ? mediaTime + frameDuration * (direction > 0 ? 1.5 : -0.5)
        : currentTime + frameDuration * direction
    // Each presented frame guides one step only, so a quick next press continues from the target.
    clock.mediaTime = null
    video.currentTime = Math.min(Math.max(time, 0), video.duration)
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
