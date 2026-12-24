import { floor, fround, max, min, sqrt } from "../geometry/math.ts"
import { cross, distance, type Point } from "../geometry/plane.ts"
import { lengthOf, normalOf, type Vector } from "../geometry/space.ts"
import type { CrumpledSheet } from "../paper/crumpled-sheet.ts"

// What the graphics card gets of the sheet: separate triangles, `count` corners in all.
export function createSheetGeometry({ triangles, edgeAcross, positions, shade, creases, facets, points }: CrumpledSheet) {
  const count = triangles.length, particles = points.length / 2, size = 3 * particles, frames = positions.length / size, edges = creases.length / frames
  const restPlaces = new Float32Array(2 * count), distances = new Float32Array(3 * count)
  // Triangles around each particle, for normals that stay smooth inside a facet and break at a fold.
  const around = Array.from({ length: particles }, (): number[] => [])
  const restPlace = (corner: number): Point => {
    const particle = triangles[corner] ?? 0
    return [fround(points[2 * particle] ?? 0), fround(points[2 * particle + 1] ?? 0)]
  }
  for (let first = 0; first < count; first += 3) {
    const a = restPlace(first), b = restPlace(first + 1), c = restPlace(first + 2), area = cross(a, b, c)
    restPlaces.set([...a, ...b, ...c], 2 * first)
    // Every corner is away only from the side across.
    distances.set([area / distance(b, c), 0, 0, 0, area / distance(c, a), 0, 0, 0, area / distance(a, b)], 3 * first)
    for (const particle of triangles.subarray(first, first + 3)) around[particle]?.push(first / 3)
  }

  const places = new Float32Array(size), faceNormals = new Float32Array(count / 3 * 4), own = new Float64Array(9)
  const corners = new Float32Array(count * 3), normals = new Int16Array(count * 4), creased = new Uint8Array(count * 4), shades = new Uint8Array(count * 4)

  // The geometry of a moment between two simulated frames, and the ball around it.
  const at = (moment: number) => {
    const frame = min(frames - 2, floor(moment)), share = moment - frame, squared = share * share, cubed = squared * share
    const between = (list: Uint8Array, stride: number, index: number) =>
      (list[frame * stride + index] ?? 0) * (1 - share) + (list[frame * stride + stride + index] ?? 0) * share
    // Catmull-Rom.
    const from = frame * size, before = max(0, from - size), to = from + size, after = min(frames * size - size, to + size)
    const weightBefore = -0.5 * cubed + squared - 0.5 * share, weightFrom = 1.5 * cubed - 2.5 * squared + 1
    const weightTo = -1.5 * cubed + 2 * squared + 0.5 * share, weightAfter = 0.5 * cubed - 0.5 * squared
    const middle = (axis: number) => {
      let low = 9, high = -9
      for (let index = axis; index < size; index += 3) {
        const place = places[index] = (positions[before + index] ?? 0) * weightBefore + (positions[from + index] ?? 0) * weightFrom
          + (positions[to + index] ?? 0) * weightTo + (positions[after + index] ?? 0) * weightAfter
        if (place < low) low = place
        if (place > high) high = place
      }
      return (low + high) / 2
    }
    const center: Vector = [middle(0), middle(1), middle(2)]
    let radius = 0
    for (let index = 0; index < size; index += 3) {
      radius = max(radius, lengthOf((places[index] ?? 0) - center[0], (places[index + 1] ?? 0) - center[1], (places[index + 2] ?? 0) - center[2]))
    }
    const wear = new Float32Array(particles)
    for (let first = 0; first < count; first += 3) {
      const face = first / 3 * 4, a = triangles[first] ?? 0, b = triangles[first + 1] ?? 0, c = triangles[first + 2] ?? 0
      const length = sqrt(normalOf(places, 3 * a, 3 * b, 3 * c, own)) + 1e-12
      faceNormals[face] = (own[0] ?? 0) / length
      faceNormals[face + 1] = (own[1] ?? 0) / length
      faceNormals[face + 2] = (own[2] ?? 0) / length
      faceNormals[face + 3] = length
      const creaseAt = (corner: number) => between(creases, edges, edgeAcross[corner] ?? 0)
      const creaseA = creaseAt(first), creaseB = creaseAt(first + 1), creaseC = creaseAt(first + 2)
      for (let index = 4 * first; index < 4 * first + 12; index += 4) {
        creased[index] = creaseA
        creased[index + 1] = creaseB
        creased[index + 2] = creaseC
      }
      wear[a] = (wear[a] ?? 0) + (creaseB + creaseC)
      wear[b] = (wear[b] ?? 0) + (creaseA + creaseC)
      wear[c] = (wear[c] ?? 0) + (creaseA + creaseB)
    }
    for (let corner = 0; corner < count; corner++) {
      const particle = triangles[corner] ?? 0, near = around[particle] ?? [], face = floor(corner / 3), facet = facets[face]
      const nx = faceNormals[4 * face] ?? 0, ny = faceNormals[4 * face + 1] ?? 0, nz = faceNormals[4 * face + 2] ?? 0
      let x = 0, y = 0, z = 0
      for (const other of near) {
        const inside = facets[other] === facet, low = inside ? 0.78 : 0.986
        const ox = faceNormals[4 * other] ?? 0, oy = faceNormals[4 * other + 1] ?? 0, oz = faceNormals[4 * other + 2] ?? 0, same = nx * ox + ny * oy + nz * oz
        if (same <= low) continue
        const alike = (same - low) / (inside ? 0.19 : 0.0135), weight = (alike < 1 ? alike * alike * (3 - 2 * alike) : 1) * (faceNormals[4 * other + 3] ?? 0)
        x += ox * weight
        y += oy * weight
        z += oz * weight
      }
      const scale = 32767 / (lengthOf(x, y, z) + 1e-20)
      normals[4 * corner] = x * scale
      normals[4 * corner + 1] = y * scale
      normals[4 * corner + 2] = z * scale
      for (let axis = 0; axis < 3; axis++) corners[3 * corner + axis] = places[3 * particle + axis] ?? 0
      shades[4 * corner] = between(shade, 2 * particles, 2 * particle)
      shades[4 * corner + 1] = between(shade, 2 * particles, 2 * particle + 1)
      shades[4 * corner + 2] = min(255, (wear[particle] ?? 0) / (2 * near.length) * 1.4)
    }
    return { center, radius }
  }
  return { count, restPlaces, distances, corners, normals, creased, shades, at }
}
