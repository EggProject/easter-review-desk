import { MarkColor, NormalizedCoordinate } from "@easter-review-desk/domain-schemas/mark"
import { Schema } from "effect"
import settings from "../config.json" with { type: "json" }

const positive = Schema.Int.check(Schema.isGreaterThan(0))
const seconds = Schema.Finite.check(Schema.isGreaterThan(0))
const percent = Schema.Natural.check(Schema.isLessThanOrEqualTo(100))
const letter = Schema.String.check(Schema.isPattern(/^[a-z]$/))
const zoom = Schema.Union([Schema.Literal("fit"), positive])
const frameKey = Schema.Literals([",", "."])
const configSchema = Schema.Struct({
  clock: Schema.Struct({
    framePosition: seconds.check(Schema.isLessThan(1)),
    previous: frameKey,
    next: frameKey,
    fractionDigits: Schema.Literals([1, 2, 3]),
    secondDigits: Schema.Literals([1, 2]),
  }).check(Schema.makeFilter(({ previous, next }) => previous !== next || "Frame shortcuts must differ")),
  messages: Schema.Struct({
    maxIds: Schema.Natural.check(Schema.isLessThan(0xffffffff)),
    minWidthPx: positive,
    maxWidthPx: positive,
  }).check(Schema.makeFilter((m) => m.minWidthPx <= m.maxWidthPx || "Inverted message width range")),
  video: Schema.Struct({
    framesPerSecond: positive,
    frameEpsilonSeconds: seconds,
    nearestSeconds: seconds,
    overlaySeconds: seconds,
  }),
  marks: Schema.Struct({
    minDrag: NormalizedCoordinate.check(Schema.isGreaterThan(Number.EPSILON)),
    textMarginPx: Schema.Natural,
    imageGapPx: Schema.Natural,
    color: MarkColor,
  }),
  time: Schema.Struct({
    msPerMinute: positive,
    showMinutesFrom: Schema.Natural,
    minutesPerHour: positive,
    minutesPerDay: positive,
  }).check(Schema.makeFilter((t) => (t.showMinutesFrom < t.minutesPerHour &&
    t.minutesPerHour < t.minutesPerDay && t.minutesPerDay % t.minutesPerHour === 0) ||
    "Expected ordered thresholds and whole hours per day")),
  image: Schema.Struct({
    opacityPct: percent,
    zooms: Schema.NonEmptyArray(zoom).check(Schema.isUnique()),
    zoom,
    layout: Schema.Literals(["side", "stack", "slider", "fade", "difference"]),
  }).check(Schema.makeFilter((image) => image.zooms.includes(image.zoom) || "Initial zoom is unavailable")),
  thumbnails: Schema.Struct({
    list: Schema.Natural, preview: Schema.Natural, perSide: Schema.Natural, minimum: Schema.Natural,
  }).check(Schema.makeFilter((t) => t.minimum <= Math.min(t.list, t.preview) || "Minimum exceeds thumbnail limit")),
  keys: Schema.Struct({
    accept: letter,
    edit: letter,
    palette: letter.check(Schema.makeFilter((key) => key !== "b" || "Reserved by SidebarProvider")),
    cancel: Schema.Literals(["Escape", "Cancel", "F2", "F4"]),
    notifications: Schema.Literals(["F6", "F8"]),
  }).check(Schema.makeFilter((keys) => new Set(Object.values(keys)).size === Object.keys(keys).length ||
    "Shortcut keys must be distinct")),
  htmlWidth: Schema.Union([Schema.Literal("fit"), positive]),
  test: Schema.Struct({ dragDecimals: Schema.Natural.check(Schema.isLessThanOrEqualTo(15)) }),
}).check(Schema.makeFilter(({ htmlWidth, messages }) => htmlWidth === "fit" ||
  (htmlWidth >= messages.minWidthPx && htmlWidth <= messages.maxWidthPx) ||
  "Initial HTML width outside message range"))

const decode = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })

export function decodeConfig(input: unknown) {
  const value = decode(input)
  Object.freeze(value.image.zooms)
  for (const section of Object.values(value)) Object.freeze(section)
  return Object.freeze(value)
}

export const config = decodeConfig(settings)
