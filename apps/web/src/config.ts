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
const share = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(1))
const nonNegative = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))
const place = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(-1), Schema.isLessThanOrEqualTo(1))
const vector = Schema.Tuple([Schema.Finite, Schema.Finite, Schema.Finite])
const rises = (values: readonly number[]) => values.every((value, index) => index === 0 || value > (values[index - 1] ?? value))
const trackOf = (value: Schema.Codec<number>) => Schema.NonEmptyArray(Schema.Tuple([Schema.Finite, value])).check(
  Schema.makeFilter((keys) => rises(keys.map(([time]) => time)) || "Track times must rise"),
)
const forces = trackOf(nonNegative)
const shadowLook = Schema.Struct({ strength: share, softness: seconds })
const splash = Schema.Struct({
  seed: Schema.Int,
  // The corners of the triangles travel as 16 bit numbers, also the ones that the ridges add.
  particleCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(100), Schema.isLessThanOrEqualTo(20000)),
  plateCount: positive.check(Schema.isLessThanOrEqualTo(100)),
  facetCount: positive.check(Schema.isLessThanOrEqualTo(5000)),
  frameCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(2)),
  stepsPerFrame: positive,
  contactSearchInterval: positive,
  maximumStep: seconds,
  paperThickness: seconds,
  contactSearchReach: seconds,
  neighbourReach: seconds,
  paperStiffness: share,
  paperYield: nonNegative,
  creaseStiffness: share,
  creaseYield: nonNegative,
  creaseFlow: share,
  foldLimit: seconds.check(Schema.isLessThanOrEqualTo(2)),
  plateStiffness: trackOf(share),
  plateBreakBend: trackOf(seconds),
  plateRestSteps: nonNegative,
  damping: forces,
  backWall: Schema.Finite.check(Schema.isLessThanOrEqualTo(0)),
  holdStarts: Schema.NonEmptyArray(nonNegative).check(
    Schema.makeFilter((starts) => (starts[0] === 0 && rises(starts)) || "Holds must start at 0 and rise"),
  ),
  // The chosen finger is kept as one byte, four numbers for each.
  fingerCount: positive.check(Schema.isLessThanOrEqualTo(64)),
  fingerGrip: seconds,
  squeeze: trackOf(share),
  ballRadius: trackOf(seconds),
  ballDepth: trackOf(seconds),
  ballLift: forces,
  ballPull: forces,
  rumplePush: forces,
  curlPush: forces,
  curlCount: Schema.Natural,
  grabs: Schema.Array(Schema.Struct({ x: place, y: place, radius: seconds, target: vector, pull: forces })),
  knuckles: Schema.Array(Schema.Struct({ x: place, y: place, radius: seconds, depth: trackOf(Schema.Finite) })),
  releaseMs: delay,
  lightFadeMs: positive,
  playedFrames: forces,
  hitSpot: Schema.Tuple([place, place]),
  hitSpeed: seconds,
  hitDent: seconds.check(Schema.isLessThan(1)),
  launchSpin: vector,
  reboundSpeed: seconds,
  reboundRise: nonNegative,
  reboundDrift: Schema.Finite,
  reboundSpin: vector,
  bounceRestitution: seconds.check(Schema.isLessThanOrEqualTo(1)),
  bounceDepthGrowth: seconds,
  bounceCount: Schema.Natural.check(Schema.isLessThanOrEqualTo(20)),
  flightPace: trackOf(seconds),
  shakeStrength: nonNegative,
  vanishSeconds: seconds,
  wallShadow: shadowLook,
  floorShadow: shadowLook,
}).check(Schema.makeFilter(({ frameCount, playedFrames }) => (playedFrames.length > 1 && playedFrames[0][0] === 0 &&
  rises(playedFrames.map(([, frame]) => frame)) && playedFrames.every(([, frame]) => frame < frameCount)) ||
  "Played frames must rise from 0 ms within the simulated ones"))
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
  splash,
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
