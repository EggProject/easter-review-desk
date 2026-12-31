import { element } from "../geometry/element.ts"
import { floor, max, min, sqrt } from "../geometry/math.ts"
import { cross } from "../geometry/plane.ts"
import { lengthOf, normalOf } from "../geometry/space.ts"
import { contactSearchReach, neighbourReach, paperThickness } from "../settings.ts"
import { cellAt, createCells } from "./cells.ts"
import type { Folds } from "./folds.ts"
import type { Mesh } from "./mesh.ts"

// Contact is between a particle and a triangle of another layer: the particle stays `gap` away on the side it came from.
// Triangles leave no holes, so the gap can be thin and the ball tight.
// before: the places at the start of the step.
export function createContacts(places: Float32Array, before: Float32Array, speeds: Float32Array, corners: Int32Array, { points, triangles, spacing }: Mesh, folds: Folds) {
  const count = triangles.length, fullGap = spacing * paperThickness, { heads, next } = createCells(count)
  // Pairs are [particle, triangle, side, ...], in the order of the particles.
  let gap = fullGap, pairs = new Int32Array(1 << 18), old = pairs.slice(), filled = 0
  const middles = new Float32Array(3 * count), torn = new Uint8Array(places.length)
  const restMiddles = new Float32Array(2 * count), leastArea = new Float32Array(count)
  triangles.forEach((triangle, index) => {
    const a = element(points, triangle[0]), b = element(points, triangle[1]), c = element(points, triangle[2])
    // A squashed triangle has no usable direction, so it takes no part in contacts until its sides recover.
    leastArea[index] = 0.12 * cross(a, b, c) ** 2
    for (const [x, y] of [a, b, c]) {
      restMiddles[2 * index] = (restMiddles[2 * index] ?? 0) + x / 3
      restMiddles[2 * index + 1] = (restMiddles[2 * index + 1] ?? 0) + y / 3
    }
  })
  // The triangle at hand, see normalOf().
  const own = new Float64Array(9)
  // Triple product with its normal: how much of the triangle a point covers.
  const triple = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) =>
    (ay * bz - az * by) * (own[0] ?? 0) + (az * bx - ax * bz) * (own[1] ?? 0) + (ax * by - ay * bx) * (own[2] ?? 0)

  return {
    // steps: how many steps the pairs have to last.
    search(steps: number, stepSeconds: number) {
      // Layers that lock into each other would pull ever harder. Where the paper is stretched beyond what it can bear, the
      // sides are read afresh, so the knot lets go.
      folds.markTorn(torn)
      const cellSize = spacing * contactSearchReach, inverse = 1 / cellSize
      let lowX = 9, lowY = 9, lowZ = 9
      for (let at = 0; at < 3 * count; at += 3) {
        const a = corners[at] ?? 0, b = corners[at + 1] ?? 0, c = corners[at + 2] ?? 0
        const x = ((places[a] ?? 0) + (places[b] ?? 0) + (places[c] ?? 0)) / 3
        const y = ((places[a + 1] ?? 0) + (places[b + 1] ?? 0) + (places[c + 1] ?? 0)) / 3
        const z = ((places[a + 2] ?? 0) + (places[b + 2] ?? 0) + (places[c + 2] ?? 0)) / 3
        middles[at] = x; middles[at + 1] = y; middles[at + 2] = z
        lowX = min(lowX, x); lowY = min(lowY, y); lowZ = min(lowZ, z)
      }
      heads.fill(-1)
      for (let index = count; index--;) {
        const cell = cellAt(floor(((middles[3 * index + 2] ?? 0) - lowZ) * inverse), floor(((middles[3 * index + 1] ?? 0) - lowY) * inverse), floor(((middles[3 * index] ?? 0) - lowX) * inverse))
        next[index] = heads[cell] ?? 0
        heads[cell] = index
      }
      // Ends the list for the lookups below.
      pairs[filled] = places.length
      const now = old
      old = pairs
      pairs = now
      filled = 0
      const known = old, thin = gap, limit = cellSize * cellSize, near = (spacing * neighbourReach) ** 2
      const forget = (spacing * 0.6) ** 2, ahead = stepSeconds * steps * 1.5, slack = spacing * 0.2
      for (let particle = 0, first = 0; particle < places.length; particle += 3) {
        while ((known[first] ?? particle) < particle) first += 3
        const x = places[particle] ?? 0, y = places[particle + 1] ?? 0, z = places[particle + 2] ?? 0, point = element(points, particle / 3)
        const vx = speeds[particle] ?? 0, vy = speeds[particle + 1] ?? 0, vz = speeds[particle + 2] ?? 0
        const cellX = floor((x - lowX) * inverse), cellY = floor((y - lowY) * inverse), cellZ = floor((z - lowZ) * inverse)
        for (let dz = -1; dz < 2; dz++) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
          for (let index = heads[cellAt(cellZ + dz, cellY + dy, cellX + dx)] ?? -1; index >= 0; index = next[index] ?? -1) {
            const ex = x - (middles[3 * index] ?? 0), ey = y - (middles[3 * index + 1] ?? 0), ez = z - (middles[3 * index + 2] ?? 0)
            if (ex * ex + ey * ey + ez * ez > limit) continue
            const rx = point[0] - (restMiddles[2 * index] ?? 0), ry = point[1] - (restMiddles[2 * index + 1] ?? 0)
            if (rx * rx + ry * ry < near) continue
            const a = corners[3 * index] ?? 0, b = corners[3 * index + 1] ?? 0, c = corners[3 * index + 2] ?? 0, area = normalOf(places, a, b, c, own)
            if (area < (leastArea[index] ?? 0)) continue
            const height = ex * (own[0] ?? 0) + ey * (own[1] ?? 0) + ez * (own[2] ?? 0)
            // Pairs that cannot meet before the next search are left out.
            const travel = lengthOf(vx - (speeds[a] ?? 0), vy - (speeds[a + 1] ?? 0), vz - (speeds[a + 2] ?? 0)) * ahead + slack, room = thin + travel
            if (height * height > room * room * area) continue
            const wx = x - (places[a] ?? 0), wy = y - (places[a + 1] ?? 0), wz = z - (places[a + 2] ?? 0), margin = travel / spacing
            const shareB = triple(wx, wy, wz, own[6] ?? 0, own[7] ?? 0, own[8] ?? 0) / area, shareC = triple(own[3] ?? 0, own[4] ?? 0, own[5] ?? 0, wx, wy, wz) / area
            if (shareB < -margin || shareC < -margin || shareB + shareC > 1 + margin) continue
            let side = height < 0 ? -1 : 1
            // Above the triangle the pair remembers its side, so a particle that slipped through is pushed back, unless it is
            // so far behind that the push would tear the layers.
            if (shareB > -0.1 && shareC > -0.1 && shareB + shareC < 1.1 && height * height < forget * area && !(torn[particle] || torn[a] || torn[b] || torn[c])) {
              for (let pair = first; known[pair] === particle; pair += 3) if (known[pair + 1] === index) side = known[pair + 2] ?? 0
            }
            now[filled++] = particle; now[filled++] = index; now[filled++] = side
          }
        }
      }
    },
    push() {
      const list = pairs, thin = gap, end = filled
      for (let pair = 0; pair < end; pair += 3) {
        const particle = list[pair] ?? 0, index = list[pair + 1] ?? 0, side = list[pair + 2] ?? 0
        const a = corners[3 * index] ?? 0, b = corners[3 * index + 1] ?? 0, c = corners[3 * index + 2] ?? 0, area = normalOf(places, a, b, c, own)
        if (area < (leastArea[index] ?? 0)) continue
        const wx = (places[particle] ?? 0) - (places[a] ?? 0), wy = (places[particle + 1] ?? 0) - (places[a + 1] ?? 0), wz = (places[particle + 2] ?? 0) - (places[a + 2] ?? 0)
        const raised = (wx * (own[0] ?? 0) + wy * (own[1] ?? 0) + wz * (own[2] ?? 0)) * side
        if (raised > 0 && raised * raised >= thin * thin * area) continue
        const shareB = triple(wx, wy, wz, own[6] ?? 0, own[7] ?? 0, own[8] ?? 0) / area, shareC = triple(own[3] ?? 0, own[4] ?? 0, own[5] ?? 0, wx, wy, wz) / area
        const shareA = 1 - shareB - shareC
        if (shareB < -0.05 || shareB > 1.05 || shareC < -0.05 || shareB + shareC > 1.05) continue
        const length = sqrt(area), push = min(thin - raised / length, spacing * 0.5) * 0.8 / (1 + shareA * shareA + shareB * shareB + shareC * shareC)
        for (let axis = 0; axis < 3; axis++) {
          const moved = (at: number) => (places[at + axis] ?? 0) - (before[at + axis] ?? 0)
          // Friction: remove part of the relative motion of the pair within the step.
          const slip = moved(particle) - shareA * moved(a) - shareB * moved(b) - shareC * moved(c)
          const move = (own[axis] ?? 0) * (side / length) * push - slip * 0.15
          // In a long triangle the particle may be one of the corners, so every place is read again.
          places[particle + axis] = (places[particle + axis] ?? 0) + move
          places[a + axis] = (places[a + axis] ?? 0) - shareA * move
          places[b + axis] = (places[b + axis] ?? 0) - shareB * move
          places[c + axis] = (places[c + axis] ?? 0) - shareC * move
        }
      }
    },
    // A jammed ball stretches the paper. Thinner contact then lets the layers settle instead of fighting.
    yieldTo(strain: number) { gap = strain > 0.034 ? max(fullGap * 0.5, gap * 0.92) : min(fullGap, gap * 1.02) },
  }
}
