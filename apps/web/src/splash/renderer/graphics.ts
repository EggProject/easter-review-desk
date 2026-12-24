import * as GL from "./webgl-constants.ts"

// The few WebGL2 steps that the renderer repeats.

// The shadow texture reaches past the screen, so casters outside the view still count.
export const DROP_MARGIN = 1.6

export interface Program {
  readonly handle: WebGLProgram
  readonly locations: ReadonlyMap<string, WebGLUniformLocation | null>
}

// Throws where the shaders do not link.
export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const handle = gl.createProgram(), locations = new Map<string, WebGLUniformLocation | null>()
  for (const [type, source] of [[GL.VERTEX_SHADER, vertex], [GL.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error()
    gl.shaderSource(shader, `#version 300 es\n#define DROP_MARGIN ${String(DROP_MARGIN)}\nprecision highp float;${source}`)
    gl.compileShader(shader)
    gl.attachShader(handle, shader)
  }
  gl.linkProgram(handle)
  if (!gl.getProgramParameter(handle, GL.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(handle) ?? undefined)
  // Asking for a location can wait for the graphics process, so every frame uses the ones found here.
  const count: unknown = gl.getProgramParameter(handle, GL.ACTIVE_UNIFORMS)
  for (let index = 0; index < Number(count); index++) {
    const name = gl.getActiveUniform(handle, index)?.name ?? ""
    locations.set(name, gl.getUniformLocation(handle, name))
  }
  return { handle, locations }
}

// Uniforms by name: a number, a vector or a 4x4 matrix.
export function useProgram(gl: WebGL2RenderingContext, { handle, locations }: Program, uniforms: Readonly<Record<string, number | readonly number[]>>) {
  gl.useProgram(handle)
  for (const [name, value] of Object.entries(uniforms)) {
    const location = locations.get(name) ?? null, values = [value].flat()
    if (values.length === 1) gl.uniform1fv(location, values)
    else if (values.length === 2) gl.uniform2fv(location, values)
    else if (values.length === 3) gl.uniform3fv(location, values)
    else if (values.length === 4) gl.uniform4fv(location, values)
    else gl.uniformMatrix4fv(location, false, values)
  }
}

// Makes an attribute read the corners of all triangles from a new buffer, or from the one that is filled again. Integers
// become shares of their range.
export function fillAttribute(gl: WebGL2RenderingContext, location: number, size: number, source: Float32Array<ArrayBuffer> | Int16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, buffer = gl.createBuffer()) {
  gl.bindBuffer(GL.ARRAY_BUFFER, buffer)
  gl.bufferData(GL.ARRAY_BUFFER, source, GL.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(location)
  gl.vertexAttribPointer(location, size, source instanceof Float32Array ? GL.FLOAT : source instanceof Int16Array ? GL.SHORT : GL.UNSIGNED_BYTE, true, 0, 0)
}

// Every texture keeps its own unit. The new one is the active one.
export function createTexture(gl: WebGL2RenderingContext, unit: number, filter: number, wrap = GL.CLAMP_TO_EDGE) {
  const texture = gl.createTexture()
  gl.activeTexture(GL.TEXTURE0 + unit)
  gl.bindTexture(GL.TEXTURE_2D, texture)
  for (const [name, value] of [
    [GL.TEXTURE_WRAP_S, wrap], [GL.TEXTURE_WRAP_T, wrap], [GL.TEXTURE_MIN_FILTER, filter], [GL.TEXTURE_MAG_FILTER, GL.LINEAR],
  ] as const) gl.texParameteri(GL.TEXTURE_2D, name, value)
  return texture
}

export function createTarget(gl: WebGL2RenderingContext, texture: WebGLTexture, attachment: number) {
  const target = gl.createFramebuffer()
  gl.bindFramebuffer(GL.FRAMEBUFFER, target)
  gl.framebufferTexture2D(GL.FRAMEBUFFER, attachment, GL.TEXTURE_2D, texture, 0)
  return target
}

// What is drawn next goes here. Without a target it is the canvas.
export function drawOnto(gl: WebGL2RenderingContext, target: WebGLFramebuffer | null, width: number, height: number) {
  gl.bindFramebuffer(GL.FRAMEBUFFER, target)
  gl.viewport(0, 0, width, height)
}
