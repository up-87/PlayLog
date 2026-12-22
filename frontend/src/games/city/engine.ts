/**
 * A small WebGL 2 renderer for Getaway City. Most of the city is shapes drawn many at a time
 * (boxes, round posts, balls, pitched roofs): each one placed, sized, turned about the upright,
 * coloured and of a material. The land is one mesh of its own, the shadows of what stands another.
 * The light changes with the hour: a sun by day, at night street lamps and headlights that light
 * the ground round them.
 */

/** Floats per shape: position 3, size 3, turn 1, colour 4, material 1. */
const STRIDE = 12
export const PLAIN = 0
/** A house's walls, with windows: some lit, more of them at night. */
export const WINDOWS = 1
/** Lit by itself, day and night. */
export const GLOW = 2
/** A lamp: dull by day, alight at night. */
export const LAMP = 3
/** A pool of light on the ground, round, brightest in its middle: only at night. */
export const POOL = 4
/** A headlight's cone along the ground, ahead of the box's back end: only at night. */
export const BEAM = 5
/** The sea, its light moving. */
export const SEA = 6
/** A pool of light by day as well. */
export const FLARE = 7

export const BOX = 0
export const CYLINDER = 1
export const BALL = 2
export const ROOF = 3
const SHAPES = 4

export class Boxes {
  parts: Float32Array[]
  counts: number[]
  /** Added to the height of everything put in: for drawing what stands on a deck at its height. */
  lift = 0

  constructor(capacity = 1024) {
    this.parts = Array.from({ length: SHAPES }, (_, k) => new Float32Array((k ? Math.max(64, capacity >> 2) : capacity) * STRIDE))
    this.counts = Array.from({ length: SHAPES }, () => 0)
  }

  get count() {
    return this.counts.reduce((a, b) => a + b, 0)
  }

  clear() {
    this.counts.fill(0)
  }

  /** A box whose bottom stands at [y], [sx] long along its turn [rot], [sz] wide and [sy] high. */
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(BOX, x, y, z, sx, sy, sz, rot, color, alpha, material)
  }

  /** An upright round post or disc, [sx] by [sz] across (an ellipse when they differ). */
  cylinder(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(CYLINDER, x, y, z, sx, sy, sz, rot, color, alpha, material)
  }

  /** A ball, or a squashed one: a treetop, a head. */
  ball(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(BALL, x, y, z, sx, sy, sz, rot, color, alpha, material)
  }

  /** A pitched roof, its ridge along its turn, [sy] high at the ridge. */
  roof(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(ROOF, x, y, z, sx, sy, sz, rot, color, alpha, material)
  }

  private put(shape: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha: number, material: number) {
    let data = this.parts[shape]!
    const n = this.counts[shape]!
    if ((n + 1) * STRIDE > data.length) {
      const grown = new Float32Array(data.length * 2)
      grown.set(data)
      this.parts[shape] = data = grown
    }
    const o = n * STRIDE
    data[o] = x
    data[o + 1] = y + sy / 2 + this.lift
    data[o + 2] = z
    data[o + 3] = sx
    data[o + 4] = sy
    data[o + 5] = sz
    data[o + 6] = rot
    data[o + 7] = color[0]
    data[o + 8] = color[1]
    data[o + 9] = color[2]
    data[o + 10] = alpha
    data[o + 11] = material
    this.counts[shape] = n + 1
  }
}

/** Triangles with a colour at each corner: the land, the shadows. */
export type Mesh = { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array }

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

/** The light of the hour: where the sun is (a unit vector towards it), its colour, the sky's light everywhere, and how dark it is, 0 by day to 1 at night. */
export type Light = { sun: readonly [number, number, number]; sunColor: Rgb; ambient: Rgb; night: number; clear: Rgb }

