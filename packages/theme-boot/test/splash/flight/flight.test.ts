import { describe, expect, it } from "vitest"
import { CAMERA_DISTANCE } from "../../../src/splash/geometry/camera.ts"
import { releaseMs, vanishSeconds } from "../../../src/splash/settings.ts"
import type { Ball } from "../../../src/splash/flight/ball.ts"
import { buildFlight, flightAt, GLASS } from "../../../src/splash/flight/flight.ts"
import { playState } from "../../../src/splash/flight/play-state.ts"

const screens = { "1440x900": 1440 / 900, "390x844": 390 / 844, "2560x1080": 2560 / 1080 }
const balls: Ball[] = [
  { center: [0, 0, 0.16], radius: 0.17 }, { center: [0.03, -0.04, 0.2], radius: 0.2 }, { center: [-0.05, 0.05, 0.12], radius: 0.12 },
]
const cases = Object.entries(screens).flatMap(([screen, aspect]) => balls.map(ball => ({ screen, aspect, ball, radius: ball.radius })))

// Every millisecond of the flight.
function sample(aspect: number, ball: Ball) {
  const flight = buildFlight({ halfWidth: Math.sqrt(aspect) / 2, halfHeight: 1 / Math.sqrt(aspect) / 2 }, ball)
  const samples = Array.from({ length: Math.floor(flight.duration) + 1 }, (_, ms) => ({ ms, ...flightAt(flight, ms), state: playState(flight, ball, releaseMs + ms) }))
  return { flight, samples }
}
type Sample = ReturnType<typeof sample>["samples"][number]

const lengthOf = (values: readonly number[]) => Math.hypot(...values)
const between = (a: readonly number[], b: readonly number[]) => a.map((value, axis) => value - (b[axis] ?? NaN))
const isFinite = (value: unknown): boolean => typeof value === "number" ? Number.isFinite(value)
  : typeof value !== "object" || value === null || Object.values(value).every(isFinite)

// The first moment at which the place or the squash jumps, or the speed changes quickly outside a contact.
function findJump(samples: readonly Sample[]) {
  return samples.find((here, index) => {
    const before = samples[index - 1], after = samples[index + 1]
    if (!before) return false
    const speed = Math.max(...[before, here].flatMap(({ segment }) => [lengthOf(segment.velocity), lengthOf(segment.leave)]))
    const step = between(here.position, before.position)
    if (lengthOf(step) > 0.0015 * speed + 1e-6 || Math.abs(here.squash - before.squash) >= 0.04) return true
    if (!after || [before, here, after].some(({ segment }) => segment.contact)) return false
    return lengthOf(between(between(after.position, here.position), step)) * 1e6 >= 60
  })?.ms
}

describe.each(cases)("the flight on $screen of a ball with radius $radius", ({ aspect, ball }) => {
  const { flight, samples } = sample(aspect, ball), last = samples.at(-1)

  it("starts at the crumpled ball and moves without a jump", () => {
    expect(samples.every(isFinite)).toBe(true)
    expect(lengthOf(between(samples[0]?.position ?? [], ball.center))).toBeLessThan(1e-9)
    expect(findJump(samples)).toBeUndefined()
  })

  it("hits the glass once, then only the floor, and never passes them", () => {
    const [first, ...others] = flight.segments.flatMap(({ contact }) => contact ?? [])
    expect(first?.direction).toEqual([0, 0, 1])
    expect(new Set(others.map(({ direction }) => direction.join()))).toEqual(new Set(["0,-1,0"]))
    expect(Math.max(...samples.map(({ position }) => position[2]))).toBeGreaterThan(GLASS - ball.radius)
    for (const { position: [, y, z], segment: { contact }, press } of samples) {
      const dent = (axis: number) => contact?.direction[axis] ? contact.dent : 0
      expect(z + ball.radius).toBeLessThanOrEqual(GLASS + dent(2) + 1e-9)
      expect(y - ball.radius).toBeGreaterThanOrEqual(flight.floor - dent(1) - 1e-9)
      if (contact) expect(press.slice(0, 3)).toEqual(contact.direction.map(value => -value))
    }
  })

  it("shakes the screen from the hit on and keeps its edges covered", () => {
    const shaking = samples.filter(({ state }) => state.shake)
    expect(shaking[0]?.ms).toBe(flight.impact.at + 1)
    expect(last?.state.shake).toBeUndefined()
    for (const { state: { shake } } of shaking) {
      if (shake) expect((shake.scale - 1) / 2).toBeGreaterThanOrEqual(Math.max(Math.abs(shake.x), Math.abs(shake.y)))
    }
  })

  it("shrinks into the depth and is gone at the end", () => {
    const leaving = samples.filter(({ ms, segment }) => ms > flight.impact.at && !segment.contact?.direction[2]).map(({ position }) => position[2])
    expect(leaving.every((z, index) => index === 0 || z < (leaving[index - 1] ?? NaN))).toBe(true)
    const sizeOf = (one?: Sample) => one ? lengthOf(one.state.body.slice(0, 3)) * ball.radius * CAMERA_DISTANCE / (CAMERA_DISTANCE - one.position[2]) : NaN
    expect(sizeOf(last)).toBeLessThan(1e-3)
    // The distance alone makes it small, the final fade of the size only takes the rest.
    expect(sizeOf(samples.at(-1 - Math.round(vanishSeconds * 1000)))).toBeLessThan(0.13 * ball.radius)
    expect(flight.duration).toBeGreaterThan(2800)
    expect(flight.duration).toBeLessThan(5000)
  })
})

it("notices a jump of the place and a change of speed", () => {
  const { samples } = sample(1.6, { center: [0, 0, 0.16], radius: 0.17 }), middle = Math.floor(samples.length / 2)
  const shifted = (from: number, shift: (since: number) => number) => samples.map((one, index): Sample =>
    index < from ? one : { ...one, position: [one.position[0] + shift(index - from), one.position[1], one.position[2]] })
  expect(findJump(shifted(middle, () => 0.05))).toBeCloseTo(middle, -1)
  const free = samples.findIndex(({ segment }, index) => index > 5 && !segment.contact)
  expect(findJump(shifted(free, since => 0.0003 * (since + 1)))).toBeDefined()
})
