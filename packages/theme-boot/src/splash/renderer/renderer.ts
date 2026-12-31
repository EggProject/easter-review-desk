import type { PlayState } from "../flight/play-state.ts"
import { CAMERA_DISTANCE } from "../geometry/camera.ts"
import { max } from "../geometry/math.ts"
import { dot, unit, type Vector } from "../geometry/space.ts"
import { smooth } from "../geometry/track.ts"
import type { CrumpledSheet } from "../paper/crumpled-sheet.ts"
import { drawCrinkle } from "./crinkle.ts"
import { createProgram, createTarget, createTexture, DROP_MARGIN, drawOnto, fillAttribute, useProgram, type Program } from "./graphics.ts"
import composeFragment from "./shaders/compose-fragment.glsl"
import depthFragment from "./shaders/depth-fragment.glsl"
import dropFragment from "./shaders/drop-fragment.glsl"
import dropVertex from "./shaders/drop-vertex.glsl"
import screenVertex from "./shaders/screen-vertex.glsl"
import sheetFragment from "./shaders/sheet-fragment.glsl"
import sheetVertex from "./shaders/sheet-vertex.glsl"
import { createSheetGeometry } from "./sheet-geometry.ts"
import * as GL from "./webgl-constants.ts"

const NEAR = 0.12, FAR = 90, SHADOW_SIZE = 2048
const PRINT_UNIT = 0, CRINKLE_UNIT = 1, SHADOW_UNIT = 2, SILHOUETTE_UNIT = 3
// The light looks along -KEY_LIGHT. Its picture is spanned by the other two.
const KEY_LIGHT = unit([-0.52, 0.62, 0.66]), [keyX, keyY, keyZ] = KEY_LIGHT
const LIGHT_SIDE = unit([keyZ, 0, -keyX]), LIGHT_TOP: Vector = [keyY * LIGHT_SIDE[2], keyZ * LIGHT_SIDE[0] - keyX * LIGHT_SIDE[2], -keyY * LIGHT_SIDE[0]]

