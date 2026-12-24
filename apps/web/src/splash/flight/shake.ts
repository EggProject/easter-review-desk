import { exp, min, sin } from "../geometry/math.ts"
import { shakeStrength } from "../settings.ts"
import type { Flight } from "./flight.ts"

const SHAKE_MS = 620, SHAKE_DECAY_MS = 130, SHAKE_TURN = 0.075

// x and y are shares of the shorter side of the screen.
export interface Shake {
  readonly x: number
  readonly y: number
  readonly scale: number
}

// The hit pushes the screen toward the viewer and along the ball's way, then it rings out. The scale always exceeds the
// shift, so no edge of the screen comes loose.
export function shakeAt({ at, speed, direction: [dx, dy] }: Flight["impact"], milliseconds: number): Shake | undefined {
  const since = milliseconds - at
  if (since <= 0 || since >= SHAKE_MS) return
  const size = shakeStrength * speed * exp(-since / SHAKE_DECAY_MS) * (1 - since / SHAKE_MS) ** 2, turn = SHAKE_TURN * since
  const along = size * sin(turn), across = size * 0.35 * sin(1.37 * turn)
  return { x: dx * along - dy * across, y: dy * along + dx * across, scale: 1 + 2.3 * size * min(1, turn) }
}
