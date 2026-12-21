/**
 * A small WebGL 2 renderer that draws nothing but boxes: each one placed, sized, turned about the
 * upright, coloured, and of a material (plain, a house with windows, or lit by itself). The city is
 * one batch made once; everything that moves is a batch made anew for every frame.
 */

/** Floats per box: position 3, size 3, turn 1, colour 4, material 1. */
const STRIDE = 12
export const PLAIN = 0
export const WINDOWS = 1
export const GLOW = 2

export class Boxes {
  data: Float32Array
  count = 0

  constructor(capacity = 1024) {
    this.data = new Float32Array(capacity * STRIDE)
  }

  clear() {
    this.count = 0
  }

  /** A box whose bottom stands at [y], [sx] long along its turn [rot], [sz] wide and [sy] high. */
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    if ((this.count + 1) * STRIDE > this.data.length) {
      const grown = new Float32Array(this.data.length * 2)
      grown.set(this.data)
      this.data = grown
    }
    const o = this.count * STRIDE
    const d = this.data
    d[o] = x
    d[o + 1] = y + sy / 2
    d[o + 2] = z
    d[o + 3] = sx
    d[o + 4] = sy
    d[o + 5] = sz
    d[o + 6] = rot
    d[o + 7] = color[0]
    d[o + 8] = color[1]
    d[o + 9] = color[2]
    d[o + 10] = alpha
    d[o + 11] = material
    this.count++
  }
}

