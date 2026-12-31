import { element } from "./element.ts"
import { abs, max } from "./math.ts"
import { cross, type Point } from "./plane.ts"

export type Triangle = [number, number, number]
type Side = readonly [from: number, to: number, across: number, triangle: Triangle]

// The sides that only one of the triangles has, with the corner on the other end of that triangle.
export function outline(triangles: readonly Triangle[]): Side[] {
  const sides = new Map<number, Side>()
  for (const triangle of triangles) {
    const [a, b, c] = triangle
    for (const [from, to, across] of [[a, b, c], [b, c, a], [c, a, b]] as const) {
      // The neighbour runs along the same side the other way.
      if (!sides.delete(to * 65536 + from)) sides.set(from * 65536 + to, [from, to, across, triangle])
    }
  }
  return [...sides.values()]
}

// Sweep Delaunay triangulation (Bourke), as counter clockwise triangles.
export function delaunay(points: readonly Point[]): Triangle[] {
  const count = points.length, all: Point[] = [...points, [-3000, -3000], [3000, -3000 * 1.1], [7, 3000]]
  const withCircle = (corners: Triangle) => {
    const a = element(all, corners[0]), b = element(all, corners[1]), c = element(all, corners[2])
    const ax = b[0] - a[0], ay = b[1] - a[1], bx = c[0] - a[0], by = c[1] - a[1]
    const area = 2 * (ax * by - ay * bx), first = ax * ax + ay * ay, second = bx * bx + by * by
    const x = (by * first - ay * second) / area, y = (ax * second - bx * first) / area
    return { corners, x: a[0] + x, y: a[1] + y, squaredRadius: x * x + y * y }
  }
  let open = [withCircle([count, count + 1, count + 2])]
  const done: Triangle[] = []
  const order = points.map((point, index) => ({ point, index })).sort((a, b) => a.point[0] - b.point[0] || a.point[1] - b.point[1])
  for (const { point, index } of order) {
    const hit: Triangle[] = []
    open = open.filter(({ corners, x, y, squaredRadius }) => {
      const dx = point[0] - x, dy = point[1] - y
      if (dx > 0 && dx * dx > squaredRadius) done.push(corners)
      else if (dx * dx + dy * dy - squaredRadius > 1e-12) return true
      else hit.push(corners)
      return false
    })
    for (const [a, b] of outline(hit)) {
      if (abs(cross(element(all, a), element(all, b), point)) > 1e-9) open.push(withCircle([a, b, index]))
    }
  }
  return [...done, ...open.map(({ corners }) => corners)].flatMap(([a, b, c]): Triangle[] => {
    const area = max(a, b, c) < count ? cross(element(all, a), element(all, b), element(all, c)) : 0
    return abs(area) < 1e-7 ? [] : [area > 0 ? [a, b, c] : [a, c, b]]
  })
}
