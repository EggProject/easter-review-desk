export interface GoldenAgentMarker {
  readonly n: number
  readonly time: number
  readonly formattedTime: string
  readonly trackLabel: string
  readonly note: string
}

export interface VideoMarksGolden {
  readonly recordedWith: string
  readonly viewport: {
    readonly width: number
    readonly height: number
    readonly deviceScaleFactor: number
  }
  readonly reviewId: string
  readonly pausedTime: number
  readonly formattedTime: string
  readonly frameButtons: readonly string[]
  readonly markButton: string
  readonly markers: readonly GoldenAgentMarker[]
}

export const goldenFile = new URL(
  "../../goldens/video-marks/prototype.json",
  import.meta.url
)

function at(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined
  return Object.entries(value).find(([name]) => name === key)?.[1]
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function isNumber(value: unknown): value is number {
  return typeof value === "number"
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString)
}

function isGoldenMarker(value: unknown): value is GoldenAgentMarker {
  return (
    isNumber(at(value, "n")) &&
    isNumber(at(value, "time")) &&
    isString(at(value, "formattedTime")) &&
    isString(at(value, "trackLabel")) &&
    isString(at(value, "note"))
  )
}

export function isVideoMarksGolden(value: unknown): value is VideoMarksGolden {
  const viewport = at(value, "viewport")
  const markers = at(value, "markers")
  return (
    isString(at(value, "recordedWith")) &&
    isNumber(at(viewport, "width")) &&
    isNumber(at(viewport, "height")) &&
    isNumber(at(viewport, "deviceScaleFactor")) &&
    isString(at(value, "reviewId")) &&
    isNumber(at(value, "pausedTime")) &&
    isString(at(value, "formattedTime")) &&
    isStringArray(at(value, "frameButtons")) &&
    isString(at(value, "markButton")) &&
    Array.isArray(markers) &&
    markers.every(isGoldenMarker)
  )
}
