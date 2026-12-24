import { element } from "../geometry/element.ts"
import { abs, floor, fround, max, min, sqrt } from "../geometry/math.ts"
import { cross, distance } from "../geometry/plane.ts"
import type { Random } from "../geometry/random.ts"
import { lengthOf } from "../geometry/space.ts"
import { creaseFlow, creaseStiffness, creaseYield, foldLimit, paperStiffness, paperYield } from "../settings.ts"
import type { Plate } from "./crease-pattern.ts"
import type { Mesh } from "./mesh.ts"

const upward = (plate?: Plate): Plate[] => plate ? [plate, ...upward(plate.parent)] : []

// The edges of the mesh. Each keeps its length and is a hinge between its two triangles, which can crease for good.
// places: the flat [x, y, z, ...] list of the particles. corners: for every corner of every triangle, the place of its x.
export function createFolds(places: Float32Array, corners: Int32Array, { points, facets, plates, ridges }: Mesh, random: Random) {
  // Both ends, then the index in `corners` of the corner across, for each of its triangles.
  const found = new Map<number, [from: number, to: number, one: number, two?: number]>()
  corners.forEach((from, index) => {
    const first = index - index % 3, to = corners[first + (index + 1) % 3] ?? 0, across = first + (index + 2) % 3
    const key = min(from, to) * places.length + max(from, to), known = found.get(key)
    if (known) known[3] = across
    else found.set(key, [from, to, across])
  })
  // Shuffled, so the solver prefers no direction.
  const edges = [...found.values()], count = edges.length
  for (let index = count - 1; index > 0; index--) {
    const other = floor(random() * (index + 1)), edge = element(edges, index)
    edges[index] = element(edges, other)
    edges[other] = edge
  }

  const numbers = () => new Float32Array(count)
  const ends = new Int32Array(4 * count).fill(-1), edgeAcross = new Int32Array(corners.length).fill(-1), restLength = numbers()
  // The hinge point divides the edge by `alongShare`, and the line between the corners across by `acrossShare`.
  const alongShare = numbers(), acrossShare = numbers(), arm = numbers(), scale = numbers()
  const stiffness = numbers(), yieldAt = numbers(), restFold = numbers(), wear = numbers(), work = numbers()
  // Some ridges give way at once, others resist and spring back.
  const crease = (index: number, grade: number) => {
    stiffness[index] = creaseStiffness * (0.4 + 3 * grade * grade)
    yieldAt[index] = creaseYield * (0.5 + grade)
  }
  // Every plate breaks along the hinges between its children.
  const breaks = new Map(plates.map((plate): [Plate, { grade: number, hinges: number[] }] => [plate, { grade: random(), hinges: [] }]))
  edges.forEach(([from, to, one, two], index) => {
    const cornerAt = (across: number) => corners[across] ?? 0
    const across = [one, two].filter(corner => corner !== undefined)
    for (const corner of across) edgeAcross[corner] = index
    ends.set([from, to, ...across.map(cornerAt)], 4 * index)
    // The solver reads these back in single precision.
    const a = element(points, from / 3), b = element(points, to / 3), rest = restLength[index] = fround(distance(a, b))
    if (two === undefined) return
    const c = element(points, cornerAt(one) / 3), d = element(points, cornerAt(two) / 3)
    const height = abs(cross(a, b, c)) / rest, other = abs(cross(a, b, d)) / rest
    const share = acrossShare[index] = fround(other / (height + other))
    const x = c[0] * share + d[0] * (1 - share), y = c[1] * share + d[1] * (1 - share)
    const along = alongShare[index] = fround(1 - ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (rest * rest))
    arm[index] = height * other / (height + other)
    scale[index] = 1 / (along ** 2 + (1 - along) ** 2 + share ** 2 + (1 - share) ** 2)
    // Until its plate breaks, a ridge is as stiff as the paper around it.
    stiffness[index] = paperStiffness
    yieldAt[index] = paperYield
    const first = element(facets, floor(one / 3)), second = element(facets, floor(two / 3))
    if (first === second) return
    // The plate that breaks along this ridge. Two tiles have none in common.
    const others = upward(second), plate = upward(first).find(candidate => others.includes(candidate))
    if (plate) breaks.get(plate)?.hinges.push(index)
    else crease(index, 0.3 * random())
  })

  const shift = (at: number, dx: number, dy: number, dz: number, share: number) => {
    places[at] = (places[at] ?? 0) + dx * share
    places[at + 1] = (places[at + 1] ?? 0) + dy * share
    places[at + 2] = (places[at + 2] ?? 0) + dz * share
  }
  // Moves two particles by a share of what their distance differs from `length`. With `slack` 0 it only pulls.
  const hold = (a: number, b: number, length: number, share: number, slack: number) => {
    const dx = (places[b] ?? 0) - (places[a] ?? 0), dy = (places[b + 1] ?? 0) - (places[a + 1] ?? 0), dz = (places[b + 2] ?? 0) - (places[a + 2] ?? 0)
    const now = lengthOf(dx, dy, dz) + slack
    if (!slack && now <= length) return
    const pull = share * (now - length) / now, px = dx * pull, py = dy * pull, pz = dz * pull
    shift(a, px, py, pz, 1)
    shift(b, px, py, pz, -1)
  }
  // Long constraints across a facet stop the sheet from stretching at large scale.
  const strings = ridges.map(([a, b]) => [3 * points.indexOf(a), 3 * points.indexOf(b), distance(a, b)] as const)
  // The squared length of an edge now.
  const squaredLength = (index: number) => {
    const a = ends[4 * index] ?? 0, b = ends[4 * index + 1] ?? 0
    const dx = (places[b] ?? 0) - (places[a] ?? 0), dy = (places[b + 1] ?? 0) - (places[a + 1] ?? 0), dz = (places[b + 2] ?? 0) - (places[a + 2] ?? 0)
    return dx * dx + dy * dy + dz * dz
  }

  return {
    count, edgeAcross,
    breakAlong(plate: Plate) {
      const { grade, hinges } = breaks.get(plate) ?? { grade: 0, hinges: [] }
      for (const index of hinges) crease(index, grade)
    },
    pullStrings() { for (const [a, b, length] of strings) hold(a, b, length, 0.4, 0) },
    keepLengths() {
      for (let index = 0; index < count; index++) hold(ends[4 * index] ?? 0, ends[4 * index + 1] ?? 0, restLength[index] ?? 0, 0.5, 1e-9)
    },
    bend() {
      for (let index = 0; index < count; index++) {
        const a = ends[4 * index] ?? 0, b = ends[4 * index + 1] ?? 0, c = ends[4 * index + 2] ?? 0, d = ends[4 * index + 3] ?? 0
        if (d < 0) continue
        const shareA = alongShare[index] ?? 0, shareB = 1 - shareA, shareC = acrossShare[index] ?? 0, shareD = 1 - shareC
        const ax = places[a] ?? 0, ay = places[a + 1] ?? 0, az = places[a + 2] ?? 0, bx = places[b] ?? 0, by = places[b + 1] ?? 0, bz = places[b + 2] ?? 0
        const cx = places[c] ?? 0, cy = places[c + 1] ?? 0, cz = places[c + 2] ?? 0, dx = places[d] ?? 0, dy = places[d + 1] ?? 0, dz = places[d + 2] ?? 0
        const hx = shareA * ax + shareB * bx - shareC * cx - shareD * dx, hy = shareA * ay + shareB * by - shareC * cy - shareD * dy
        const hz = shareA * az + shareB * bz - shareC * cz - shareD * dz, length = lengthOf(hx, hy, hz)
        if (length < 1e-7) continue
        // Sum of both triangle normals decides the sign of the fold. (b-a) x (c-a) + (d-a) x (b-a) = (b-a) x (c-d)
        const ex = bx - ax, ey = by - ay, ez = bz - az, fx = cx - dx, fy = cy - dy, fz = cz - dz
        const signed = hx * (ey * fz - ez * fy) + hy * (ez * fx - ex * fz) + hz * (ex * fy - ey * fx) < 0 ? -length : length
        const lever = arm[index] ?? 0, error = signed / lever - (restFold[index] ?? 0), limit = yieldAt[index] ?? 0
        const over = (error > limit ? error - limit : error < -limit ? error + limit : 0) * creaseFlow
        const fold = restFold[index] = fround((restFold[index] ?? 0) + over)
        work[index] = (work[index] ?? 0) + abs(over)
        const worn = wear[index] = max(wear[index] ?? 0, abs(fold))
        // A creased hinge loses most of its stiffness, which localises folds into sharp lines.
        const give = scale[index] ?? 0
        let push = (stiffness[index] ?? 0) / (1 + 3 * worn) * give * (signed - fold * lever) / signed
        // Folded double is 2. Stopping a little earlier keeps the two sides of a ridge from meeting.
        const most = foldLimit * lever
        if (length > most) push = max(push, give * (1 - most / length))
        if (!(abs(push) < 4)) continue
        const px = hx * push, py = hy * push, pz = hz * push
        shift(a, px, py, pz, -shareA)
        shift(b, px, py, pz, -shareB)
        shift(c, px, py, pz, shareC)
        shift(d, px, py, pz, shareD)
      }
    },
    // Marks the particles at the ends of every edge that is stretched beyond what paper can bear.
    markTorn(torn: Uint8Array) {
      torn.fill(0)
      for (let index = 0; index < count; index++) {
        const rest = restLength[index] ?? 0
        if (squaredLength(index) > 1.7 * rest * rest) torn[ends[4 * index] ?? 0] = torn[ends[4 * index + 1] ?? 0] = 1
      }
    },
    // The average share by which an edge is longer or shorter than at rest.
    strain() {
      let sum = 0
      for (let index = 0; index < count; index++) sum += abs(sqrt(squaredLength(index)) / (restLength[index] ?? 0) - 1)
      return sum / count
    },
    // How visible the crease of every edge is, 0 to 255.
    creases: () => Uint8Array.from(wear, (worn, index) => min(255, worn * 90 + (work[index] ?? 0) * 45)),
  }
}
export type Folds = ReturnType<typeof createFolds>
