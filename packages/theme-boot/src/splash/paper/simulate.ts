import { min, sqrt } from "../geometry/math.ts"
import { seededRandom } from "../geometry/random.ts"
import { track } from "../geometry/track.ts"
import { backWall, contactSearchInterval, frameCount, maximumStep, plateBreakBend, plateStiffness, seed, stepsPerFrame } from "../settings.ts"
import { createContacts } from "./contacts.ts"
import type { CrumpledSheet } from "./crumpled-sheet.ts"
import { createFolds } from "./folds.ts"
import { createHand } from "./hand.ts"
import { buildMesh } from "./mesh.ts"
import { createOcclusion } from "./occlusion.ts"
import { createPlates } from "./plates.ts"

const FRAMES_PER_SECOND = 60, FRAMES_PER_SHADE = 8

// Occlusion is measured on every eighth frame and blended in between.
function blendShade(shade: Uint8Array, size: number) {
  for (let frame = 1; frame < frameCount - 1; frame++) {
    const before = frame - frame % FRAMES_PER_SHADE, after = min(before + FRAMES_PER_SHADE, frameCount - 1), share = (frame - before) / (after - before)
    if (share > 0) for (let face = 0; face < size; face++) {
      shade[frame * size + face] = (shade[before * size + face] ?? 0) * (1 - share) + (shade[after * size + face] ?? 0) * share
    }
  }
}

// A light temporal filter removes solver jitter that slow motion would reveal.
function smoothPositions(positions: Float32Array, size: number) {
  for (let pass = 0; pass < 2; pass++) {
    const before = positions.slice(0, size)
    for (let at = size; at < positions.length - size; at++) {
      const own = positions[at] ?? 0
      positions[at] = 0.25 * (before[at % size] ?? 0) + 0.5 * own + 0.25 * (positions[at + size] ?? 0)
      before[at % size] = own
    }
  }
}

// Crumples a sheet with this ratio of width to height. The same ratio always gives the same result.
export function simulate(aspect: number): CrumpledSheet {
  const random = seededRandom(seed), mesh = buildMesh(aspect, random), { points, triangles, facets, spacing, width, height } = mesh
  const size = 3 * points.length, stepSeconds = 1 / FRAMES_PER_SECOND / stepsPerFrame, maximumMove = spacing * maximumStep
  // A particle goes by the place of its x in the flat [x, y, z, ...] lists, a triangle by the place of its first corner here.
  const corners = Int32Array.from(triangles.flat(), particle => 3 * particle)
  const places = new Float32Array(size), before = new Float32Array(size), speeds = new Float32Array(size)
  points.forEach(([x, y], index) => { places.set([x, y], 3 * index) })
  const folds = createFolds(places, corners, mesh, random), bendPlates = createPlates(places, mesh, folds, random)
  const hand = createHand(places, mesh, maximumMove, random), contacts = createContacts(places, before, speeds, corners, mesh, folds)
  const measureShade = createOcclusion(places, corners, spacing)

  const positions = new Float32Array(frameCount * size), shade = new Uint8Array(frameCount * 2 * points.length).fill(255)
  const creases = new Uint8Array(frameCount * folds.count)
  let untilSearch = 0
  positions.set(places)
  for (let frame = 1; frame < frameCount; frame++) {
    for (let step = 0; step < stepsPerFrame; step++) {
      const time = (frame - 1 + (step + 1) / stepsPerFrame) / FRAMES_PER_SECOND, stiffness = track(plateStiffness, time)
      hand.drive(time, stepSeconds, speeds, before)
      if (time > 0.25 && --untilSearch <= 0) {
        // A slow lump needs a new search of its contacts only half as often.
        const sum = speeds.reduce((total, speed) => total + speed * speed, 0)
        untilSearch = contactSearchInterval * (sqrt(sum / points.length) * stepSeconds * contactSearchInterval < spacing * 0.25 ? 2 : 1)
        contacts.search(untilSearch, stepSeconds)
      }
      hand.pressKnuckles(time)
      folds.pullStrings()
      folds.keepLengths()
      folds.bend()
      if (stiffness > 0) bendPlates(track(plateBreakBend, time), stiffness)
      contacts.push()
      hand.closeFist(time, step % 4 === 0)
      for (let at = 2; at < size; at += 3) {
        const z = places[at] ?? 0
        if (z < backWall) places[at] = z + (backWall - z) * 0.5
      }
      folds.keepLengths()
      contacts.push()
      for (let at = 0; at < size; at++) speeds[at] = ((places[at] ?? 0) - (before[at] ?? 0)) / stepSeconds
    }
    contacts.yieldTo(folds.strain())
    positions.set(places, frame * size)
    if (frame % FRAMES_PER_SHADE === 0 || frame === frameCount - 1) shade.set(measureShade(), frame * 2 * points.length)
    creases.set(folds.creases(), frame * folds.count)
  }
  blendShade(shade, 2 * points.length)
  smoothPositions(positions, size)
  return {
    width, height, points: Float64Array.from(points.flatMap(([x, y]) => [x, y])),
    triangles: Uint16Array.from(triangles.flat()), facets: Uint16Array.from(facets, ({ id }) => id), edgeAcross: folds.edgeAcross, positions, shade, creases,
  }
}
