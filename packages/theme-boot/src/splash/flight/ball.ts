import { floor, hypot } from "../geometry/math.ts"
import type { Vector } from "../geometry/space.ts"

// The crumpled paper at the end of the simulation.
export interface Ball {
  readonly center: Vector
  readonly radius: number
}

// places: the flat [x, y, z, ...] list of the particles. A few corners stick out of the radius.
export function measureBall(places: Float32Array): Ball {
  const count = places.length / 3, reach = new Float64Array(count)
  let x = 0, y = 0, z = 0
  for (let at = 0; at < places.length; at += 3) {
    x += (places[at] ?? 0) / count
    y += (places[at + 1] ?? 0) / count
    z += (places[at + 2] ?? 0) / count
  }
  for (let at = 0; at < places.length; at += 3) reach[at / 3] = hypot((places[at] ?? 0) - x, (places[at + 1] ?? 0) - y, (places[at + 2] ?? 0) - z)
  return { center: [x, y, z], radius: reach.sort()[floor(count * 0.97)] ?? 0 }
}
