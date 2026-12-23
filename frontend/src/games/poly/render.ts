/**
 * A small WebGL 2 renderer of flat-shaded low-poly shapes, for the 3D games that fly and walk
 * (Comet Wing, Ember Vale). Everything is one of a few unit shapes (box, post, ball, cone, pyramid,
 * wedge), each placed by its middle, sized, turned about all three axes (yaw, then pitch, then
 * roll), coloured and lit by one sun, fading into the fog with distance. What never moves is
 * uploaded once; what moves is sent each frame. See-through things are drawn last, blended.
 */

/** Floats per shape: position 3, turn 3, size 3, colour 4, glow 1. */
const STRIDE = 14

export const BOX = 0
/** An upright eight-sided post, its ends flat. */
export const POST = 1
export const BALL = 2
/** An eight-sided cone, its point up. */
export const CONE = 3
/** A four-sided pyramid, its point up. */
export const PYRAMID = 4
/** A ramp: a box cut through from its top front edge to its bottom back edge; high at −z, low at +z. */
export const WEDGE = 5
const SHAPES = 6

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
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** Shapes to draw, many at a time. */
export class Scene {
  parts: Float32Array[]
  counts: number[]

  constructor(capacity = 512) {
    this.parts = Array.from({ length: SHAPES }, () => new Float32Array(capacity * STRIDE))
    this.counts = Array.from({ length: SHAPES }, () => 0)
  }

  get count() {
    return this.counts.reduce((a, b) => a + b, 0)
  }

  clear() {
    this.counts.fill(0)
  }

  /**
   * One [shape] with its middle at [x], [y], [z], [sx] wide, [sy] high and [sz] deep, turned by
   * [yaw] about the upright (positive turns +z towards +x), then [pitch] (positive lifts −z up and
   * +z down), then [roll] (positive lowers +x). [glow] 1 is lit by itself, not by the sun.
   */
  add(shape: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: Rgb, yaw = 0, pitch = 0, roll = 0, alpha = 1, glow = 0) {
    let data = this.parts[shape]!
    const n = this.counts[shape]!
    if ((n + 1) * STRIDE > data.length) {
      const grown = new Float32Array(data.length * 2)
      grown.set(data)
      this.parts[shape] = data = grown
    }
    const o = n * STRIDE
    data[o] = x
    data[o + 1] = y
    data[o + 2] = z
    data[o + 3] = yaw
    data[o + 4] = pitch
    data[o + 5] = roll
    data[o + 6] = sx
    data[o + 7] = sy
    data[o + 8] = sz
    data[o + 9] = color[0]
    data[o + 10] = color[1]
    data[o + 11] = color[2]
    data[o + 12] = alpha
    data[o + 13] = glow
    this.counts[shape] = n + 1
  }
}

/** The light and the air: a unit vector towards the sun, its colour, the light from everywhere, and the fog's colour (the sky's too) between [fogNear] and [fogFar]. */
export type Look = { sun: readonly [number, number, number]; sunColor: Rgb; ambient: Rgb; fog: Rgb; fogNear: number; fogFar: number; sky?: Rgb }

const VERTEX = `#version 300 es
in vec3 corner;
in vec3 normal;
in vec3 position;
in vec3 turn;
in vec3 size;
in vec4 color;
in float glow;
uniform mat4 view;
out vec3 vNormal;
out vec4 vColor;
out float vGlow;
out vec3 vWorld;
mat3 turning(vec3 t) {
  float cy = cos(t.x), sy = sin(t.x), cp = cos(t.y), sp = sin(t.y), cr = cos(t.z), sr = sin(t.z);
  mat3 yaw = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  mat3 pitch = mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp);
  mat3 roll = mat3(cr, -sr, 0.0, sr, cr, 0.0, 0.0, 0.0, 1.0);
  return yaw * pitch * roll;
}
void main() {
  mat3 r = turning(turn);
  vec3 world = position + r * (corner * size);
  vWorld = world;
  vNormal = normalize(r * (normal / max(size, vec3(0.0001))));
  vColor = color;
  vGlow = glow;
  gl_Position = view * vec4(world, 1.0);
}`

