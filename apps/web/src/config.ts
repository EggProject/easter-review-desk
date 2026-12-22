import { MarkColor, NormalizedCoordinate } from "@easter-review-desk/contract/domain/mark"
import { Schema } from "effect"
import settings from "../config.json" with { type: "json" }

const positive = Schema.Int.check(Schema.isGreaterThan(0))
const seconds = Schema.Finite.check(Schema.isGreaterThan(0))
const delay = Schema.Natural.check(Schema.isLessThanOrEqualTo(0x7fffffff))
const percent = Schema.Natural.check(Schema.isLessThanOrEqualTo(100))
const split = percent.check(Schema.isGreaterThan(0), Schema.isLessThan(100))
const panels = Schema.Struct({ firstPct: split, minPct: percent }).check(
  Schema.makeFilter(({ firstPct, minPct }) => Math.min(firstPct, 100 - firstPct) >= minPct ||
    "Both initial panels must meet their minimum"),
)
const letter = Schema.String.check(Schema.isPattern(/^[a-z]$/))
const zoom = Schema.Union([Schema.Literal("fit"), positive])
const frameKey = Schema.Literals([",", "."])
const configSchema = Schema.Struct({
  build: Schema.Struct({
    logLevel: Schema.Literals(["warn", "info"]),
    includeDependenciesRecursively: Schema.Boolean,
  }),
  clock: Schema.Struct({
    framePosition: seconds.check(Schema.isLessThan(1)),
    previous: frameKey,
    next: frameKey,
    fractionDigits: Schema.Literals([1, 2, 3]),
    secondDigits: Schema.Literals([1, 2]),
  }).check(Schema.makeFilter(({ previous, next }) => previous !== next || "Frame shortcuts must differ")),
  player: Schema.Struct({
    speeds: Schema.NonEmptyArray(seconds).check(Schema.isUnique()),
    autoHide: Schema.Boolean,
    disabled: Schema.Boolean,
    showTooltip: Schema.Boolean,
    tooltipSideOffset: Schema.Int,
  }),
  source: Schema.Struct({
    maxAutoResolution: Schema.Literals(["270p", "360p", "480p", "540p", "720p", "1080p", "1440p", "2160p"]),
  }),
  seek: Schema.Struct({ showTime: Schema.Boolean, showChapter: Schema.Boolean, showTooltip: Schema.Boolean }),
  playbackSpeed: Schema.Struct({ modal: Schema.Boolean, sideOffset: Schema.Int }),
  comparison: Schema.Struct({
    defaultValue: percent,
    step: percent.check(Schema.isGreaterThan(0)),
    interaction: Schema.Literals(["drag", "hover"]),
    orientation: Schema.Literals(["horizontal", "vertical"]),
  }),
  popup: Schema.Struct({ sideOffset: Schema.Int, alignOffset: Schema.Int }),
  select: Schema.Struct({ alignItemWithTrigger: Schema.Boolean }),
  messages: Schema.Struct({
    maxIds: Schema.Natural.check(Schema.isLessThan(0xffffffff)),
    minWidthPx: positive,
    maxWidthPx: positive,
  }).check(Schema.makeFilter((m) => m.minWidthPx <= m.maxWidthPx || "Inverted message width range")),
  capture: Schema.Struct({ availabilityMs: delay, requestMs: delay }),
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
  inbox: panels,
  review: Schema.Struct({ viewerPct: split, viewerMinPct: percent, sideMinPx: Schema.Natural }).check(
    Schema.makeFilter((p) => p.viewerMinPct <= p.viewerPct || "Viewer smaller than its minimum"),
  ),
  nested: panels,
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
  theme: Schema.Literals(["system", "light", "dark"]),
  keys: Schema.Struct({
    accept: letter,
    edit: letter,
    palette: letter.check(Schema.makeFilter((key) => key !== "b" || "Reserved by SidebarProvider")),
    cancel: Schema.Literals(["Escape", "Cancel", "F2", "F4"]),
    notifications: Schema.Literals(["F6", "F8"]),
  }).check(Schema.makeFilter((keys) => new Set(Object.values(keys)).size === Object.keys(keys).length ||
    "Shortcut keys must be distinct")),
  batchWidth: Schema.Union([Schema.Literal("all"), positive]),
  htmlWidth: Schema.Union([Schema.Literal("fit"), positive]),
  reviewTab: Schema.Literals(["decision", "comments", "rounds", "facts"]),
  test: Schema.Struct({ dragDecimals: Schema.Natural.check(Schema.isLessThanOrEqualTo(15)) }),
}).check(Schema.makeFilter(({ htmlWidth, messages }) => htmlWidth === "fit" ||
  (htmlWidth >= messages.minWidthPx && htmlWidth <= messages.maxWidthPx) ||
  "Initial HTML width outside message range"))

const decode = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })

export function decodeConfig(input: unknown) {
  const value = decode(input)
  Object.freeze(value.image.zooms)
  Object.freeze(value.player.speeds)
  for (const section of Object.values(value)) Object.freeze(section)
  return Object.freeze(value)
}

export const config = decodeConfig(settings)
