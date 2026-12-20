import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import settings from "../../config/video-marks.json" with { type: "json" }

// The eight-second recording has 24 fps and a seek target at three seconds.
const playbackTime = Schema.Number.check(Schema.isGreaterThan(3), Schema.isLessThan(8))
const digits = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }))

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w-]+(?:\/[\w-]+)*$/)),
  prefixBytes: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  paddingBytes: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(8)),
  frameToleranceSeconds: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThan(1 / 24)),
  executableMode: Schema.Int.check(
    Schema.isBetween({ minimum: 0, maximum: 0o777 }),
    Schema.makeFilter((mode) => (mode & 0o500) === 0o500 || "Owner must read and execute the script"),
  ),
  endDigits: digits,
  savedTimeDigits: digits,
  timeDigits: digits,
  tickTolerancePx: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  resumedSeconds: playbackTime,
  playedSeconds: playbackTime,
  pauseSeconds: playbackTime,
}).check(
  Schema.makeFilter((s) => s.playedSeconds < s.pauseSeconds || "Pause after the expected frame"),
  // ffprobe packet positions plus sizes in recording.mp4, before inserting the free box.
  Schema.makeFilter(({ prefixBytes, paddingBytes }) => {
    const delivered = prefixBytes - paddingBytes
    return (delivered >= 4158 && delivered < 6091) || "Deliver the first frame and withhold the seek frame"
  }),
)

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))

export function evidencePath(relative: string): string {
  return fileURLToPath(new URL(relative, new URL("../../../../docs/evidence/", import.meta.url)))
}
