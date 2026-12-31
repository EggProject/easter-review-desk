import { CAMERA_DISTANCE } from "../geometry/camera.ts"
import { element } from "../geometry/element.ts"
import { cos, exp, floor, max, min, PI, sin, sqrt } from "../geometry/math.ts"
import { add, dot, unit, type Vector } from "../geometry/space.ts"
import { track } from "../geometry/track.ts"
import {
  bounceCount, bounceDepthGrowth, bounceRestitution, flightPace, hitDent, hitSpeed, hitSpot, launchSpin, reboundDrift, reboundRise, reboundSpeed, reboundSpin,
} from "../settings.ts"
import type { Ball } from "./ball.ts"
import { turnBy, type Quaternion } from "./body.ts"

// The place of the glass in front of the viewer.
export const GLASS = 0.72
const GRAVITY = 5.2, FLOOR_DENT_SECONDS = 0.02, FLOOR_DEPTH = 0.42

// Half of the screen at z = 0.
export interface View {
  readonly halfWidth: number
  readonly halfHeight: number
}
// The ball dents against a surface for `into` seconds and springs back for `out` seconds.
interface Contact {
  readonly direction: Vector
  readonly wall: number
  readonly into: number
  readonly out: number
  readonly dent: number
  readonly squash: number
}
interface Motion {
  readonly start: number
  readonly from: Vector
  readonly velocity: Vector
  readonly turned: Quaternion
  readonly spin: Vector
}
// A free segment has constant acceleration.
export interface Segment extends Motion {
  readonly duration: number
  readonly leave: Vector
  readonly spinAfter: Vector
  readonly acceleration: Vector
  readonly contact?: Contact
}
export interface Flight {
  readonly segments: readonly Segment[]
  readonly impact: { readonly at: number, readonly speed: number, readonly direction: Vector }
  // The second of the flight at every played millisecond.
  readonly played: readonly number[]
  readonly floor: number
  readonly seconds: number
  // In milliseconds of play.
  readonly duration: number
}

const STILL: Vector = [0, 0, 0]

function segmentAt({ duration, from, velocity, acceleration, leave, spin, spinAfter, turned, contact }: Segment, time: number) {
  const blend = time * time / (2 * duration), rotation = turnBy(spinAfter, blend, turnBy(spin, time - blend, turned))
  if (!contact) return { position: add(add(from, velocity, time), acceleration, 0.5 * time * time), turned: rotation, dented: 0 }
  const { direction, into, out, dent } = contact, along = (vector: Vector) => add(vector, direction, -dot(vector, direction))
  const dented = time < into ? sin(PI / 2 * time / into) : cos(PI / 2 * (time - into) / out)
  return { position: add(add(add(from, along(velocity), time - blend), along(leave), blend), direction, dent * dented), turned: rotation, dented }
}

// Lays out the flight for this screen and ball: segments that follow each other without a gap, free ones and contacts.
export function buildFlight({ halfWidth, halfHeight }: View, { center, radius }: Ball): Flight {
  const segments: Segment[] = [], ground = -min(halfHeight, FLOOR_DEPTH) * 0.93, resting = ground + radius, touching = GLASS - radius
  let next: Motion = { start: 0, from: center, velocity: STILL, turned: [0, 0, 0, 1], spin: STILL }
  const append = (segment: Segment) => {
    segments.push(segment)
    const { start, duration, leave, spinAfter } = segment, { position, turned } = segmentAt(segment, duration)
    next = { start: start + duration, from: position, velocity: leave, turned, spin: spinAfter }
  }
  const fly = (duration: number, acceleration: Vector, spinAfter = next.spin) => {
    append({ ...next, duration, acceleration, leave: add(next.velocity, acceleration, duration), spinAfter })
  }
  // The dent is a quarter wave in and another one out, so the speed is continuous on both sides of the contact.
  const touch = (direction: Vector, dent: number, leave: Vector, spinAfter = next.spin) => {
    const into = dent * PI / 2 / dot(next.velocity, direction), out = dent * PI / 2 / -dot(leave, direction)
    append({
      ...next, duration: into + out, acceleration: STILL, leave, spinAfter,
      contact: { direction, into, out, dent, wall: dot(next.from, direction) + radius, squash: 0.55 * dent / radius },
    })
  }

  const room = (half: number) => max(0, half * (CAMERA_DISTANCE - touching) / CAMERA_DISTANCE - radius * 0.85)
  const way = add([hitSpot[0] * room(halfWidth), max(hitSpot[1] * room(halfHeight), resting + 0.06), touching], center, -1), seconds = 2 * way[2] / hitSpeed
  const accelerate = (distance: number) => 2 * distance / (seconds * seconds)
  fly(seconds, [accelerate(way[0]), accelerate(way[1]), accelerate(way[2])], launchSpin)
  const { start: hit, velocity: [vx, vy, speed] } = next
  touch([0, 0, 1], hitDent * radius, [reboundDrift, reboundRise, -reboundSpeed], reboundSpin)
  for (let bounce = 0; ; bounce++) {
    const { velocity: [, rising], from: [, height] } = next
    fly((rising + sqrt(rising ** 2 + 2 * GRAVITY * max(0, height - resting))) / GRAVITY, [0, -GRAVITY, 0])
    if (bounce === bounceCount) break
    const [drift, falling, depth] = next.velocity
    touch([0, -1, 0], min(-falling * FLOOR_DENT_SECONDS, radius * 0.3), [drift, -falling * bounceRestitution, depth * bounceDepthGrowth])
  }

  const played = [0], end = next.start, paceAt = (time: number) => track(flightPace, time - hit)
  let time = 0, before = 0
  while (time < end) {
    before = time
    time += 0.001 * paceAt(time + 0.0005 * paceAt(time))
    played.push(time)
  }
  return {
    segments, impact: { at: played.findIndex(second => second >= hit), speed, direction: unit([vx, vy, 0]) },
    played, floor: ground, seconds: end, duration: played.length - 2 + (end - before) / (time - before),
  }
}

export function flightAt({ segments, played, seconds, duration }: Flight, milliseconds: number) {
  const at = max(0, min(duration, milliseconds)), low = min(floor(at), played.length - 2), from = element(played, low)
  const time = min(from + (element(played, low + 1) - from) * (at - low), seconds), index = segments.findLastIndex(({ start }) => start <= time)
  const segment = element(segments, index), previous = segments[index - 1], here = segmentAt(segment, time - segment.start), { contact } = segment
  // The nearest surface always holds back the paper, also the few corners that stick out of the ball.
  const roomTo = ({ wall, direction }: Contact) => wall - dot(here.position, direction)
  const surface = contact ?? element([previous, segments[index + 1]].flatMap(next => next?.contact ?? []).sort((a, b) => roomTo(a) - roomTo(b)), 0)
  let squash = 0, axis = surface.direction
  if (contact) squash = contact.squash * here.dented
  else if (previous?.contact) {
    // Crumpled paper springs back with one weak, heavily damped overshoot.
    const free = time - previous.start - previous.duration
    squash = -0.5 * previous.contact.squash * exp(-free / 0.07) * sin(26 * free)
    axis = previous.contact.direction
  }
  const [x, y, z] = surface.direction
  return { ...here, squash, axis, press: [-x, -y, -z, -surface.wall], segment }
}
