import { element } from "../geometry/element.ts"
import { max, min, sin, sqrt } from "../geometry/math.ts"
import { cross, distance } from "../geometry/plane.ts"
import { seededRandom } from "../geometry/random.ts"
import { delaunay } from "../geometry/triangulation.ts"
import { createProgram, createTarget, createTexture, drawOnto, fillAttribute, useProgram } from "./graphics.ts"
import crinkleFragment from "./shaders/crinkle-fragment.glsl"
import crinkleVertex from "./shaders/crinkle-vertex.glsl"
import * as GL from "./webgl-constants.ts"

const SIZE = 1024, LEVELS = 11, SEED = 77
const octaves = [{ amount: 42, strength: 1, ridged: true }, { amount: 210, strength: 0.75, ridged: true }, { amount: 900, strength: 0.5, ridged: false }]
type Raised = readonly [x: number, y: number, height: number]

// Crinkle slopes: three octaves of randomly raised triangulated facets, tileable. The texture ends up in `unit`.
export function drawCrinkle(gl: WebGL2RenderingContext, unit: number) {
  drawOnto(gl, createTarget(gl, createTexture(gl, unit, GL.LINEAR_MIPMAP_LINEAR, GL.REPEAT), GL.COLOR_ATTACHMENT0), SIZE, SIZE)
  const random = seededRandom(SEED)
  gl.texStorage2D(GL.TEXTURE_2D, LEVELS, GL.RGBA8, SIZE, SIZE)
  gl.enable(GL.BLEND)
  gl.blendFunc(GL.ONE, GL.ONE)
  useProgram(gl, createProgram(gl, crinkleVertex, crinkleFragment), {})
  for (const { amount, strength, ridged } of octaves) {
    const points: Raised[] = []
    for (let index = 0; index < amount; index++) {
      const x = random(), y = random(), height = (random() - 0.5) * (1 / sqrt(amount)) * 1.1 * strength
      for (let right = -1; right <= 1; right++) for (let up = -1; up <= 1; up++) {
        if (x + right >= -0.4 && x + right <= 1.4 && y + up >= -0.4 && y + up <= 1.4) points.push([x + right, y + up, height])
      }
    }
    const corners = delaunay(points).flatMap(triangle => {
      const a = element(points, triangle[0]), b = element(points, triangle[1]), c = element(points, triangle[2])
      const area = cross(a, b, c), rise = b[2] - a[2], otherRise = c[2] - a[2], limit = (slope: number) => max(-0.95, min(0.95, slope))
      const slope = [limit((rise * (c[1] - a[1]) - otherRise * (b[1] - a[1])) / area), limit((otherRise * (b[0] - a[0]) - rise * (c[0] - a[0])) / area)]
      const sides: [Raised, Raised][] = [[b, c], [c, a], [a, b]]
      // Ridge lines: the strength depends only on the side, so both neighbours agree.
      const weights = sides.map(([from, to]) => ridged ? (sin((from[2] + to[2]) * 91351.7) * 0.5 + 0.5) ** 6 : 0)
      return [a, b, c].map(([x, y], corner) => [[x, y], slope, sides.map((side, index) => index === corner ? area / distance(...side) : 0), weights])
    });
    [2, 2, 3, 3].forEach((size, location) => { fillAttribute(gl, location, size, new Float32Array(corners.flatMap(corner => corner[location] ?? []))) })
    gl.drawArrays(GL.TRIANGLES, 0, corners.length)
  }
  gl.disable(GL.BLEND)
  gl.generateMipmap(GL.TEXTURE_2D)
}
