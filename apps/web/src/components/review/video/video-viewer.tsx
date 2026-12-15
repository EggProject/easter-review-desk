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
import { MarkActionsProvider, type MarkActions } from "@/components/review/marks/mark-actions"
import { deleteReviewMark, editReviewMark } from "@/components/review/image/review-mark-api"
import { useRefreshedMarkers } from "@/components/review/image/use-refreshed-markers"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { toast } from "@/components/ui/toast"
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
const FRAME_TIME_EPSILON = 1e-6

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
  const confirmedPause = useRef<number | null>(null)
  const frameWaiters = useRef(new Set<() => void>())

  function onPresentedFrame(frame: PresentedFrame) {
    presentedFrame.current = frame
    for (const wake of frameWaiters.current) wake()
  }

  function waitForPresentedFrame(
    video: HTMLVideoElement,
    target: number,
    afterPlayback = false
  ): Promise<boolean> {
    const matches = () => {
      const frame = presentedFrame.current
      if (frame === null) return false
      const offset = target - frame.mediaTime
      const { frameDuration } = frame
      if (confirmedPause.current === target) return true
      if (afterPlayback) {
        return Math.abs(offset) < (frameDuration ?? 1 / 30) + FRAME_TIME_EPSILON
      }
      if (offset < -FRAME_TIME_EPSILON) return false
      if (frameDuration === null) {
        // Until playback gives us a frame interval, trust a report at the same seek position.
        return offset <= FRAME_TIME_EPSILON || frame.playbackTime === target
      }
      // The next picture owns the boundary, even when Chrome rounds its timestamp.
      return (
        offset < frameDuration - FRAME_TIME_EPSILON ||
        (target === video.duration && offset <= frameDuration + FRAME_TIME_EPSILON)
      )
    }
    const aborted = () =>
      !video.paused || video.seeking || video.currentTime !== target
    return new Promise((resolve) => {
      const finish = (matched: boolean) => {
        frameWaiters.current.delete(check)
        video.removeEventListener("play", check)
        video.removeEventListener("seeking", check)
        resolve(matched)
      }
      function check() {
        if (aborted()) {
          finish(false)
          return
        }
        if (matches()) {
          finish(true)
        }
      }
      video.addEventListener("play", check)
      video.addEventListener("seeking", check)
      frameWaiters.current.add(check)
      check()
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

  function forgetPause() {
    confirmedPause.current = null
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
    const afterPlayback = !video.paused && !video.seeking
    video.pause()
    const target = video.currentTime
    const isPausedAtTarget = () =>
      video.paused && !video.seeking && video.currentTime === target
    await drawable(video)
    if (!isPausedAtTarget()) return undefined
    if (!(await waitForPresentedFrame(video, target, afterPlayback)))
      return undefined
    if (!isPausedAtTarget()) return undefined
    confirmedPause.current = target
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
    forgetPause,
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
  const { markers, startSave, acknowledge, replace, remove } = useRefreshedMarkers(review.id, review.markers)
  const timedMarkers = timeMarkers({ markers })
  const [draft, setDraft] = useState<{
    token: number
    value: VideoDraft
  } | null>(null)
  const nextDraftToken = useRef(0)
  const openDraftToken = useRef<number | null>(null)
  const savingToken = useRef<number | null>(null)
  const [savingDraftToken, setSavingDraftToken] = useState<number | null>(null)
  const saving = draft !== null && savingDraftToken === draft.token
  const returnFocus = useRef(false)
  const canEdit = review.status === "waiting-user"
  // Nothing time-bound is drawn before the browser knows the length of the recording.
  const hasDuration =
    Number.isFinite(recording.duration) && recording.duration > 0
  const activeId = hasDuration
    ? nearestTimeMarker(timedMarkers, recording.currentTime)?.id
    : undefined

  function closeMarker() {
    openDraftToken.current = null
    savingToken.current = null
    setSavingDraftToken(null)
    setDraft(null)
    returnFocus.current = true
  }

  // A mark closed while its save was on its way focuses the button again once the button is enabled.
  useEffect(() => {
    if (draft === null && returnFocus.current) {
      returnFocus.current = false
      markerButton.current?.focus()
    }
  }, [draft])

  useScreenKeys(draft ? { Escape: closeMarker } : {})

  function startMarker() {
    if (!canEdit || savingToken.current !== null) return
    void recording.pauseAtCurrentTime().then((time) => {
      if (time === undefined || savingToken.current !== null) return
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
    if (submitted === null || savingToken.current !== null) return
    savingToken.current = submitted
    setSavingDraftToken(submitted)
    try {
      const startedAt = startSave()
      const saved = await postVideoMarker(review.id, marker)
      acknowledge(saved, startedAt)
      if (openDraftToken.current === submitted) closeMarker()
    } finally {
      if (savingToken.current === submitted) {
        savingToken.current = null
        setSavingDraftToken(null)
      }
    }
  }

  function reportFailure(title: string, error: unknown) {
    toast.add({
      title,
      description: error instanceof Error ? error.message : String(error),
      type: "error",
    })
  }

  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change)
        .then(replace)
        .catch((error: unknown) => {
          reportFailure("A jelölés mentése nem sikerült", error)
        })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId)
        .then(() => {
          remove(markerId)
        })
        .catch((error: unknown) => {
          reportFailure("A jelölés törlése nem sikerült", error)
        })
    },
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
          onSeeking={recording.forgetPause}
          onPlay={recording.forgetPause}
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
          onFinish={
            saving ? undefined : (rect) => {
              if (savingToken.current !== null) return
              if (rect)
                setDraft((current) =>
                  current && { ...current, value: { ...current.value, rect } }
                )
              // The drag took the focus off the note, and the person goes on typing.
              noteRef.current?.focus()
            }
          }
        />
        {saving && (
          <div aria-hidden="true" className="absolute inset-0 cursor-not-allowed" />
        )}
      </div>
      <VideoFrameControls
        time={recording.currentTime}
        onStep={recording.step}
        onAddMarker={startMarker}
        canEdit={canEdit && !saving}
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
          key={draft.token}
          draft={draft.value}
          noteRef={noteRef}
          saving={saving}
          onPen={(pen) => {
            if (savingToken.current !== null) return
            setDraft((current) =>
              current && { ...current, value: { ...current.value, pen } }
            )
          }}
          onSave={saveMarker}
          onClose={closeMarker}
        />
      )}
      <MarkActionsProvider actions={actions}>
        <VideoMarkerList
          markers={timedMarkers}
          activeId={activeId}
          onSeek={recording.seek}
          editReviewId={canEdit ? review.id : undefined}
        />
      </MarkActionsProvider>
    </div>
  )
}
