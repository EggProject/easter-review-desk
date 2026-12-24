import { abs, atan2, cos, exp, max, min, sin, sqrt } from "../geometry/math.ts"
import type { Point } from "../geometry/plane.ts"
import type { Random } from "../geometry/random.ts"
import { lengthOf } from "../geometry/space.ts"
import { track, type Track } from "../geometry/track.ts"
import {
  ballDepth, ballLift, ballPull, ballRadius, curlCount, curlPush, damping, fingerCount, fingerGrip, grabs, holdStarts, knuckles, plateCount, rumplePush,
  squeeze,
} from "../settings.ts"
import type { Mesh } from "./mesh.ts"

const FULL_TURN = 6.283, GOLDEN_ANGLE = 2.399963

// One hand crumples the sheet: its palm pulls, fingertips draw the corners in, knuckles push from behind, and the fist closes.
// maximumMove: the longest way of a particle in one step.
export function createHand(places: Float32Array, { points, tiles, width, height }: Mesh, maximumMove: number, random: Random) {
  // Each hold presses from its own directions, like fingers that take a new hold.
  const holds = holdStarts.map(start => ({
    start,
    fingers: new Float64Array(Array.from({ length: fingerCount }, (_, index) => {
      const z = 1 - 2 * (index + 0.5) / fingerCount, angle = index * GOLDEN_ANGLE + random() * FULL_TURN, radius = sqrt(1 - z * z)
      return [cos(angle) * radius, sin(angle) * radius, z, 0.76 + 0.26 * random()]
    }).flat()),
  }))
  // Parts of the border curl over the front, so the cream reverse side shows on the ball.
  const curlPhase = random() * FULL_TURN
  const curls = Float32Array.from(points, ([x, y]) => {
    const edge = min(width / 2 - abs(x), height / 2 - abs(y)), near = max(0, 1 - edge / (0.3 * min(width, height)))
    return near * max(0, min(1, 0.35 + 1.1 * sin(atan2(y / height, x / width) * curlCount + curlPhase)))
  })
  const closeness = (a: Point, b: Point, area: number) => exp(-((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) / area)
  // Uneven push from behind: every corner of the large plates is pushed or pulled, and the push changes evenly between them,
  // so neighbouring plates tilt together along their common ridge.
  const pushes = [...new Set(tiles.flatMap(({ polygon }) => polygon))].map(corner => ({ corner, push: random() * 2 - 1 }))
  const rumples = Float32Array.from(points, point => {
    let sum = 0, total = 1e-9
    for (const { corner, push } of pushes) {
      const weight = closeness(point, corner, 0.16 / plateCount)
      sum += weight * push
      total += weight
    }
    return sum / total
  })
  const fingertips = grabs.map(({ x, y, radius, target, pull }) => (
    { target, pull, weights: Float32Array.from(points, point => closeness(point, [x * width / 2, y * height / 2], radius * radius)) }))
  const pressing = new Uint8Array(points.length)

  // The closing fist: an ellipsoid that turns from the sheet's own size into the ball.
  const fistAt = (time: number) => {
    const open = track(squeeze, time), radius = track(ballRadius, time)
    return {
      radiusX: radius + (width * 0.92 - radius) * open,
      radiusY: radius + (height * 0.92 - radius) * open,
      radiusZ: radius + (track(ballDepth, time) - radius) * open,
      lift: track(ballLift, time),
    }
  }

  return {
    // Moves every particle on by its speed and by the pull of the hand. `before` gets the places it leaves.
    drive(time: number, stepSeconds: number, speeds: Float32Array, before: Float32Array) {
      const force = (keys: Track) => track(keys, time) * stepSeconds * stepSeconds
      const pull = force(ballPull), rumple = force(rumplePush), curl = force(curlPush), kept = exp(-track(damping, time) * stepSeconds)
      const { radiusZ, lift } = fistAt(time), top = lift + radiusZ * 0.75
      const drawn = fingertips.map(fingertip => ({ ...fingertip, force: force(fingertip.pull) })).filter(fingertip => fingertip.force > 0)
      for (let at = 0, index = 0; at < places.length; at += 3, index++) {
        const x = places[at] ?? 0, y = places[at + 1] ?? 0, z = places[at + 2] ?? 0
        let dx = (speeds[at] ?? 0) * stepSeconds * kept, dy = (speeds[at + 1] ?? 0) * stepSeconds * kept, dz = (speeds[at + 2] ?? 0) * stepSeconds * kept
        dx -= pull * x
        dy -= pull * y
        dz += pull * 0.5 * (lift - z) + rumple * (rumples[index] ?? 0)
        const over = curl * (curls[index] ?? 0)
        if (over > 0) {
          const out = sqrt(x * x + y * y) + 1e-6, rising = z > top ? 0 : 1
          dx -= over * x / out * (1.4 - rising)
          dy -= over * y / out * (1.4 - rising)
          dz += over * rising
        }
        for (const { target, weights, force } of drawn) {
          const share = force * (weights[index] ?? 0)
          dx += share * (target[0] - x)
          dy += share * (target[1] - y)
          dz += share * (target[2] - z)
        }
        const length = lengthOf(dx, dy, dz)
        if (length > maximumMove) {
          const share = maximumMove / length
          dx *= share
          dy *= share
          dz *= share
        }
        before[at] = x
        before[at + 1] = y
        before[at + 2] = z
        places[at] = x + dx
        places[at + 1] = y + dy
        places[at + 2] = z + dz
      }
    },
    pressKnuckles(time: number) {
      for (const { x, y, radius, depth } of knuckles) {
        const middle = track(depth, time), middleX = x * width / 2, middleY = y * height / 2
        if (middle + radius > 0) for (let at = 0; at < places.length; at += 3) {
          const dx = (places[at] ?? 0) - middleX, dy = (places[at + 1] ?? 0) - middleY, z = places[at + 2] ?? 0
          const squared = dx * dx + dy * dy, surface = middle + sqrt(radius * radius - squared)
          if (squared < radius * radius && z < surface && z > middle - radius) places[at + 2] = z + min(surface - z, maximumMove * 0.6)
        }
      }
    },
    // choose: whether every particle looks for the finger that presses it, or stays with the one it has.
    closeFist(time: number, choose: boolean) {
      const { radiusX, radiusY, radiusZ, lift } = fistAt(time), fingers = holds.findLast(({ start }) => time >= start)?.fingers
      if (!fingers) return
      for (let at = 0, index = 0; at < places.length; at += 3, index++) {
        const x = places[at] ?? 0, y = places[at + 1] ?? 0, z = places[at + 2] ?? 0
        const ux = x / radiusX, uy = y / radiusY, uz = (z - lift) / radiusZ, out = lengthOf(ux, uy, uz)
        if (out < 0.74) continue
        let dx = 0, dy = 0, dz = 0
        if (out > 1.1) {
          const share = (1.1 - out) / out
          dx += ux * share * radiusX
          dy += uy * share * radiusY
          dz += uz * share * radiusZ
        }
        // Only the finger that presses deepest counts, so neighbours do not add up.
        const pressed = (finger: number) => ux * (fingers[finger] ?? 0) + uy * (fingers[finger + 1] ?? 0) + uz * (fingers[finger + 2] ?? 0) - (fingers[finger + 3] ?? 0)
        if (choose) {
          let most = -9
          for (let finger = 0; finger < fingers.length; finger += 4) {
            const depth = pressed(finger)
            if (depth > most) { most = depth; pressing[index] = finger }
          }
        }
        const finger = pressing[index] ?? 0, most = pressed(finger)
        if (most > 0) {
          dx -= (fingers[finger] ?? 0) * most * radiusX
          dy -= (fingers[finger + 1] ?? 0) * most * radiusY
          dz -= (fingers[finger + 2] ?? 0) * most * radiusZ
        }
        const length = lengthOf(dx, dy, dz)
        if (length > 0) {
          const share = min(1, maximumMove * fingerGrip / length)
          places[at] = x + dx * share
          places[at + 1] = y + dy * share
          places[at + 2] = z + dz * share
        }
      }
    },
  }
}
