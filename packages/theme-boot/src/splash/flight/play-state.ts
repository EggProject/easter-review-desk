import { CAMERA_DISTANCE } from "../geometry/camera.ts"
import { max } from "../geometry/math.ts"
import type { Vector } from "../geometry/space.ts"
import { remap, smooth } from "../geometry/track.ts"
import { floorShadow, lightFadeMs, playedFrames, releaseMs, vanishSeconds, wallShadow } from "../settings.ts"
import type { Ball } from "./ball.ts"
import { bodyMatrix } from "./body.ts"
import { flightAt, type Flight } from "./flight.ts"
import { shakeAt, type Shake } from "./shake.ts"

// The shadow on a plane: [x, y, z, distance]. zoom and flat fit it to the way the viewer sees that plane.
export interface Shadow {
  readonly plane: readonly [x: number, y: number, z: number, distance: number]
  readonly toLight: Vector
  readonly zoom: number
  readonly flat: number
  readonly strength: number
  readonly softness: number
}
// Everything that is drawn at one moment. frame: the simulated frame, a fraction between two of them. lit: from the plain
// print, 0, to paper in light, 1. body: a column major 4x4 matrix. press: the plane that holds back the paper.
export interface PlayState {
  readonly frame: number
  readonly lit: number
  readonly body: readonly number[]
  readonly press: readonly number[]
  readonly shadows: readonly Shadow[]
  readonly shake: Shake | undefined
}

export function playState(flight: Flight, ball: Ball, milliseconds: number): PlayState {
  const flown = milliseconds - releaseMs, { position, turned, axis, squash, press } = flightAt(flight, flown), z = position[2]
  const size = max(0.001, smooth(0, vanishSeconds, (flight.duration - flown) / 1000))
  // The page takes the shadow while the ball is in front of it, the floor takes it over behind.
  const infront = smooth(-0.25, 0.1, z)
  return {
    frame: remap(playedFrames, milliseconds), lit: smooth(0, lightFadeMs, milliseconds), press, shake: shakeAt(flight.impact, flown),
    body: bodyMatrix(ball.center, turned, axis, squash, size, position),
    shadows: [
      {
        plane: [0, 0, 1, -0.03], toLight: [-0.42, 0.62, 1], zoom: 1, flat: 1,
        strength: wallShadow.strength * smooth(0, 500, milliseconds) * infront * (1 - 0.5 * smooth(0.3, 0.6, z)), softness: wallShadow.softness,
      },
      {
        plane: [0, 1, 0, flight.floor], toLight: [-0.12, 1, 0.1], zoom: CAMERA_DISTANCE / (CAMERA_DISTANCE - z), flat: 0.35,
        strength: floorShadow.strength * (1 - infront) * size, softness: floorShadow.softness,
      },
    ],
  }
}
