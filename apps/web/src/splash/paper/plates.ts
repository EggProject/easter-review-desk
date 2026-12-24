import { element } from "../geometry/element.ts"
import { max, min, sqrt } from "../geometry/math.ts"
import type { Random } from "../geometry/random.ts"
import { lengthOf } from "../geometry/space.ts"
import { outline, type Triangle } from "../geometry/triangulation.ts"
import { plateRestSteps } from "../settings.ts"
import type { Plate } from "./crease-pattern.ts"
import type { Folds } from "./folds.ts"
import type { Mesh } from "./mesh.ts"

// Paper does not drape: every unbroken plate is pulled back to its plane. A plate that is bent too far breaks into two
// along its ridge, so each squeeze divides the facets further.
export function createPlates(places: Float32Array, { triangles, facets, plates, tiles }: Mesh, folds: Folds, random: Random) {
  const covering = new Map(plates.map((plate): [Plate, Triangle[]] => [plate, []]))
  facets.forEach((facet, index) => {
    for (let plate: Plate | undefined = facet; plate; plate = plate.parent) covering.get(plate)?.push(element(triangles, index))
  })
  // The border gives the direction of the surface.
  const bodies = new Map([...covering].map(([plate, own]) => [plate, {
    toughness: 0.6 + 0.9 * random(),
    members: Int32Array.from(new Set(own.flat()), particle => 3 * particle),
    border: Int32Array.from(outline(own).flatMap(([from, to]) => [from, to]), particle => 3 * particle),
    load: 0,
    rest: 0,
  }]))
  const whole = new Set<Plate>()
  const start = (plate: Plate, rest: () => number) => {
    const body = bodies.get(plate)
    if (!body?.members.length) return
    body.rest = rest()
    whole.add(plate)
  }
  for (const tile of tiles) start(tile, () => 0)

  // breakBend: the bend that breaks a plate, relative to its size.
  return (breakBend: number, stiffness: number) => {
    for (const plate of whole) {
      const body = bodies.get(plate)
      if (!body) continue
      const { members, border, toughness } = body, { area, children } = plate
      let mx = 0, my = 0, mz = 0, nx = 0, ny = 0, nz = 0, sum = 0
      for (const at of members) { mx += places[at] ?? 0; my += places[at + 1] ?? 0; mz += places[at + 2] ?? 0 }
      mx /= members.length; my /= members.length; mz /= members.length
      for (let index = 0; index < border.length; index += 2) {
        const a = border[index] ?? 0, b = border[index + 1] ?? 0
        const ax = (places[a] ?? 0) - mx, ay = (places[a + 1] ?? 0) - my, az = (places[a + 2] ?? 0) - mz
        const bx = (places[b] ?? 0) - mx, by = (places[b + 1] ?? 0) - my, bz = (places[b + 2] ?? 0) - mz
        nx += ay * bz - az * by; ny += az * bx - ax * bz; nz += ax * by - ay * bx
      }
      const length = lengthOf(nx, ny, nz) + 1e-12
      nx /= length; ny /= length; nz /= length
      // A plate that is folded double has no plane to return to. The length is twice the area when flat.
      const back = stiffness * max(0, min(1, (length / area - 1.6) * 3))
      for (const at of members) {
        const x = places[at] ?? 0, y = places[at + 1] ?? 0, z = places[at + 2] ?? 0, away = (x - mx) * nx + (y - my) * ny + (z - mz) * nz
        sum += away * away
        places[at] = x + nx * (-away * back)
        places[at + 1] = y + ny * (-away * back)
        places[at + 2] = z + nz * (-away * back)
      }
      body.load += (sqrt(sum / members.length / area) - body.load) * 0.25
      if (children.length && --body.rest < 0 && body.load > breakBend * toughness) {
        folds.breakAlong(plate)
        whole.delete(plate)
        // A new ridge gets time to fold before the halves break again, so the sheet forms long ridges first.
        for (const child of children) start(child, () => plateRestSteps * (0.5 + random()))
      }
    }
  }
}
