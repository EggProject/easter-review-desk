import {
  useEffect,
  useRef,
  useState,
  type RefObject,
  type SyntheticEvent,
} from "react"
import { Option, Schema } from "effect"
import { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { PictureMarkOverlay } from "@/components/review/marks/picture-mark-overlay"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { defaultMarkColor } from "@/lib/mark-colors"
import {
  formatTime,
  framesAt,
  nearestTimeMarker,
  stepTime,
  timeMarkers,
  type VideoReview,
} from "@/lib/video-view"
import { RecordingPlayer, type PresentedFrame } from "./recording-player"
import {
  VideoMarkerEditor,
  type NewVideoMarker,
  type VideoDraft,
} from "./video-marker-editor"
import { VideoMarkerList, VideoMarkerTrack } from "./video-markers"

const decodeMarker = Schema.decodeUnknownSync(Marker)
const decodeRefused = Schema.decodeUnknownOption(Schema.fromJsonString(Refused))

async function refusalMessage(response: Response): Promise<string> {
  const refused = decodeRefused(await response.text())
  return Option.isSome(refused)
    ? refused.value.reason
    : `The video mark was refused: ${String(response.status)}`
}

async function postVideoMarker(
  reviewId: string,
  marker: NewVideoMarker
): Promise<Marker> {
  const request: SaveMarkRequest = {
    kind: "video",
    author: "user",
    ...marker,
  }
  const response = await fetch(
    `/api/reviews/${encodeURIComponent(reviewId)}/markers`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }
  )
  if (!response.ok) {
    throw new Error(await refusalMessage(response))
  }
  const body: unknown = await response.json()
  return decodeMarker(body)
}

const HAVE_CURRENT_DATA = 2

function isDrawable(video: HTMLVideoElement): boolean {
  return !video.seeking && video.readyState >= HAVE_CURRENT_DATA
}

/** The paused picture is settled here, so a mark never lands on a frame still seeking or not yet drawn. */
function drawable(video: HTMLVideoElement): Promise<void> {
  if (isDrawable(video)) return Promise.resolve()
  return new Promise((resolve) => {
    const check = () => {
      if (!isDrawable(video)) return
      video.removeEventListener("seeked", check)
      video.removeEventListener("loadeddata", check)
      video.removeEventListener("canplay", check)
      video.removeEventListener("timeupdate", check)
      resolve()
    }
    video.addEventListener("seeked", check)
    video.addEventListener("loadeddata", check)
    video.addEventListener("canplay", check)
    video.addEventListener("timeupdate", check)
  })
}

function useRecording() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const presentedFrame = useRef<PresentedFrame | null>(null)
  const frameWaiters = useRef<Array<() => void>>([])

  function onPresentedFrame(frame: PresentedFrame) {
    presentedFrame.current = frame
    const waiters = frameWaiters.current
    frameWaiters.current = []
    for (const wake of waiters) wake()
  }

  function waitForPresentedFrame(
    video: HTMLVideoElement,
    target: number
  ): Promise<boolean> {
    const matches = () => {
      const frame = presentedFrame.current
      return (
        frame !== null &&
        Math.abs(frame.mediaTime - target) < frame.frameDuration + 1e-6
      )
    }
    const aborted = () => !video.paused || video.currentTime !== target
    return new Promise((resolve) => {
      let settled = false
      const finish = (matched: boolean) => {
        if (settled) return
        settled = true
        video.removeEventListener("play", check)
        resolve(matched)
      }
      function check() {
        if (settled) return
        if (aborted()) {
          finish(false)
          return
        }
        if (matches()) {
          finish(true)
          return
        }
        frameWaiters.current.push(check)
      }
      if (matches()) {
        finish(!aborted())
        return
      }
      video.addEventListener("play", check)
      frameWaiters.current.push(check)
    })
  }

  function rememberVideo(event: SyntheticEvent<HTMLVideoElement>) {
    const video = event.currentTarget
    videoRef.current = video
    if (Number.isFinite(video.duration) && video.duration > 0) {
      setDuration((current) =>
        current === video.duration ? current : video.duration
      )
    }
  }

  function updateTime(event: SyntheticEvent<HTMLVideoElement>) {
    const video = event.currentTarget
    rememberVideo(event)
    if (video.seeking) return
    setCurrentTime(video.currentTime)
  }

  function seek(time: number) {
    const video = videoRef.current
    if (!video) return
    video.pause()
    // The displayed time follows the settled position through the media events, as the prototype does.
    video.currentTime = time
  }

  function step(direction: 1 | -1) {
    const video = videoRef.current
    if (!video) return
    const limit =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : duration
    seek(stepTime(video.currentTime, direction, limit))
  }

  async function pauseAtCurrentTime(): Promise<number | undefined> {
    const video = videoRef.current
    if (!video) return undefined
    video.pause()
    const target = video.currentTime
    const isPausedAtTarget = () =>
      video.paused && !video.seeking && video.currentTime === target
    await drawable(video)
    if (!isPausedAtTarget()) return undefined
    if (!(await waitForPresentedFrame(video, target))) return undefined
    if (!isPausedAtTarget()) return undefined
    return target
  }

  return {
    currentTime,
    duration,
    rememberVideo,
    updateTime,
    seek,
    step,
    pauseAtCurrentTime,
    onPresentedFrame,
  }
}