export type Rgb = readonly [number, number, number]
const cache = new Map<string, Rgb>()
export function rgb(hex: string): Rgb {
  let found = cache.get(hex)
  if (!found) {
    const value = parseInt(hex.slice(1), 16)
    found = [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
    cache.set(hex, found)
  }
  return found
}
export const shade = (color: Rgb, by: number): Rgb => [color[0] * by, color[1] * by, color[2] * by]

const VERTEX = `#version 300 es
in vec3 corner;
in vec3 normal;
in vec3 position;
in vec3 size;
in float rot;
in vec4 color;
in float material;
uniform mat4 view;
out vec3 vNormal;
out vec4 vColor;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vSize;
out float vMaterial;
void main() {
  vec3 local = corner * size;
  float c = cos(rot);
  float s = sin(rot);
  vec3 world = vec3(local.x * c - local.z * s, local.y, local.x * s + local.z * c) + position;
  vNormal = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
  vColor = color;
  vWorld = world;
  vLocal = local;
  vSize = size;
  vMaterial = material;
  gl_Position = view * vec4(world, 1.0);
}`

const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vNormal;
in vec4 vColor;
in vec3 vWorld;
in vec3 vLocal;
in vec3 vSize;
in float vMaterial;
uniform vec3 light;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 base = vColor.rgb;
  if (vMaterial > 1.5) { outColor = vColor; return; }
  vec3 n = normalize(vNormal);
  float lit = 0.58 + 0.42 * max(dot(n, light), 0.0);
  if (n.y > 0.5) lit = 1.0;
  if (vMaterial > 0.5 && abs(n.y) < 0.5) {
    // Windows: rows by the floor, columns along the face, some lit.
    float along = abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
    float height = vWorld.y;
    vec2 cell = vec2(floor(along / 2.4), floor(height / 3.2));
    vec2 inCell = vec2(fract(along / 2.4), fract(height / 3.2));
    bool pane = inCell.x > 0.22 && inCell.x < 0.78 && inCell.y > 0.3 && inCell.y < 0.78 && height > 1.6 && height < vSize.y - 1.0;
    if (pane) base = hash(cell + floor(vWorld.xz)) > 0.78 ? vec3(1.0, 0.86, 0.45) : vec3(0.16, 0.22, 0.3);
    // Darker near the ground.
    lit *= 0.78 + 0.22 * clamp(height / 4.0, 0.0, 1.0);
  }
  outColor = vec4(base * lit, vColor.a);
}`

/** The 24 corners (four a face, for flat normals) and 36 indices of a unit cube centred on 0. */
function cube() {
  const faces: [number[], number[][]][] = [
    [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
    [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
    [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]],
    [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
    [[0, 0, 1], [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]]],
    [[0, 0, -1], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]]],
  ]
  const vertices: number[] = []
  const indices: number[] = []
  faces.forEach(([normal, corners], face) => {
    for (const corner of corners) vertices.push(...corner.map(v => v / 2), ...normal)
    const o = face * 4
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3)
  })
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) }
}

type Batch = { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; size: number }

export class Renderer {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private view: WebGLUniformLocation
  private light: WebGLUniformLocation
  private cubeBuffer: WebGLBuffer
  private indexBuffer: WebGLBuffer
  private fixed: Batch
  private fixedCount = 0
  private moving: Batch
  private clear: Rgb

  /** Throws when the browser has no WebGL 2. */
  constructor(canvas: HTMLCanvasElement, clear: Rgb) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    this.clear = clear
    this.program = link(gl)
    this.view = gl.getUniformLocation(this.program, 'view')!
    this.light = gl.getUniformLocation(this.program, 'light')!
    const { vertices, indices } = cube()
    this.cubeBuffer = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
    this.indexBuffer = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    this.fixed = this.batch()
    this.moving = this.batch()
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
  }

  private batch(): Batch {
    const gl = this.gl
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeBuffer)
    const at = (name: string) => gl.getAttribLocation(this.program, name)
    gl.enableVertexAttribArray(at('corner'))
    gl.vertexAttribPointer(at('corner'), 3, gl.FLOAT, false, 24, 0)
    gl.enableVertexAttribArray(at('normal'))
    gl.vertexAttribPointer(at('normal'), 3, gl.FLOAT, false, 24, 12)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer)
    const buffer = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    let offset = 0
    for (const [name, floats] of [['position', 3], ['size', 3], ['rot', 1], ['color', 4], ['material', 1]] as const) {
      const location = at(name)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, floats, gl.FLOAT, false, STRIDE * 4, offset * 4)
      gl.vertexAttribDivisor(location, 1)
      offset += floats
    }
    gl.bindVertexArray(null)
    return { vao, buffer, size: 0 }
  }

  private upload(batch: Batch, boxes: Boxes) {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer)
    const bytes = boxes.count * STRIDE * 4
    if (bytes > batch.size) {
      batch.size = Math.max(bytes, batch.size * 2)
      gl.bufferData(gl.ARRAY_BUFFER, batch.size, gl.DYNAMIC_DRAW)
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, boxes.data, 0, boxes.count * STRIDE)
  }

  /** The boxes that never move: the city. */
  setFixed(boxes: Boxes) {
    this.upload(this.fixed, boxes)
    this.fixedCount = boxes.count
  }

  /** One frame: the city, then [solid] boxes, then [clear] ones (see-through, drawn last). */
  draw(matrix: Float32Array, solid: Boxes, see: Boxes) {
    const gl = this.gl
    const canvas = gl.canvas as HTMLCanvasElement
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(this.clear[0], this.clear[1], this.clear[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(this.program)
    gl.uniformMatrix4fv(this.view, false, matrix)
    gl.uniform3f(this.light, -0.45, 0.75, -0.5)
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    gl.bindVertexArray(this.fixed.vao)
    gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0, this.fixedCount)
    this.upload(this.moving, solid)
    gl.bindVertexArray(this.moving.vao)
    gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0, solid.count)
    if (see.count) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(false)
      this.upload(this.moving, see)
      gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0, see.count)
      gl.depthMask(true)
    }
    gl.bindVertexArray(null)
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
    return shader
  }
  const program = gl.createProgram()!
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program')
  return program
}

/** A camera at [eye] looking at [at], north (−z) up on the screen: projection times view, column-major. */
export function camera(eye: readonly [number, number, number], at: readonly [number, number, number], aspect: number, fov = 0.8): Float32Array {
  const f = 1 / Math.tan(fov / 2)
  const near = 1
  const far = 600
  const projection = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
  // The view: forward from the eye to the target, up as near to north as it can be.
  let zx = eye[0] - at[0]
  let zy = eye[1] - at[1]
  let zz = eye[2] - at[2]
  let length = Math.hypot(zx, zy, zz)
  zx /= length; zy /= length; zz /= length
  const up = [0, 0, -1]
  let xx = up[1]! * zz - up[2]! * zy
  let xy = up[2]! * zx - up[0]! * zz
  let xz = up[0]! * zy - up[1]! * zx
  length = Math.hypot(xx, xy, xz)
  xx /= length; xy /= length; xz /= length
  const yx = zy * xz - zz * xy
  const yy = zz * xx - zx * xz
  const yz = zx * xy - zy * xx
  const view = [
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
  ]
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += projection[k * 4 + r]! * view[c * 4 + k]!
      out[c * 4 + r] = sum
    }
  }
  return out
}