// Draws the simulated sheet with its print and its shadows. World units: the sheet has area 1, z is toward the viewer.
// scale: device pixels per world unit at z = 0.
export function createRenderer(canvas: HTMLCanvasElement, sheet: CrumpledSheet, print: HTMLCanvasElement, paperColor: Vector, printScale: number) {
  const gl = canvas.getContext("webgl2", { powerPreference: "high-performance" })
  if (!gl) throw new Error()
  drawCrinkle(gl, CRINKLE_UNIT)

  createTexture(gl, PRINT_UNIT, GL.LINEAR_MIPMAP_LINEAR)
  const fillPrint = () => {
    gl.pixelStorei(GL.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(GL.TEXTURE_2D, 0, GL.RGBA8, GL.RGBA, GL.UNSIGNED_BYTE, print)
    gl.pixelStorei(GL.UNPACK_FLIP_Y_WEBGL, false)
    gl.generateMipmap(GL.TEXTURE_2D)
  }
  fillPrint()
  const anisotropy = gl.getExtension("EXT_texture_filter_anisotropic")
  if (anisotropy) gl.texParameterf(GL.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 8)

  const shadowTarget = createTarget(gl, createTexture(gl, SHADOW_UNIT, GL.LINEAR), GL.DEPTH_ATTACHMENT)
  gl.texStorage2D(GL.TEXTURE_2D, 1, GL.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE)
  gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_COMPARE_MODE, GL.COMPARE_REF_TO_TEXTURE)
  gl.drawBuffers([GL.NONE])
  gl.readBuffer(GL.NONE)

  // The last texture stays the active one, so its levels can be made again for every shadow.
  const dropTarget = createTarget(gl, createTexture(gl, SILHOUETTE_UNIT, GL.LINEAR_MIPMAP_LINEAR), GL.COLOR_ATTACHMENT0)
  let dropWidth = 0, dropHeight = 0

  const sheetProgram = createProgram(gl, sheetVertex, sheetFragment), depthProgram = createProgram(gl, sheetVertex, depthFragment)
  const dropProgram = createProgram(gl, dropVertex, dropFragment), composeProgram = createProgram(gl, screenVertex, composeFragment)
  const useUnit = ({ locations }: Program, name: string, unit: number) => { gl.uniform1i(locations.get(name) ?? null, unit) }
  useProgram(gl, composeProgram, {})
  useUnit(composeProgram, "silhouette", SILHOUETTE_UNIT)
  // The print is in unit 0, which every sampler reads by itself.
  useProgram(gl, sheetProgram, { paperColor, printMap: [printScale / print.width, printScale / print.height, 0.5, 0.5], key: KEY_LIGHT })
  useUnit(sheetProgram, "crinkle", CRINKLE_UNIT)
  useUnit(sheetProgram, "shadowMap", SHADOW_UNIT)

  const { count, restPlaces, distances, corners, normals, creased, shades, at } = createSheetGeometry(sheet)
  const drawSheet = () => { gl.drawArrays(GL.TRIANGLES, 0, count) }
  fillAttribute(gl, 2, 2, restPlaces)
  fillAttribute(gl, 3, 3, distances)
  const moving = ([[0, 3, corners], [1, 4, normals], [4, 4, creased], [5, 4, shades]] as const)
    .map(([location, size, source]) => ({ location, size, source, buffer: gl.createBuffer() }))
  let shown = -1, ball: ReturnType<typeof at>
  const load = (frame: number) => {
    if (frame === shown) return
    shown = frame
    ball = at(frame)
    for (const { location, size, source, buffer } of moving) fillAttribute(gl, location, size, source, buffer)
  }

  return {
    draw({ frame, lit, body, press, shadows }: PlayState, scale: number) {
      const { width, height } = canvas
      load(frame)
      const { center, radius } = ball
      const view = [
        2 * CAMERA_DISTANCE * scale / width, 0, 0, 0, 0, 2 * CAMERA_DISTANCE * scale / height, 0, 0,
        0, 0, -(FAR + NEAR) / (FAR - NEAR), -1, 0, 0, (CAMERA_DISTANCE * (FAR + NEAR) - 2 * FAR * NEAR) / (FAR - NEAR), CAMERA_DISTANCE]
      const middleAt = (row: number) => (body[row] ?? 0) * center[0] + (body[4 + row] ?? 0) * center[1] + (body[8 + row] ?? 0) * center[2] + (body[12 + row] ?? 0)
      const middle: Vector = [middleAt(0), middleAt(1), middleAt(2)], reach = 1 / (radius * 1.12)
      const light = [
        ...KEY_LIGHT.flatMap((key, axis) => [reach * (LIGHT_SIDE[axis] ?? 0), reach * (LIGHT_TOP[axis] ?? 0), -reach * key, 0]),
        -reach * dot(LIGHT_SIDE, middle), -reach * dot(LIGHT_TOP, middle), reach * dot(KEY_LIGHT, middle), 1]

      gl.enable(GL.DEPTH_TEST)
      gl.enable(GL.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.5, 2)
      drawOnto(gl, shadowTarget, SHADOW_SIZE, SHADOW_SIZE)
      gl.clear(GL.DEPTH_BUFFER_BIT)
      useProgram(gl, depthProgram, { view: light, body, press })
      drawSheet()
      gl.disable(GL.POLYGON_OFFSET_FILL)
      gl.disable(GL.DEPTH_TEST)

      drawOnto(gl, null, width, height)
      gl.clear(GL.COLOR_BUFFER_BIT | GL.DEPTH_BUFFER_BIT)
      // The shadows are drawn at a quarter of the size.
      const across = max(64, width >> 2), down = max(64, height >> 2)
      if (dropWidth !== across || dropHeight !== down) {
        gl.texImage2D(GL.TEXTURE_2D, 0, GL.RG8, dropWidth = across, dropHeight = down, 0, GL.RG, GL.UNSIGNED_BYTE, null)
      }
      gl.enable(GL.BLEND)
      for (const { plane, toLight, strength, softness, zoom, flat } of shadows) if (strength > 0.002) {
        drawOnto(gl, dropTarget, across, down)
        gl.clear(GL.COLOR_BUFFER_BIT)
        gl.blendEquation(GL.MAX)
        useProgram(gl, dropProgram, { view, body, plane, toLight: unit(toLight) })
        drawSheet()
        gl.generateMipmap(GL.TEXTURE_2D)
        drawOnto(gl, null, width, height)
        gl.blendEquation(GL.FUNC_ADD)
        gl.blendFunc(GL.ONE, GL.ONE_MINUS_SRC_ALPHA)
        useProgram(gl, composeProgram, { unit: [scale * zoom / width / DROP_MARGIN, scale * zoom * flat / height / DROP_MARGIN], strength, softness })
        gl.drawArrays(GL.TRIANGLES, 0, 3)
      }
      gl.disable(GL.BLEND)
      gl.enable(GL.DEPTH_TEST)
      useProgram(gl, sheetProgram, { view, body, light, press, lit, age: smooth(4, 45, frame), shadowTexel: 0.0095 * reach })
      drawSheet()
    },
    // Takes over what changed on the print.
    refreshPrint: () => {
      gl.activeTexture(GL.TEXTURE0 + PRINT_UNIT)
      fillPrint()
      gl.activeTexture(GL.TEXTURE0 + SILHOUETTE_UNIT)
    },
    isLost: () => gl.isContextLost(),
    // Losing the context frees every buffer, texture and program at once.
    release: () => { gl.getExtension("WEBGL_lose_context")?.loseContext() },
  }
}
export type Renderer = ReturnType<typeof createRenderer>
