import { element } from "../geometry/element.ts"
import { abs, floor, max, round, sqrt } from "../geometry/math.ts"
import { cross, distance, type Point } from "../geometry/plane.ts"
import type { Random } from "../geometry/random.ts"
import { delaunay, outline, type Triangle } from "../geometry/triangulation.ts"
import { particleCount } from "../settings.ts"
import { createCreasePattern, nearest, sidesOf, type Plate, type Ridge } from "./crease-pattern.ts"

// Particles along every ridge, then a jittered grid in between.
function placeParticles(corners: readonly Point[], ridges: readonly Ridge[], width: number, height: number, spacing: number, random: Random) {
  // The places taken so far are kept in rows as high as the spacing, so only three rows need a look.
  const points = [...corners], guards: Point[] = [], taken: Point[][] = [], rowOf = (point: Point) => floor((point[1] + height) / spacing)
  const take = (point: Point) => { (taken[rowOf(point)] ??= []).push(point) }
  const place = (point: Point, reach: number) => {
    if ([-1, 0, 1].some(row => nearest(taken[rowOf(point) + row] ?? [], point, reach))) return
    points.push(point)
    take(point)
  }
  corners.forEach(take)
  for (const [a, b] of ridges) {
    const parts = max(1, round(distance(a, b) / spacing)), at = (part: number): Point => [a[0] + (b[0] - a[0]) * part / parts, a[1] + (b[1] - a[1]) * part / parts]
    for (let part = 1; part < parts; part++) place(at(part), spacing * 0.5)
    for (let part = 0.5; part < parts; part++) guards.push(at(part))
  }
  // Guards keep the grid off the ridges.
  guards.forEach(take)
  for (let y = -height / 2 + spacing * 0.5, row = 0; y < height / 2 - spacing * 0.4; y += spacing * 0.8, row++) {
    for (let x = -width / 2 + spacing * (row % 2 ? 0.5 : 1); x < width / 2 - spacing * 0.4; x += spacing * 0.92) {
      place([x + (random() - 0.5) * spacing * 0.35, y + (random() - 0.5) * spacing * 0.35], spacing * 0.66)
    }
  }
  return points
}

// Points on one straight line make zero area triangles, which delaunay() leaves out. The neighbour across such a gap has
// a long side with a point in the middle: split it there, so the mesh is closed again.
function closeGaps(triangles: Triangle[], points: readonly Point[], onBorder: (point: Point) => boolean) {
  for (let pass = 0; pass < 8; pass++) {
    const gaps = outline(triangles).filter(([from, to]) => {
      const a = element(points, from), b = element(points, to)
      return !onBorder([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    })
    if (!gaps.length) break
    const ends = new Set(gaps.flatMap(([from, to]) => [from, to])), touched = new Set<Triangle>()
    for (const [from, to, across, triangle] of gaps) {
      if (touched.has(triangle)) continue
      const a = element(points, from), b = element(points, to), dx = b[0] - a[0], dy = b[1] - a[1], squared = dx * dx + dy * dy
      let middle: number | undefined, best = 0.49
      for (const end of ends) {
        const point = element(points, end), px = point[0] - a[0], py = point[1] - a[1], off = abs((px * dx + py * dy) / squared - 0.5)
        if (off < best && abs(px * dy - py * dx) < 1e-3 * squared) { best = off; middle = end }
      }
      if (middle === undefined) continue
      triangle.splice(0, 3, from, middle, across)
      triangles.push([middle, to, across])
      touched.add(triangle)
    }
  }
}

// Rounding in the triangulation rarely covers a spot twice. After the gaps are closed this shows as one triangle with two
// copies on top of its real neighbours, so neither copy is kept.
function withoutCopies(triangles: readonly Triangle[]) {
  const copies = new Map<string, boolean>(), nameOf = (triangle: Triangle) => triangle.toSorted((a, b) => a - b).join()
  for (const triangle of triangles) copies.set(nameOf(triangle), copies.has(nameOf(triangle)))
  return triangles.filter(triangle => !copies.get(nameOf(triangle)))
}

// The smallest plate that holds the middle of the triangle.
function facetOf(triangle: Triangle, points: readonly Point[], tiles: readonly Plate[]) {
  const middle = triangle.map(corner => element(points, corner)).reduce<Point>(([x, y], corner) => [x + corner[0] / 3, y + corner[1] / 3], [0, 0])
  const holding = (plates: readonly Plate[]) => element(plates, plates.findIndex(({ polygon }) => sidesOf(polygon).every(([a, b]) => cross(a, b, middle) > 0)))
  let plate = holding(tiles)
  while (plate.children.length) plate = holding(plate.children)
  return plate
}

// The flat sheet: a fine mesh whose edges follow every ridge along which the paper can crease. The sheet has area 1 and
// lies on z = 0, the viewer is at positive z.
export function buildMesh(aspect: number, random: Random) {
  const spacing = sqrt(1 / (0.866 * particleCount)), width = sqrt(aspect), height = 1 / width
  const onBorder = ([x, y]: Point) => abs(abs(x) - width / 2) < 1e-9 || abs(abs(y) - height / 2) < 1e-9
  const { corners, ridges, plates, tiles } = createCreasePattern(width, height, spacing, onBorder, random)
  const points = placeParticles(corners, ridges, width, height, spacing, random), covering = delaunay(points)
  closeGaps(covering, points, onBorder)
  const triangles = withoutCopies(covering), facets = triangles.map(triangle => facetOf(triangle, points, tiles))
  return { points, triangles, facets, plates, tiles, ridges, spacing, width, height }
}

export type Mesh = ReturnType<typeof buildMesh>
