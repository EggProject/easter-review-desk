import { RecordingPlayer } from "../src/components/review/video/recording-player"

export function ReferenceMedia() {
  return (
    <div className="control-example-group">
      <div data-example="media-player">
        <RecordingPlayer src="/recording.mp4" />
      </div>
    </div>
  )
}
