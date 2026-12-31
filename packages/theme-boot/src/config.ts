import { Schema } from "effect"
import settings from "../config.json" with { type: "json" }

const positive = Schema.Int.check(Schema.isGreaterThan(0))
const seconds = Schema.Finite.check(Schema.isGreaterThan(0))
const delay = Schema.Natural.check(Schema.isLessThanOrEqualTo(0x7fffffff))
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
const decode = Schema.decodeUnknownSync(Schema.Struct({ splash }), { onExcessProperty: "error" })

export function decodeConfig(input: unknown) {
  const values = decode(input)
  Object.freeze(values.splash)
  return Object.freeze(values)
}

export const config = decodeConfig(settings)
