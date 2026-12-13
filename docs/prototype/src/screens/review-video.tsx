import { useRef, useState, type SyntheticEvent } from "react"
import { ReviewFrame } from "@/components/review/review-frame"
import { RecordingPlayer } from "@/components/review/video/recording-player"
import { PictureMarkOverlay } from "@/components/review/marks/picture-mark-overlay"
import {
  VideoMarkerEditor,
  type VideoDraft,
} from "@/components/review/video/video-marker-editor"
import {
  VideoMarkerList,
  VideoMarkerTrack,
} from "@/components/review/video/video-markers"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import type { VideoReview } from "@/lib/types"
import { defaultMarkColor } from "@/lib/mark-colors"
import {
  formatTime,
  framesAt,
  nearestTimeMarker,
  stepTime,
  timeMarkers,
} from "@/lib/video-view"

export function ReviewVideoScreen({ review }: { review: VideoReview }) {
  return (
    <ReviewFrame review={review}>
      <VideoViewer key={review.id} review={review} />
    </ReviewFrame>
  )
}

function useRecording(duration: number) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [currentTime, setCurrentTime] = useState(0)

  function rememberVideo(event: SyntheticEvent<HTMLVideoElement>) {
    videoRef.current = event.currentTarget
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
  }

  function step(direction: 1 | -1) {
    const video = videoRef.current
    if (video) seek(stepTime(video.currentTime, direction, duration))
  }

  function pauseAtCurrentTime() {
    const video = videoRef.current
    if (!video) return
    video.pause()
    return video.currentTime
  }

  return {
    currentTime,
    rememberVideo,
    updateTime,
    seek,
    step,
    pauseAtCurrentTime,
  }
}

function VideoViewer({ review }: { review: VideoReview }) {
  const recording = useRecording(review.duration)
  const markerButton = useRef<HTMLButtonElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState<VideoDraft | null>(null)
  const markers = timeMarkers(review)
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
    if (time !== undefined)
      setDraft({
        time,
        rect: null,
        pen: { color: defaultMarkColor, shape: "rect" },
      })
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 p-4">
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
        duration={review.duration}
        onSeek={recording.seek}
      />
      {draft && (
        <VideoMarkerEditor
          reviewId={review.id}
          draft={draft}
          noteRef={noteRef}
          onPen={(pen) => setDraft((current) => current && { ...current, pen })}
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

function VideoFrameControls({
  time,
  onStep,
  onAddMarker,
  canEdit,
  markerButton,
}: {
  time: number
  onStep(direction: 1 | -1): void
  onAddMarker(): void
  canEdit: boolean
  markerButton: React.RefObject<HTMLButtonElement | null>
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ButtonGroup aria-label="Léptetés képkockánként">
        <Button variant="outline" size="sm" onClick={() => onStep(-1)}>
          Előző kocka
        </Button>
        <Button variant="outline" size="sm" onClick={() => onStep(1)}>
          Következő kocka
        </Button>
      </ButtonGroup>
      <span className="tabular-nums">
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