const LIGHTING = `
uniform vec3 sun;
uniform vec3 sunColor;
uniform vec3 ambient;
uniform float night;
vec3 light(vec3 n, float height) {
  float sky = 0.82 + 0.18 * n.y;
  vec3 l = ambient * sky + sunColor * max(dot(n, sun), 0.0);
  // Darker at a wall's foot.
  if (abs(n.y) < 0.5) l *= 0.8 + 0.2 * clamp(height / 3.0, 0.0, 1.0);
  return l;
}`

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
  vec3 n = normal / max(size, vec3(0.001));
  vNormal = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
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
uniform float time;
uniform float cut;
uniform vec3 focus;
uniform vec3 eye;
out vec4 outColor;
${LIGHTING}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 base = vColor.rgb;
  float m = vMaterial;
  if (cut > 0.5 && vWorld.y > 1.6) {
    // Cut away what stands between the camera and the one it follows: near the line between the
    // two and above it, a hole that widens towards the camera.
    vec2 toEye = eye.xz - focus.xz;
    vec2 rel = vWorld.xz - focus.xz;
    float t = dot(rel, toEye) / max(dot(toEye, toEye), 0.001);
    if (t > -0.08 && t < 1.0) {
      float side = length(rel - toEye * max(t, 0.0));
      float line = focus.y + (eye.y - focus.y) * max(t, 0.0);
      if (side < 3.5 + t * 6.0 && vWorld.y > line - 2.5 - t * 5.0) discard;
    }
  }
  if (m > 3.5 && m < 5.5 || m > 6.5) {
    // Light on the ground: only its top, fading out from its middle (a pool) or ahead (a beam).
    if (vNormal.y < 0.5) discard;
    float a;
    if (m < 4.5 || m > 6.5) {
      float d = length(vLocal.xz / (vSize.xz * 0.5));
      a = pow(max(0.0, 1.0 - d), 1.6);
    } else {
      float u = vLocal.x / vSize.x + 0.5;
      float v = abs(vLocal.z) / (vSize.z * 0.5);
      float w = 0.18 + 0.82 * u;
      a = (1.0 - smoothstep(w * 0.55, w, v)) * pow(1.0 - u, 1.2) * smoothstep(0.0, 0.06, u);
    }
    outColor = vec4(base * a * vColor.a * (m > 6.5 ? 1.0 : night), 1.0);
    return;
  }
  if (m > 1.5 && m < 2.5) { outColor = vColor; return; }
  vec3 n = normalize(vNormal);
  vec3 lit = light(n, vWorld.y);
  if (m > 2.5 && m < 3.5) {
    outColor = vec4(mix(base * lit * 0.55, base * 1.15, night), vColor.a);
    return;
  }
  if (m > 5.5) {
    // The sea: light moving on it, brighter crests.
    float wave = sin(vWorld.x * 0.21 + time * 1.3) * sin(vWorld.z * 0.17 - time * 0.9) + 0.5 * sin((vWorld.x + vWorld.z) * 0.5 + time * 2.1);
    vec3 sea = base * (0.94 + 0.06 * wave) + vec3(0.1, 0.12, 0.12) * smoothstep(1.05, 1.4, wave) * (1.0 - night * 0.8);
    outColor = vec4(sea * lit, vColor.a);
    return;
  }
  if (m > 0.5 && abs(n.y) < 0.5) {
    // Windows: rows by the floor, columns along the face, some lit, more at night.
    float along = abs(vNormal.x) > abs(vNormal.z) ? vLocal.z : vLocal.x;
    float height = vLocal.y + vSize.y * 0.5;
    vec2 cell = vec2(floor(along / 2.4), floor(height / 3.2));
    vec2 inCell = vec2(fract(along / 2.4), fract(height / 3.2));
    bool pane = inCell.x > 0.22 && inCell.x < 0.78 && inCell.y > 0.3 && inCell.y < 0.78 && height > 1.6 && height < vSize.y - 1.0;
    if (pane) {
      bool on = hash(cell + floor(vWorld.xz * 0.3)) > 0.78 - 0.3 * night;
      if (on) { outColor = vec4(mix(vec3(1.0, 0.86, 0.45) * lit * 0.9, vec3(1.0, 0.82, 0.48), night), vColor.a); return; }
      base = vec3(0.16, 0.22, 0.3);
    }
  }
  outColor = vec4(base * lit, vColor.a);
}`

const MESH_VERTEX = `#version 300 es
in vec3 position;
in vec3 normal;
in vec4 color;
uniform mat4 view;
out vec3 vNormal;
out vec4 vColor;
out float vHeight;
void main() {
  vNormal = normal;
  vColor = color;
  vHeight = position.y;
  gl_Position = view * vec4(position, 1.0);
}`

const MESH_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vNormal;
in vec4 vColor;
in float vHeight;
uniform float shadow;
out vec4 outColor;
${LIGHTING}
void main() {
  if (shadow > 0.5) { outColor = vec4(0.0, 0.02, 0.08, vColor.a * (1.0 - night * 0.85)); return; }
  vec3 n = normalize(vNormal);
  vec3 l = ambient * (0.82 + 0.18 * n.y) + sunColor * max(dot(n, sun), 0.0);
  outColor = vec4(vColor.rgb * l, 1.0);
}`

