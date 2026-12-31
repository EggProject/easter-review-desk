import { element } from "../geometry/element.ts"
import { abs, exp, floor, max, min, sqrt } from "../geometry/math.ts"
import { cross, distance, type Point } from "../geometry/plane.ts"
import type { Random } from "../geometry/random.ts"
import { facetCount, plateCount } from "../settings.ts"

export type Ridge = readonly [Point, Point]

// A flat piece of the sheet. It stays flat until the load breaks it into its children along its next ridge.
export interface Plate {
  readonly id: number
  readonly polygon: readonly Point[]
  readonly parent: Plate | undefined
  readonly area: number
  children: readonly Plate[]
}
// An end of a new ridge: a corner of the polygon, or a point on the side that starts at `side`.
interface RidgeEnd {
  readonly point: Point
  readonly side?: Point
}

export const sidesOf = (ring: readonly Point[]) => ring.map((from, index): Ridge => [from, element(ring, (index + 1) % ring.length)])
const areaOf = (ring: readonly Point[]) => sidesOf(ring).reduce((sum, [a, b]) => sum + (a[0] * b[1] - b[0] * a[1]), 0) / 2
export const nearest = (points: readonly Point[], place: Point, reach: number) =>
  points.find(point => abs(place[0] - point[0]) < reach && distance(place, point) < reach)

// The crease pattern is a tree. Large convex plates tile the sheet, and every plate is cut again and again by straight
// ridges. A ridge often starts at a corner, so several of them meet at one sharp point, like at a developable cone.
export function createCreasePattern(width: number, height: number, spacing: number, onBorder: (point: Point) => boolean, random: Random) {
  const sheet: Point[] = [[-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2], [-width / 2, height / 2]]
  const corners = [...sheet], ridges: Ridge[] = [], plates: Plate[] = []
  const mergeCorner = (point: Point) => {
    const known = nearest(corners, point, spacing * 0.7)
    if (!known) corners.push(point)
    return known ?? point
  }
  const addRidge = (a: Point, b: Point) => { if (!ridges.some(ridge => ridge.includes(a) && ridge.includes(b))) ridges.push([a, b]) }
  const addPlate = (polygon: readonly Point[], parent?: Plate) => {
    const plate: Plate = { id: plates.length, polygon, parent, area: areaOf(polygon), children: [] }
    plates.push(plate)
    return plate
  }
  const pickEnd = (polygon: readonly Point[]): RidgeEnd | undefined => {
    const index = floor(random() * polygon.length), a = element(polygon, index), b = element(polygon, (index + 1) % polygon.length)
    if (random() < 0.45) return { point: a }
    const share = 0.2 + 0.6 * random(), point: Point = [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
    const known = nearest(corners, point, spacing * 1.1)
    if (!known) return { side: a, point }
    if (polygon.includes(known)) return { point: known }
    if (abs(cross(a, b, known)) < 1e-9) return { side: a, point: known }
  }
  const split = (plate: Plate) => {
    const { polygon, area } = plate
    if (area < 1.45 / facetCount * exp(1.3 * (random() + random() - 1))) return
    let best: { ridge: Ridge, halves: Point[][] } | undefined, bestScore = Infinity
    for (let tries = 0; tries < (best ? 14 : 200); tries++) {
      const from = pickEnd(polygon), to = pickEnd(polygon)
      if (!from || !to || from.side && from.side === to.side) continue
      const ridge: Ridge = [from.point, to.point], length = distance(...ridge)
      // Both halves must stay sizeable, and no corner may end up almost on the new ridge.
      if (length < spacing * 1.6 || polygon.some(corner => {
        const away = abs(cross(...ridge, corner) / length)
        return away > 1e-9 && away < spacing * 0.35
      })) continue
      const ring = polygon.flatMap(corner => [corner, ...[from, to].filter(end => end.side === corner).map(end => end.point)])
      const first = ring.indexOf(from.point), second = ring.indexOf(to.point), low = min(first, second), high = max(first, second)
      const halves = [[...ring.slice(high), ...ring.slice(0, low + 1)], ring.slice(low, high + 1)]
      if (halves.some(half => areaOf(half) < area * 0.2)) continue
      const score = length * (0.6 + random())
      if (score < bestScore) { bestScore = score; best = { ridge, halves } }
    }
    if (!best) return
    for (const end of best.ridge) if (!corners.includes(end)) corners.push(end)
    addRidge(...best.ridge)
    plate.children = best.halves.map(half => addPlate(half, plate))
    plate.children.forEach(split)
  }

  const sites: Point[] = [], apart = sqrt(1 / plateCount)
  for (let tries = 0; tries < 4000 && sites.length < plateCount; tries++) {
    const site: Point = [(random() - 0.5) * width, (random() - 0.5) * height], reach = apart * (0.45 + 0.5 * random())
    if (sites.every(other => distance(other, site) > reach)) sites.push(site)
  }
  // The part of the sheet that is nearer to a site than to any other.
  const outlines = sites.map(site => sites.filter(other => other !== site).reduce((polygon, [ox, oy]) => {
    const [sx, sy] = site, beyond = ([x, y]: Point) => (ox - sx) * x + (oy - sy) * y - (ox * ox + oy * oy - sx * sx - sy * sy) / 2
    return sidesOf(polygon).flatMap(([a, b]): Point[] => {
      const before = beyond(a), after = beyond(b), kept: Point[] = before > 0 ? [] : [a]
      return before * after < 0 ? [...kept, [a[0] + (b[0] - a[0]) * before / (before - after), a[1] + (b[1] - a[1]) * before / (before - after)]] : kept
    })
  }, sheet))
  // Points on the border come first. An inner corner may merge into one of them, but the border itself stays straight.
  outlines.flat().filter(onBorder).forEach(mergeCorner)
  const tiles = outlines.map(polygon => {
    const ring = polygon.map(mergeCorner).filter((corner, index, all) => corner !== all[(index + 1) % all.length])
    for (const side of sidesOf(ring)) addRidge(...side)
    return addPlate(ring)
  })
  tiles.forEach(split)
  return { corners, ridges, plates, tiles }
}
