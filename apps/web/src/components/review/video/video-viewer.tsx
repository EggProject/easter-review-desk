import { useRef, useState, type RefObject, type SyntheticEvent } from "react"
import { Schema } from "effect"
import { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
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
import { RecordingPlayer } from "./recording-player"
import {
  VideoMarkerEditor,
  type NewVideoMarker,
  type VideoDraft,
} from "./video-marker-editor"
import { VideoMarkerList, VideoMarkerTrack } from "./video-markers"

const decodeMarker = Schema.decodeUnknownSync(Marker)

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
    throw new Error(`The video mark was refused: ${String(response.status)}`)
  }
  const body: unknown = await response.json()
  return decodeMarker(body)
}

function useRecording() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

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
    rememberVideo(event)
    setCurrentTime(event.currentTarget.currentTime)
  }

  function seek(time: number) {
    const video = videoRef.current
    if (!video) return
    video.pause()
    video.currentTime = time
    setCurrentTime(video.currentTime)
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

  function pauseAtCurrentTime() {
    const video = videoRef.current
    if (!video) return undefined
    video.pause()
    setCurrentTime(video.currentTime)
    return video.currentTime
  }

  return {
    currentTime,
    duration,
    rememberVideo,
    updateTime,
    seek,
    step,
    pauseAtCurrentTime,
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

export function VideoViewer({
  review,
  onAddMarker,
}: {
  review: VideoReview
  onAddMarker?: (marker: NewVideoMarker) => void | Promise<void>
}) {
  const recording = useRecording()
  const markerButton = useRef<HTMLButtonElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState<VideoDraft | null>(null)
  const [addedMarks, setAddedMarks] = useState<readonly Marker[]>([])
  const allMarkers = onAddMarker
    ? review.markers
    : [...review.markers, ...addedMarks]
  const markers = timeMarkers({ markers: allMarkers })
  const activeId = nearestTimeMarker(markers, recording.currentTime)?.id
  const canEdit = review.status === "waiting-user"

  function closeMarker() {
    setDraft(null)
    markerButton.current?.focus()
  }

  useScreenKeys(draft ? { Escape: closeMarker } : {})

  function startMarker() {
    if (!canEdit) return
    const time = recording.pauseAtCurrentTime()
    if (time !== undefined) {
      setDraft({
        time,
        rect: null,
        pen: { color: defaultMarkColor, shape: "rect" },
      })
    }
  }

  async function saveDefaultMarker(marker: NewVideoMarker) {
    const saved = await postVideoMarker(review.id, marker)
    setAddedMarks((current) => [...current, saved])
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
        />
        {/* While a mark is being made the drawing surface covers the player, so the picture stays on the marked moment. */}
        <PictureMarkOverlay
          marks={framesAt(markers, draft?.time ?? recording.currentTime)}
          drawing={draft !== null}
          pen={draft?.pen}
          draft={draft?.rect && { ...draft.rect, ...draft.pen }}
          onFinish={(rect) => {
            if (rect) setDraft((current) => current && { ...current, rect })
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
        markers={markers}
        activeId={activeId}
        duration={recording.duration}
        onSeek={recording.seek}
      />
      {draft && (
        <VideoMarkerEditor
          draft={draft}
          noteRef={noteRef}
          onPen={(pen) => {
            setDraft((current) => current && { ...current, pen })
          }}
          onSave={onAddMarker ?? saveDefaultMarker}
          onClose={closeMarker}
        />
      )}
      <VideoMarkerList
        markers={markers}
        activeId={activeId}
        onSeek={recording.seek}
        editReviewId={canEdit ? review.id : undefined}
      />
    </div>
  )
}