const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vNormal;
in vec4 vColor;
in float vGlow;
in vec3 vWorld;
uniform vec3 sun;
uniform vec3 sunColor;
uniform vec3 ambient;
uniform vec3 fog;
uniform vec2 fogRange;
uniform vec3 eye;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 lit = ambient * (0.85 + 0.15 * n.y) + sunColor * max(dot(n, sun), 0.0);
  vec3 c = mix(vColor.rgb * lit, vColor.rgb, vGlow);
  float d = distance(vWorld, eye);
  float f = clamp((d - fogRange.x) / (fogRange.y - fogRange.x), 0.0, 1.0);
  outColor = vec4(mix(c, fog, f * (1.0 - 0.5 * vGlow)), vColor.a);
}`

/** The sky behind everything: a band from [sky] overhead to the fog's colour at the horizon. */
const SKY_VERTEX = `#version 300 es
in vec2 corner;
out vec2 vAt;
void main() {
  vAt = corner;
  gl_Position = vec4(corner, 0.9999, 1.0);
}`
const SKY_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vAt;
uniform mat4 unview;
uniform vec3 sky;
uniform vec3 fog;
uniform vec3 sun;
uniform vec3 sunColor;
out vec4 outColor;
void main() {
  vec4 far = unview * vec4(vAt, 1.0, 1.0);
  vec4 near = unview * vec4(vAt, -1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - near.xyz / near.w);
  float up = clamp(dir.y * 2.2, 0.0, 1.0);
  vec3 c = mix(fog, sky, up);
  float s = max(dot(dir, sun), 0.0);
  c += sunColor * 0.6 * pow(s, 400.0) + sunColor * 0.12 * pow(s, 12.0);
  outColor = vec4(c, 1.0);
}`

type Vertices = { vertices: Float32Array; indices: Uint16Array }

/** The unit shapes, each face with its own corners so it is shaded flat. */
function shapes(): Vertices[] {
  const out: Vertices[] = []
  const build = (faces: number[][][]) => {
    const vertices: number[] = []
    const indices: number[] = []
    for (const face of faces) {
      const [a, b, c] = face as [number[], number[], number[]]
      const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!]
      const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!]
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1
      const base = vertices.length / 6
      for (const p of face) vertices.push(p[0]!, p[1]!, p[2]!, n[0]! / l, n[1]! / l, n[2]! / l)
      for (let k = 1; k < face.length - 1; k++) indices.push(base, base + k, base + k + 1)
    }
    out.push({ vertices: new Float32Array(vertices), indices: new Uint16Array(indices) })
  }
  const h = 0.5
  // Box: each face counter-clockwise seen from outside.
  build([
    [[-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]],
    [[h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]],
    [[h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]],
    [[-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]],
    [[-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]],
    [[-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]],
  ])
  const ring = (k: number, sides: number, r = h) => [Math.sin((k / sides) * Math.PI * 2) * r, Math.cos((k / sides) * Math.PI * 2) * r]
  // Post.
  {
    const faces: number[][][] = []
    const top: number[][] = []
    const bottom: number[][] = []
    for (let k = 0; k < 8; k++) {
      const [x0, z0] = ring(k, 8) as [number, number]
      const [x1, z1] = ring(k + 1, 8) as [number, number]
      faces.push([[x0, -h, z0], [x1, -h, z1], [x1, h, z1], [x0, h, z0]])
      top.push([x0, h, z0])
      bottom.unshift([x0, -h, z0])
    }
    faces.push(top, bottom)
    build(faces)
  }
  // Ball: rings of latitude.
  {
    const faces: number[][][] = []
    const lat = 5
    const lon = 8
    const at = (i: number, j: number) => {
      const a = (i / lat) * Math.PI
      const b = (j / lon) * Math.PI * 2
      return [Math.sin(a) * Math.sin(b) * h, Math.cos(a) * h, Math.sin(a) * Math.cos(b) * h]
    }
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        if (i === 0) faces.push([at(0, j), at(1, j), at(1, j + 1)])
        else if (i === lat - 1) faces.push([at(i, j), at(i + 1, j), at(i, j + 1)])
        else faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)])
      }
    }
    build(faces)
  }
  // Cone.
  {
    const faces: number[][][] = []
    const bottom: number[][] = []
    for (let k = 0; k < 8; k++) {
      const [x0, z0] = ring(k, 8) as [number, number]
      const [x1, z1] = ring(k + 1, 8) as [number, number]
      faces.push([[x0, -h, z0], [x1, -h, z1], [0, h, 0]])
      bottom.unshift([x0, -h, z0])
    }
    faces.push(bottom)
    build(faces)
  }
  // Pyramid.
  build([
    [[-h, -h, h], [h, -h, h], [0, h, 0]],
    [[h, -h, h], [h, -h, -h], [0, h, 0]],
    [[h, -h, -h], [-h, -h, -h], [0, h, 0]],
    [[-h, -h, -h], [-h, -h, h], [0, h, 0]],
    [[-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]],
  ])
  // Wedge: high at the back (−z), low at the front.
  build([
    [[-h, -h, h], [h, -h, h], [h, h, -h], [-h, h, -h]],
    [[h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]],
    [[h, -h, h], [h, -h, -h], [h, h, -h]],
    [[-h, -h, -h], [-h, -h, h], [-h, h, -h]],
    [[-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]],
  ])
  return out
}

