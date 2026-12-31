import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@/config"
import { config as reviewConfig } from "@easter-review-desk/review-state/config"
import { createI18n } from "@videojs/react/i18n"
import "@videojs/react/i18n/locales/hu/register"
import { useEffect, useRef, type ComponentProps, type KeyboardEvent } from "react"
import {
  MediaPlayer,
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerFullscreen,
  MediaPlayerPlay,
  MediaPlayerPlaybackSpeed,
  MediaPlayerSeek,
  MediaPlayerShortcuts,
  MediaPlayerTime,
  MediaPlayerVideo,
} from "@/components/ui/media-player"
import { FALLBACK_FRAME_DURATION } from "@easter-review-desk/review-state/lib/video-view"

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
  private readonly pendingSteps: number[] = []
  private stepTarget: {
    time: number
    offset: number
    settled: boolean
  } | null = null

  step(video: StepVideo, direction: 1 | -1) {
    this.enqueue(direction)
    this.advance(video)
  }

  keyStep(video: StepVideo, direction: 1 | -1) {
    if (this.frameDuration === null) {
      this.step(video, direction)
      return
    }
    // Dispatches in one task form a single seek, including the first key.
    const first = this.pendingSteps.length === 0
    this.enqueue(direction)
    if (first) queueMicrotask(() => { this.advance(video) })
  }

  private enqueue(direction: 1 | -1) {
    // A rapid series of seeks can drop the final compositor callback. Combine
    // adjacent presses only once a real frame interval has been measured.
    const queued = this.pendingSteps.at(-1)
    if (this.frameDuration !== null && queued !== undefined && Math.sign(queued) === direction) {
      this.pendingSteps[this.pendingSteps.length - 1] = queued + direction
    } else {
      this.pendingSteps.push(direction)
    }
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
    let run = this.pendingSteps.shift()
    while (run !== undefined) {
      const frameDuration = this.frameDuration ?? FALLBACK_FRAME_DURATION
      const currentTime = video.currentTime
      // Aim inside the adjacent picture so timestamp rounding cannot pick the preceding one.
      const direction = Math.sign(run)
      for (let distance = run; distance !== 0; distance -= direction) {
        const offset = (this.stepTarget?.offset ?? 0) + distance
        const time = mediaTime + frameDuration * (offset + reviewConfig.clock.framePosition)
        if (time <= 0 || time >= video.duration) continue
        if (time === currentTime) break
        video.currentTime = time
        this.stepTarget = { time: video.currentTime, offset, settled: false }
        return
      }
      run = this.pendingSteps.shift()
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
  const { t, i18n } = useTranslation("web")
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
    if (event.key !== reviewConfig.clock.previous && event.key !== reviewConfig.clock.next) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target
    if (
      target instanceof HTMLElement &&
      (target.closest('[data-slot="media-player-shortcuts"]') ||
        target.isContentEditable ||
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
    clockRef.current?.keyStep(video, event.key === reviewConfig.clock.next ? 1 : -1)
  }

  return (
    <I18nProvider locale={i18n.language}>
      <div
        ref={containerRef}
        className="aspect-video w-full"
        onKeyDownCapture={stepFrame}
      >
        <MediaPlayer {...config.player} speeds={[...config.player.speeds]} label={t("video.recording")}>
          <MediaPlayerVideo
            {...config.source}
            {...props}
            className="size-full"
            fallback={null}
            muted
            loop={false}
            autoPlay={false}
          />
          <MediaPlayerControls className="grid grid-cols-[auto_1fr_auto_auto]">
            <MediaPlayerControlsOverlay />
            <MediaPlayerSeek className="col-span-full" {...config.seek} />
            <MediaPlayerPlay />
            <MediaPlayerTime />
            <MediaPlayerPlaybackSpeed {...config.playbackSpeed} />
            <MediaPlayerFullscreen />
          </MediaPlayerControls>
          <MediaPlayerShortcuts />
        </MediaPlayer>
      </div>
    </I18nProvider>
  )
}