function VideoFrameControls({
  time,
  onStep,
  onAddMarker,
  canEdit,
  markerButton,
}: {
  time: number
  onStep: (direction: 1 | -1) => void
  onAddMarker: () => void
  canEdit: boolean
  markerButton: RefObject<HTMLButtonElement | null>
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ButtonGroup aria-label="Léptetés képkockánként">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onStep(-1)
          }}
        >
          Előző kocka
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onStep(1)
          }}
        >
          Következő kocka
        </Button>
      </ButtonGroup>
      <span data-testid="video-current-time" className="tabular-nums">
        <span className="sr-only">Aktuális idő: </span>
        {formatTime(time)}
      </span>
      <Button
        ref={markerButton}
        size="sm"
        disabled={!canEdit}
        onClick={onAddMarker}
      >
        Jelölés ide
      </Button>
    </div>
  )
}

export function VideoViewer({ review }: { review: VideoReview }) {
  const recording = useRecording()
  const markerButton = useRef<HTMLButtonElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  // One collection: the create path appends here, and a refreshed review (an edit
  // or a delete elsewhere) replaces the whole list with the stored truth.
  const [markers, setMarkers] = useState<readonly Marker[]>(review.markers)
  const refreshState = useRef({
    version: 0,
    seen: new Map<string, number>(),
  })
  useEffect(() => {
    const state = refreshState.current
    state.version += 1
    for (const marker of review.markers) {
      state.seen.set(marker.id, state.version)
    }
    setMarkers(review.markers)
  }, [review.markers])
  const timedMarkers = timeMarkers({ markers })
  const [draft, setDraft] = useState<{
    token: number
    value: VideoDraft
  } | null>(null)
  const nextDraftToken = useRef(0)
  const openDraftToken = useRef<number | null>(null)
  const canEdit = review.status === "waiting-user"
  // Nothing time-bound is drawn before the browser knows the length of the recording.
  const hasDuration =
    Number.isFinite(recording.duration) && recording.duration > 0
  const activeId = hasDuration
    ? nearestTimeMarker(timedMarkers, recording.currentTime)?.id
    : undefined

  function closeMarker() {
    openDraftToken.current = null
    setDraft(null)
    markerButton.current?.focus()
  }

  useScreenKeys(draft ? { Escape: closeMarker } : {})

  function startMarker() {
    if (!canEdit) return
    void recording.pauseAtCurrentTime().then((time) => {
      if (time === undefined) return
      openDraftToken.current = ++nextDraftToken.current
      setDraft({
        token: openDraftToken.current,
        value: {
          time,
          rect: null,
          pen: { color: defaultMarkColor, shape: "rect" },
        },
      })
    })
  }

  async function saveMarker(marker: NewVideoMarker) {
    // A slow save may outlive its draft: its result may close only the draft it was submitted for.
    const submitted = openDraftToken.current
    const startedAt = refreshState.current.version
    const saved = await postVideoMarker(review.id, marker)
    const { seen } = refreshState.current
    const suppliedByRefresh = (seen.get(saved.id) ?? 0) > startedAt
    // Once a refresh carried this mark, later refreshes alone decide whether it still exists.
    if (!suppliedByRefresh) {
      setMarkers((current) =>
        current.some((existing) => existing.id === saved.id)
          ? current
          : [...current, saved]
      )
    }
    if (openDraftToken.current === submitted) closeMarker()
  }

  return (
    <div
      data-testid="video-workspace"
      className="flex min-w-0 flex-col gap-3 p-4"
    >
      <div data-video-stage className="relative">
        <RecordingPlayer
          src={review.src}
          onLoadedMetadata={recording.rememberVideo}
          onTimeUpdate={recording.updateTime}
          onSeeked={recording.updateTime}
          onPresentedFrame={recording.onPresentedFrame}
        />
        {/* While a mark is being made the drawing surface covers the player, so the picture stays on the marked moment. */}
        <PictureMarkOverlay
          marks={
            hasDuration
              ? framesAt(
                  timedMarkers,
                  draft?.value.time ?? recording.currentTime
                )
              : []
          }
          drawing={draft !== null}
          pen={draft?.value.pen}
          draft={
            draft?.value.rect && { ...draft.value.rect, ...draft.value.pen }
          }
          onFinish={(rect) => {
            if (rect)
              setDraft((current) =>
                current && { ...current, value: { ...current.value, rect } }
              )
            // The drag took the focus off the note, and the person goes on typing.
            noteRef.current?.focus()
          }}
        />
      </div>
      <VideoFrameControls
        time={recording.currentTime}
        onStep={recording.step}
        onAddMarker={startMarker}
        canEdit={canEdit}
        markerButton={markerButton}
      />
      <VideoMarkerTrack
        markers={timedMarkers}
        activeId={activeId}
        duration={recording.duration}
        onSeek={recording.seek}
      />
      {draft && (
        <VideoMarkerEditor
          draft={draft.value}
          noteRef={noteRef}
          onPen={(pen) => {
            setDraft((current) =>
              current && { ...current, value: { ...current.value, pen } }
            )
          }}
          onSave={saveMarker}
          onClose={closeMarker}
        />
      )}
      <VideoMarkerList
        markers={timedMarkers}
        activeId={activeId}
        onSeek={recording.seek}
        editReviewId={canEdit ? review.id : undefined}
      />
    </div>
  )
}