type Shape = { buffer: WebGLBuffer; index: WebGLBuffer; count: number }
type Batch = { vaos: WebGLVertexArrayObject[]; buffers: WebGLBuffer[]; sizes: number[]; counts: number[] }
type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }

/** What is drawn in a frame beside what never moves: the solid, and the see-through. */
export type Frame = { solid: Scene; see: Scene }

export class Renderer {
  private gl: WebGL2RenderingContext
  private program: Program
  private sky: Program
  private skyVao: WebGLVertexArrayObject
  private shapes: Shape[]
  private fixed: Batch
  private moving: Batch

  /** Throws when the browser has no WebGL 2. */
  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    this.program = link(gl, VERTEX, FRAGMENT, ['view', 'sun', 'sunColor', 'ambient', 'fog', 'fogRange', 'eye'])
    this.sky = link(gl, SKY_VERTEX, SKY_FRAGMENT, ['unview', 'sky', 'fog', 'sun', 'sunColor'])
    this.skyVao = gl.createVertexArray()!
    gl.bindVertexArray(this.skyVao)
    const quad = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const corner = gl.getAttribLocation(this.sky.program, 'corner')
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
    this.shapes = shapes().map(({ vertices, indices }) => {
      const buffer = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
      const index = gl.createBuffer()!
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
      return { buffer, index, count: indices.length }
    })
    this.fixed = this.batch()
    this.moving = this.batch()
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
  }

  private batch(): Batch {
    const gl = this.gl
    const at = (name: string) => gl.getAttribLocation(this.program.program, name)
    const vaos: WebGLVertexArrayObject[] = []
    const buffers: WebGLBuffer[] = []
    for (const shape of this.shapes) {
      const vao = gl.createVertexArray()!
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, shape.buffer)
      gl.enableVertexAttribArray(at('corner'))
      gl.vertexAttribPointer(at('corner'), 3, gl.FLOAT, false, 24, 0)
      gl.enableVertexAttribArray(at('normal'))
      gl.vertexAttribPointer(at('normal'), 3, gl.FLOAT, false, 24, 12)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shape.index)
      const buffer = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      let offset = 0
      for (const [name, floats] of [['position', 3], ['turn', 3], ['size', 3], ['color', 4], ['glow', 1]] as const) {
        const location = at(name)
        gl.enableVertexAttribArray(location)
        gl.vertexAttribPointer(location, floats, gl.FLOAT, false, STRIDE * 4, offset * 4)
        gl.vertexAttribDivisor(location, 1)
        offset += floats
      }
      gl.bindVertexArray(null)
      vaos.push(vao)
      buffers.push(buffer)
    }
    return { vaos, buffers, sizes: this.shapes.map(() => 0), counts: this.shapes.map(() => 0) }
  }

  private upload(batch: Batch, scene: Scene) {
    const gl = this.gl
    scene.parts.forEach((data, k) => {
      const count = scene.counts[k]!
      batch.counts[k] = count
      if (!count) return
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffers[k]!)
      const bytes = count * STRIDE * 4
      if (bytes > batch.sizes[k]!) {
        batch.sizes[k] = Math.max(bytes, batch.sizes[k]! * 2)
        gl.bufferData(gl.ARRAY_BUFFER, batch.sizes[k]!, gl.DYNAMIC_DRAW)
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * STRIDE)
    })
  }

  private drawBatch(batch: Batch) {
    const gl = this.gl
    batch.vaos.forEach((vao, k) => {
      if (!batch.counts[k]) return
      gl.bindVertexArray(vao)
      gl.drawElementsInstanced(gl.TRIANGLES, this.shapes[k]!.count, gl.UNSIGNED_SHORT, 0, batch.counts[k]!)
    })
  }

  /** What never moves (until the next call). */
  setFixed(scene: Scene) {
    this.upload(this.fixed, scene)
  }

  /** One frame seen through [matrix] (projection times view) from [eye]. */
  draw(matrix: Float32Array, eye: readonly [number, number, number], frame: Frame, look: Look) {
    const gl = this.gl
    const canvas = gl.canvas as HTMLCanvasElement
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(look.fog[0], look.fog[1], look.fog[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    // The sky first, at the far end of the depth.
    const unview = invert(matrix)
    if (unview) {
      gl.useProgram(this.sky.program)
      gl.uniformMatrix4fv(this.sky.uniforms.unview!, false, unview)
      gl.uniform3f(this.sky.uniforms.sky!, ...(look.sky ?? look.fog))
      gl.uniform3f(this.sky.uniforms.fog!, ...look.fog)
      gl.uniform3f(this.sky.uniforms.sun!, ...look.sun)
      gl.uniform3f(this.sky.uniforms.sunColor!, ...look.sunColor)
      gl.depthMask(false)
      gl.bindVertexArray(this.skyVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.depthMask(true)
    }
    const p = this.program
    gl.useProgram(p.program)
    gl.uniformMatrix4fv(p.uniforms.view!, false, matrix)
    gl.uniform3f(p.uniforms.sun!, ...look.sun)
    gl.uniform3f(p.uniforms.sunColor!, ...look.sunColor)
    gl.uniform3f(p.uniforms.ambient!, ...look.ambient)
    gl.uniform3f(p.uniforms.fog!, ...look.fog)
    gl.uniform2f(p.uniforms.fogRange!, look.fogNear, look.fogFar)
    gl.uniform3f(p.uniforms.eye!, ...eye)
    this.drawBatch(this.fixed)
    this.upload(this.moving, frame.solid)
    this.drawBatch(this.moving)
    if (frame.see.count) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(false)
      this.upload(this.moving, frame.see)
      this.drawBatch(this.moving)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }
    gl.bindVertexArray(null)
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string, uniforms: string[]): Program {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
    return shader
  }
  const program = gl.createProgram()!
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program')
  return { program, uniforms: Object.fromEntries(uniforms.map(name => [name, gl.getUniformLocation(program, name)])) }
}

type Vec3 = readonly [number, number, number]

/** [x], [y], [z] turned as [Scene.add] turns a shape: for placing the parts of one thing round its middle. */
export function turnPoint(x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0): [number, number, number] {
  const cr = Math.cos(roll), sr = Math.sin(roll)
  const x1 = cr * x + sr * y
  const y1 = -sr * x + cr * y
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const y2 = cp * y1 - sp * z
  const z2 = sp * y1 + cp * z
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  return [cy * x1 + sy * z2, y2, -sy * x1 + cy * z2]
}

/**
 * A camera at [eye] looking at [at], with [up] as near to up on the screen as it can be (tilt it
 * to roll the view): projection times view, column-major, seeing from [near] to [far].
 */
export function camera(eye: Vec3, at: Vec3, aspect: number, fov = 1.0, up: Vec3 = [0, 1, 0], near = 0.5, far = 900): Float32Array {
  const f = 1 / Math.tan(fov / 2)
  const projection = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
  let zx = eye[0] - at[0]
  let zy = eye[1] - at[1]
  let zz = eye[2] - at[2]
  let length = Math.hypot(zx, zy, zz) || 1
  zx /= length; zy /= length; zz /= length
  let xx = up[1] * zz - up[2] * zy
  let xy = up[2] * zx - up[0] * zz
  let xz = up[0] * zy - up[1] * zx
  length = Math.hypot(xx, xy, xz) || 1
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

/** Where [point] lands on a screen [width] × [height] seen through [matrix]; undefined behind the eye. */
export function project(matrix: Float32Array, point: Vec3, width: number, height: number): { x: number; y: number; depth: number } | undefined {
  const [x, y, z] = point
  const cx = matrix[0]! * x + matrix[4]! * y + matrix[8]! * z + matrix[12]!
  const cy = matrix[1]! * x + matrix[5]! * y + matrix[9]! * z + matrix[13]!
  const cw = matrix[3]! * x + matrix[7]! * y + matrix[11]! * z + matrix[15]!
  if (cw <= 0.1) return undefined
  return { x: ((cx / cw + 1) / 2) * width, y: ((1 - cy / cw) / 2) * height, depth: cw }
}

/** The inverse of a 4 × 4 matrix, column-major; undefined when it has none. */
function invert(m: Float32Array): Float32Array | undefined {
  const inv = new Float32Array(16)
  inv[0] = m[5]! * m[10]! * m[15]! - m[5]! * m[11]! * m[14]! - m[9]! * m[6]! * m[15]! + m[9]! * m[7]! * m[14]! + m[13]! * m[6]! * m[11]! - m[13]! * m[7]! * m[10]!
  inv[4] = -m[4]! * m[10]! * m[15]! + m[4]! * m[11]! * m[14]! + m[8]! * m[6]! * m[15]! - m[8]! * m[7]! * m[14]! - m[12]! * m[6]! * m[11]! + m[12]! * m[7]! * m[10]!
  inv[8] = m[4]! * m[9]! * m[15]! - m[4]! * m[11]! * m[13]! - m[8]! * m[5]! * m[15]! + m[8]! * m[7]! * m[13]! + m[12]! * m[5]! * m[11]! - m[12]! * m[7]! * m[9]!
  inv[12] = -m[4]! * m[9]! * m[14]! + m[4]! * m[10]! * m[13]! + m[8]! * m[5]! * m[14]! - m[8]! * m[6]! * m[13]! - m[12]! * m[5]! * m[10]! + m[12]! * m[6]! * m[9]!
  inv[1] = -m[1]! * m[10]! * m[15]! + m[1]! * m[11]! * m[14]! + m[9]! * m[2]! * m[15]! - m[9]! * m[3]! * m[14]! - m[13]! * m[2]! * m[11]! + m[13]! * m[3]! * m[10]!
  inv[5] = m[0]! * m[10]! * m[15]! - m[0]! * m[11]! * m[14]! - m[8]! * m[2]! * m[15]! + m[8]! * m[3]! * m[14]! + m[12]! * m[2]! * m[11]! - m[12]! * m[3]! * m[10]!
  inv[9] = -m[0]! * m[9]! * m[15]! + m[0]! * m[11]! * m[13]! + m[8]! * m[1]! * m[15]! - m[8]! * m[3]! * m[13]! - m[12]! * m[1]! * m[11]! + m[12]! * m[3]! * m[9]!
  inv[13] = m[0]! * m[9]! * m[14]! - m[0]! * m[10]! * m[13]! - m[8]! * m[1]! * m[14]! + m[8]! * m[2]! * m[13]! + m[12]! * m[1]! * m[10]! - m[12]! * m[2]! * m[9]!
  inv[2] = m[1]! * m[6]! * m[15]! - m[1]! * m[7]! * m[14]! - m[5]! * m[2]! * m[15]! + m[5]! * m[3]! * m[14]! + m[13]! * m[2]! * m[7]! - m[13]! * m[3]! * m[6]!
  inv[6] = -m[0]! * m[6]! * m[15]! + m[0]! * m[7]! * m[14]! + m[4]! * m[2]! * m[15]! - m[4]! * m[3]! * m[14]! - m[12]! * m[2]! * m[7]! + m[12]! * m[3]! * m[6]!
  inv[10] = m[0]! * m[5]! * m[15]! - m[0]! * m[7]! * m[13]! - m[4]! * m[1]! * m[15]! + m[4]! * m[3]! * m[13]! + m[12]! * m[1]! * m[7]! - m[12]! * m[3]! * m[5]!
  inv[14] = -m[0]! * m[5]! * m[14]! + m[0]! * m[6]! * m[13]! + m[4]! * m[1]! * m[14]! - m[4]! * m[2]! * m[13]! - m[12]! * m[1]! * m[6]! + m[12]! * m[2]! * m[5]!
  inv[3] = -m[1]! * m[6]! * m[11]! + m[1]! * m[7]! * m[10]! + m[5]! * m[2]! * m[11]! - m[5]! * m[3]! * m[10]! - m[9]! * m[2]! * m[7]! + m[9]! * m[3]! * m[6]!
  inv[7] = m[0]! * m[6]! * m[11]! - m[0]! * m[7]! * m[10]! - m[4]! * m[2]! * m[11]! + m[4]! * m[3]! * m[10]! + m[8]! * m[2]! * m[7]! - m[8]! * m[3]! * m[6]!
  inv[11] = -m[0]! * m[5]! * m[11]! + m[0]! * m[7]! * m[9]! + m[4]! * m[1]! * m[11]! - m[4]! * m[3]! * m[9]! - m[8]! * m[1]! * m[7]! + m[8]! * m[3]! * m[5]!
  inv[15] = m[0]! * m[5]! * m[10]! - m[0]! * m[6]! * m[9]! - m[4]! * m[1]! * m[10]! + m[4]! * m[2]! * m[9]! + m[8]! * m[1]! * m[6]! - m[8]! * m[2]! * m[5]!
  const det = m[0]! * inv[0]! + m[1]! * inv[4]! + m[2]! * inv[8]! + m[3]! * inv[12]!
  if (!det) return undefined
  for (let i = 0; i < 16; i++) inv[i] = inv[i]! / det
  return inv
}