/** The corners, normals and indices of each shape, centred on 0, a unit across and high. */
function shapes(): { vertices: Float32Array; indices: Uint16Array }[] {
  const out: { vertices: Float32Array; indices: Uint16Array }[] = []
  // A box: four corners a face, for flat faces.
  {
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
    out.push({ vertices: new Float32Array(vertices), indices: new Uint16Array(indices) })
  }
  // A cylinder: a smooth side, flat top and bottom.
  {
    const sides = 14
    const vertices: number[] = []
    const indices: number[] = []
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      vertices.push(c / 2, -0.5, s / 2, c, 0, s, c / 2, 0.5, s / 2, c, 0, s)
    }
    for (let k = 0; k < sides; k++) {
      const o = k * 2
      indices.push(o, o + 1, o + 3, o, o + 3, o + 2)
    }
    for (const [y, ny] of [[0.5, 1], [-0.5, -1]] as const) {
      const centre = vertices.length / 6
      vertices.push(0, y, 0, 0, ny, 0)
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2
        vertices.push(Math.cos(a) / 2, y, Math.sin(a) / 2, 0, ny, 0)
      }
      for (let k = 0; k < sides; k++) {
        if (ny > 0) indices.push(centre, centre + k + 2, centre + k + 1)
        else indices.push(centre, centre + k + 1, centre + k + 2)
      }
    }
    out.push({ vertices: new Float32Array(vertices), indices: new Uint16Array(indices) })
  }
  // A ball, a few rings of corners, faceted a little.
  {
    const rings = 6
    const around = 10
    const vertices: number[] = []
    const indices: number[] = []
    for (let r = 0; r <= rings; r++) {
      const p = (r / rings) * Math.PI
      for (let k = 0; k <= around; k++) {
        const a = (k / around) * Math.PI * 2
        const x = Math.sin(p) * Math.cos(a)
        const y = Math.cos(p)
        const z = Math.sin(p) * Math.sin(a)
        vertices.push(x / 2, y / 2, z / 2, x, y, z)
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let k = 0; k < around; k++) {
        const a = r * (around + 1) + k
        const b = a + around + 1
        indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    out.push({ vertices: new Float32Array(vertices), indices: new Uint16Array(indices) })
  }
  // A pitched roof: the ridge along x, the slopes down to z = ±½, gable ends at x = ±½.
  {
    const vertices: number[] = []
    const indices: number[] = []
    const slope = Math.SQRT1_2
    const quad = (corners: number[][], n: number[]) => {
      const o = vertices.length / 6
      for (const c of corners) vertices.push(...c, ...n)
      indices.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
    quad([[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0], [-0.5, 0.5, 0]], [0, slope, slope])
    quad([[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, 0], [0.5, 0.5, 0]], [0, slope, -slope])
    for (const x of [0.5, -0.5]) {
      const o = vertices.length / 6
      const z = x > 0 ? 1 : -1
      vertices.push(x, -0.5, -0.5 * z, x * 2, 0, 0, x, -0.5, 0.5 * z, x * 2, 0, 0, x, 0.5, 0, x * 2, 0, 0)
      indices.push(o, o + 2, o + 1)
    }
    out.push({ vertices: new Float32Array(vertices), indices: new Uint16Array(indices) })
  }
  return out
}

type Shape = { buffer: WebGLBuffer; index: WebGLBuffer; count: number }
type Batch = { vaos: WebGLVertexArrayObject[]; buffers: WebGLBuffer[]; sizes: number[]; counts: number[] }
type MeshBuffers = { vao: WebGLVertexArrayObject; count: number }
type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }

/** What is drawn in a frame, beside what never moves. */
export type Frame = { solid: Boxes; see: Boxes; glow: Boxes }

export class Renderer {
  private gl: WebGL2RenderingContext
  private boxes: Program
  private mesh: Program
  private shapes: Shape[]
  private fixed: Batch
  private fixedGlow: Batch
  private fixedSee: Batch
  private moving: Batch
  private land?: MeshBuffers
  private shadows?: MeshBuffers

  /** Throws when the browser has no WebGL 2. */
  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, stencil: true })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    this.boxes = link(gl, VERTEX, FRAGMENT, ['view', 'sun', 'sunColor', 'ambient', 'night', 'time', 'cut', 'focus', 'eye'])
    this.mesh = link(gl, MESH_VERTEX, MESH_FRAGMENT, ['view', 'sun', 'sunColor', 'ambient', 'night', 'shadow'])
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
    this.fixedGlow = this.batch()
    this.fixedSee = this.batch()
    this.moving = this.batch()
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
  }

  private batch(): Batch {
    const gl = this.gl
    const at = (name: string) => gl.getAttribLocation(this.boxes.program, name)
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
      for (const [name, floats] of [['position', 3], ['size', 3], ['rot', 1], ['color', 4], ['material', 1]] as const) {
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

  private upload(batch: Batch, boxes: Boxes) {
    const gl = this.gl
    boxes.parts.forEach((data, k) => {
      const count = boxes.counts[k]!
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

  private meshBuffers(mesh: Mesh): MeshBuffers {
    const gl = this.gl
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    const at = (name: string) => gl.getAttribLocation(this.mesh.program, name)
    for (const [name, data, size] of [['position', mesh.positions, 3], ['normal', mesh.normals, 3], ['color', mesh.colors, 4]] as const) {
      const buffer = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      gl.enableVertexAttribArray(at(name))
      gl.vertexAttribPointer(at(name), size, gl.FLOAT, false, 0, 0)
    }
    const index = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    return { vao, count: mesh.indices.length }
  }

  /** What never moves: the land, the shadows of what stands on it, the city, its lamps' light, and the sea over all. */
  setFixed(land: Mesh, shadows: Mesh, solid: Boxes, glow: Boxes, see: Boxes) {
    this.land = this.meshBuffers(land)
    this.shadows = this.meshBuffers(shadows)
    this.upload(this.fixed, solid)
    this.upload(this.fixedGlow, glow)
    this.upload(this.fixedSee, see)
  }

  /**
   * One frame in the light of [light], at [time] seconds. What stands still between the camera at
   * [eye] and the one it follows at [focus] is cut away, so they are never hidden.
   */
  draw(matrix: Float32Array, frame: Frame, light: Light, time: number, focus?: readonly [number, number, number], eye?: readonly [number, number, number]) {
    const gl = this.gl
    const canvas = gl.canvas as HTMLCanvasElement
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(light.clear[0], light.clear[1], light.clear[2], 1)
    gl.clearStencil(0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT)
    const setLight = (program: Program) => {
      gl.useProgram(program.program)
      gl.uniformMatrix4fv(program.uniforms.view!, false, matrix)
      gl.uniform3f(program.uniforms.sun!, ...light.sun)
      gl.uniform3f(program.uniforms.sunColor!, ...light.sunColor)
      gl.uniform3f(program.uniforms.ambient!, ...light.ambient)
      gl.uniform1f(program.uniforms.night!, light.night)
    }
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    // The land.
    setLight(this.mesh)
    gl.uniform1f(this.mesh.uniforms.shadow!, 0)
    if (this.land) {
      gl.bindVertexArray(this.land.vao)
      gl.drawElements(gl.TRIANGLES, this.land.count, gl.UNSIGNED_INT, 0)
    }
    // Everything standing, still and moving.
    setLight(this.boxes)
    gl.uniform1f(this.boxes.uniforms.time!, time)
    gl.uniform1f(this.boxes.uniforms.cut!, focus && eye ? 1 : 0)
    if (focus && eye) {
      gl.uniform3f(this.boxes.uniforms.focus!, ...focus)
      gl.uniform3f(this.boxes.uniforms.eye!, ...eye)
    }
    this.drawBatch(this.fixed)
    gl.uniform1f(this.boxes.uniforms.cut!, 0)
    this.upload(this.moving, frame.solid)
    this.drawBatch(this.moving)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    // Shadows, each spot darkened once however many fall on it.
    if (this.shadows && light.night < 0.95) {
      setLight(this.mesh)
      gl.uniform1f(this.mesh.uniforms.shadow!, 1)
      gl.enable(gl.STENCIL_TEST)
      gl.stencilFunc(gl.EQUAL, 0, 0xff)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR)
      gl.disable(gl.CULL_FACE)
      gl.bindVertexArray(this.shadows.vao)
      gl.drawElements(gl.TRIANGLES, this.shadows.count, gl.UNSIGNED_INT, 0)
      gl.enable(gl.CULL_FACE)
      gl.disable(gl.STENCIL_TEST)
    }
    // The sea and whatever else is see-through.
    setLight(this.boxes)
    gl.uniform1f(this.boxes.uniforms.time!, time)
    this.drawBatch(this.fixedSee)
    if (frame.see.count) {
      this.upload(this.moving, frame.see)
      this.drawBatch(this.moving)
    }
    // Light thrown on the ground, added on.
    gl.blendFunc(gl.ONE, gl.ONE)
    if (light.night > 0.02) this.drawBatch(this.fixedGlow)
    if (frame.glow.count) {
      this.upload(this.moving, frame.glow)
      this.drawBatch(this.moving)
    }
    gl.depthMask(true)
    gl.disable(gl.BLEND)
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

/** A camera at [eye] looking at [at], [ahead] (on the ground) up on the screen: projection times view, column-major. */
export function camera(eye: readonly [number, number, number], at: readonly [number, number, number], aspect: number, fov = 0.8, ahead: readonly [number, number] = [0, -1]): Float32Array {
  const f = 1 / Math.tan(fov / 2)
  const near = 1
  const far = 700
  const projection = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
  // The view: forward from the eye to the target, up as near to [ahead] as it can be.
  let zx = eye[0] - at[0]
  let zy = eye[1] - at[1]
  let zz = eye[2] - at[2]
  let length = Math.hypot(zx, zy, zz)
  zx /= length; zy /= length; zz /= length
  const up = [ahead[0], 0, ahead[1]]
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
