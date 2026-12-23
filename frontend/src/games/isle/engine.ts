/**
 * Last Isle's own WebGL 2 renderer, grown out of Getaway City's: shapes drawn many at a time (boxes,
 * round posts, smooth balls, cones, pitched roofs), each placed, sized, turned about the upright and
 * also tipped forward and sideways, so arms swing and branches lean. The land is one mesh with fine
 * grain painted on it; a sky with the sun behind everything, fog towards the horizon, soft round
 * shadows under what stands.
 */

/** Floats per shape: position 3, size 3, turn 1, tip 1, lean 1, colour 4, material 1. */
const STRIDE = 14
export const PLAIN = 0
/** A house's walls, with windows. */
export const WINDOWS = 1
/** Lit by itself. */
export const GLOW = 2
/** The sea, its light moving. */
export const SEA = 6
/** A pool of light on the ground. */
export const FLARE = 7
/** The wall of haze: bands of light rolling up it. */
export const HAZE = 8
/** Leaves: dappled light and dark by where they are. */
export const LEAF = 9
/** A soft round shadow on the ground. */
export const SHADOW = 10

export const BOX = 0
export const CYLINDER = 1
export const BALL = 2
export const ROOF = 3
export const CONE = 4
const SHAPES = 5

export type Rgb = readonly [number, number, number]

export class Boxes {
  parts: Float32Array[]
  counts: number[]

  constructor(capacity = 1024) {
    this.parts = Array.from({ length: SHAPES }, () => new Float32Array(Math.max(64, capacity) * STRIDE))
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
    this.put(BOX, x, y + sy / 2, z, sx, sy, sz, rot, 0, 0, color, alpha, material)
  }
  cylinder(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(CYLINDER, x, y + sy / 2, z, sx, sy, sz, rot, 0, 0, color, alpha, material)
  }
  ball(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(BALL, x, y + sy / 2, z, sx, sy, sz, rot, 0, 0, color, alpha, material)
  }
  roof(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(ROOF, x, y + sy / 2, z, sx, sy, sz, rot, 0, 0, color, alpha, material)
  }
  cone(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(CONE, x, y + sy / 2, z, sx, sy, sz, rot, 0, 0, color, alpha, material)
  }

  /** A shape by its middle, turned [rot] about the upright after being tipped [tip] (its foot toward its front, its top back) and leant [lean] about its forward axis. */
  part(shape: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, tip: number, lean: number, color: Rgb, alpha = 1, material = PLAIN) {
    this.put(shape, x, y, z, sx, sy, sz, rot, tip, lean, color, alpha, material)
  }

  /**
   * A limb: a round post [length] long and [thick] across hanging from [x, y, z], swung [swing]
   * forward and [out] to the side, for a body turned [rot]. Returns where its far end is.
   */
  limb(x: number, y: number, z: number, length: number, thick: number, rot: number, swing: number, out: number, color: Rgb, shape = CYLINDER): [number, number, number] {
    // Hanging straight down, tipped by [swing] about the side axis and by [out] about the forward one.
    const fx = Math.sin(swing) * Math.cos(out)
    const fy = -Math.cos(swing) * Math.cos(out)
    const fz = -Math.sin(out)
    const c = Math.cos(rot)
    const s = Math.sin(rot)
    const wx = fx * c - fz * s
    const wz = fx * s + fz * c
    this.put(shape, x + (wx * length) / 2, y + (fy * length) / 2, z + (wz * length) / 2, thick, length, thick, rot, swing, out, color, 1, PLAIN)
    return [x + wx * length, y + fy * length, z + wz * length]
  }

  private put(shape: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, tip: number, lean: number, color: Rgb, alpha: number, material: number) {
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
    data[o + 3] = sx
    data[o + 4] = sy
    data[o + 5] = sz
    data[o + 6] = rot
    data[o + 7] = tip
    data[o + 8] = lean
    data[o + 9] = color[0]
    data[o + 10] = color[1]
    data[o + 11] = color[2]
    data[o + 12] = alpha
    data[o + 13] = material
    this.counts[shape] = n + 1
  }
}

export type Mesh = { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array }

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

/** The light: the sun (a unit vector towards it) and its colour, the sky's light, the sky's colours, how far the fog starts and is whole. */
export type Light = { sun: readonly [number, number, number]; sunColor: Rgb; ambient: Rgb; zenith: Rgb; horizon: Rgb; fogNear: number; fogFar: number }

const COMMON = `
uniform vec3 sun;
uniform vec3 sunColor;
uniform vec3 ambient;
uniform vec3 horizon;
uniform vec3 camera;
uniform float fogNear;
uniform float fogFar;
vec3 light(vec3 n) {
  float sky = 0.72 + 0.28 * n.y;
  float d = dot(n, sun);
  // Wrapped a little, so the shaded side is not flat.
  float lit = max(d, 0.0) * 0.9 + max(d + 0.35, 0.0) * 0.12;
  return ambient * sky + sunColor * lit;
}
vec3 fog(vec3 color, vec3 world) {
  float d = length(world - camera);
  float f = smoothstep(fogNear, fogFar, d);
  return mix(color, horizon, f * 0.92);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}`

const VERTEX = `#version 300 es
in vec3 corner;
in vec3 normal;
in vec3 position;
in vec3 size;
in float rot;
in float tip;
in float lean;
in vec4 color;
in float material;
uniform mat4 view;
out vec3 vNormal;
out vec4 vColor;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vSize;
out float vMaterial;
vec3 turn(vec3 p) {
  // Lean (about the forward axis), then tip (about the side axis), then turn about the upright.
  float cl = cos(lean), sl = sin(lean);
  p = vec3(p.x, p.y * cl - p.z * sl, p.y * sl + p.z * cl);
  float ct = cos(tip), st = sin(tip);
  p = vec3(p.x * ct - p.y * st, p.x * st + p.y * ct, p.z);
  float c = cos(rot), s = sin(rot);
  return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
}
void main() {
  vec3 local = corner * size;
  vec3 world = turn(local) + position;
  vNormal = turn(normal / max(size, vec3(0.001)));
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
out vec4 outColor;
${COMMON}
void main() {
  vec3 base = vColor.rgb;
  float m = vMaterial;
  if (cut > 0.5 && m < 0.5 && vWorld.y > focus.y + 1.2) {
    // Roofs and walls between the camera and the one it follows are cut away.
    vec2 toEye = camera.xz - focus.xz;
    vec2 rel = vWorld.xz - focus.xz;
    float t = dot(rel, toEye) / max(dot(toEye, toEye), 0.001);
    if (t > 0.05 && t < 0.95) {
      float side = length(rel - toEye * t);
      float line = focus.y + (camera.y - focus.y) * t;
      if (side < 1.2 + t * 2.0 && vWorld.y > line - 1.5) discard;
    }
  }
  if (m > 9.5) {
    if (vNormal.y < 0.5) discard;
    float d = length(vLocal.xz / (vSize.xz * 0.5));
    outColor = vec4(0.02, 0.04, 0.08, pow(max(0.0, 1.0 - d), 1.3) * vColor.a);
    return;
  }
  if (m > 6.5 && m < 7.5) {
    if (vNormal.y < 0.5) discard;
    float d = length(vLocal.xz / (vSize.xz * 0.5));
    outColor = vec4(base * pow(max(0.0, 1.0 - d), 1.6) * vColor.a, 1.0);
    return;
  }
  if (m > 7.5 && m < 8.5) {
    // The haze: bright bands climbing, a darker body, thinner high up.
    float h = vWorld.y;
    float band = 0.5 + 0.5 * sin(h * 0.45 - time * 2.2 + sin(vWorld.x * 0.05 + vWorld.z * 0.05) * 3.0);
    float streak = noise(vec2((vWorld.x + vWorld.z) * 0.12, h * 0.08 - time * 0.6));
    vec3 c = mix(base * 0.7, vec3(0.95, 0.7, 1.0), band * 0.35 + streak * 0.3);
    outColor = vec4(c, vColor.a * (0.7 + 0.3 * band) * (1.0 - smoothstep(30.0, 80.0, h) * 0.6));
    return;
  }
  if (m > 1.5 && m < 2.5) { outColor = vec4(fog(base, vWorld), vColor.a); return; }
  vec3 n = normalize(vNormal);
  vec3 lit = light(n);
  if (m > 8.5) {
    // Leaves: light and dark patches, and brighter edges toward the sun.
    float dapple = noise(vWorld.xz * 1.3 + vWorld.y * 0.9) * 0.35 + noise(vWorld.xz * 4.1 - vWorld.y * 2.0) * 0.2;
    base *= 0.78 + dapple;
    base += vec3(0.05, 0.08, 0.0) * max(dot(n, sun), 0.0);
  }
  if (m > 5.5 && m < 6.5) {
    float wave = sin(vWorld.x * 0.21 + time * 1.3) * sin(vWorld.z * 0.17 - time * 0.9) + 0.5 * sin((vWorld.x + vWorld.z) * 0.5 + time * 2.1);
    float sparkle = pow(max(0.0, dot(reflect(normalize(vWorld - camera), vec3(0.0, 1.0, 0.0)), sun)), 40.0);
    vec3 sea = base * (0.92 + 0.08 * wave) + vec3(0.12, 0.14, 0.14) * smoothstep(1.05, 1.4, wave) + vec3(1.0, 0.95, 0.8) * sparkle * 0.6;
    outColor = vec4(fog(sea * lit, vWorld), vColor.a);
    return;
  }
  if (m > 0.5 && m < 1.5 && abs(n.y) < 0.5) {
    float along = abs(vNormal.x) > abs(vNormal.z) ? vLocal.z : vLocal.x;
    float height = vLocal.y + vSize.y * 0.5;
    vec2 inCell = vec2(fract(along / 2.2 + 0.5), fract(height / 3.0));
    bool pane = inCell.x > 0.3 && inCell.x < 0.7 && inCell.y > 0.35 && inCell.y < 0.75 && height > 0.8 && abs(along) < vSize.x * 0.5 - 0.6;
    if (pane) base = vec3(0.2, 0.3, 0.4) + vec3(0.3) * pow(max(0.0, n.x * sun.x + n.z * sun.z), 2.0);
  }
  // A little grain, so big faces are not one flat colour.
  base *= 0.96 + 0.08 * noise(vWorld.xz * 0.8 + vWorld.y);
  outColor = vec4(fog(base * lit, vWorld), vColor.a);
}`

const MESH_VERTEX = `#version 300 es
in vec3 position;
in vec3 normal;
in vec4 color;
uniform mat4 view;
out vec3 vNormal;
out vec4 vColor;
out vec3 vWorld;
void main() {
  vNormal = normal;
  vColor = color;
  vWorld = position;
  gl_Position = view * vec4(position, 1.0);
}`

const MESH_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vNormal;
in vec4 vColor;
in vec3 vWorld;
out vec4 outColor;
${COMMON}
void main() {
  vec3 n = normalize(vNormal);
  vec3 base = vColor.rgb;
  // Grain on the ground: patches, tufts, and fine speckle near.
  float patches = noise(vWorld.xz * 0.06) * 0.5 + noise(vWorld.xz * 0.23) * 0.3;
  float fine = noise(vWorld.xz * 2.7) * 0.6 + noise(vWorld.xz * 7.3) * 0.4;
  float near = 1.0 - smoothstep(10.0, 60.0, length(vWorld - camera));
  base *= 0.86 + patches * 0.22 + (fine - 0.5) * 0.14 * near;
  // Rock shows stripes on steep slopes.
  float steep = 1.0 - n.y;
  base = mix(base, base * (0.85 + 0.25 * noise(vec2(vWorld.y * 1.8, (vWorld.x + vWorld.z) * 0.15))), smoothstep(0.25, 0.5, steep));
  outColor = vec4(fog(base * light(n), vWorld), 1.0);
}`

const SKY_VERTEX = `#version 300 es
in vec2 corner;
out vec2 vScreen;
void main() {
  vScreen = corner;
  gl_Position = vec4(corner, 0.9999, 1.0);
}`

const SKY_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vScreen;
uniform vec3 forward;
uniform vec3 right;
uniform vec3 up;
uniform vec2 spread;
uniform vec3 sun;
uniform vec3 zenith;
uniform vec3 horizon;
uniform float time;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec3 dir = normalize(forward + right * vScreen.x * spread.x + up * vScreen.y * spread.y);
  float h = max(dir.y, 0.0);
  vec3 sky = mix(horizon, zenith, pow(h, 0.55));
  float s = max(dot(dir, sun), 0.0);
  sky += vec3(1.0, 0.92, 0.7) * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.25);
  if (dir.y > 0.01) {
    // Clouds drifting, on a high flat layer.
    vec2 p = dir.xz / dir.y * 1.4 + vec2(time * 0.012, time * 0.004);
    float c = noise(p) * 0.55 + noise(p * 2.3) * 0.3 + noise(p * 5.1) * 0.15;
    float cloud = smoothstep(0.55, 0.8, c) * smoothstep(0.02, 0.2, dir.y);
    sky = mix(sky, vec3(1.0) * (0.92 + 0.08 * s), cloud * 0.85);
  }
  outColor = vec4(sky, 1.0);
}`

/** The corners and normals (six floats a corner) and indices of each shape, centred on 0, a unit across and high. */
function shapes(): { vertices: Float32Array; indices: Uint16Array }[] {
  const out: { vertices: Float32Array; indices: Uint16Array }[] = []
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
  // A cylinder (and a cone, its top drawn in to a point).
  for (const top of [1, 0]) {
    const sides = 16
    const vertices: number[] = []
    const indices: number[] = []
    const slope = top ? 0 : 0.5
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      const l = Math.hypot(1, slope)
      vertices.push(c / 2, -0.5, s / 2, c / l, slope / l, s / l, (c / 2) * top, 0.5, (s / 2) * top, c / l, slope / l, s / l)
    }
    for (let k = 0; k < sides; k++) {
      const o = k * 2
      indices.push(o, o + 1, o + 3, o, o + 3, o + 2)
    }
    for (const [y, ny] of (top ? [[0.5, 1], [-0.5, -1]] : [[-0.5, -1]]) as [number, number][]) {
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
  {
    const rings = 10
    const around = 16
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
  // The order the shapes are numbered in: box, cylinder, ball, roof, cone.
  return [out[0]!, out[1]!, out[3]!, out[4]!, out[2]!]
}

type Shape = { buffer: WebGLBuffer; index: WebGLBuffer; count: number }
type Batch = { vaos: WebGLVertexArrayObject[]; buffers: WebGLBuffer[]; sizes: number[]; counts: number[] }
type MeshBuffers = { vao: WebGLVertexArrayObject; count: number }
type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }

export type Frame = { solid: Boxes; see: Boxes; glow: Boxes }
/** Where the camera is and which way it looks, for the sky and the fog. */
export type Eye = { at: readonly [number, number, number]; forward: readonly number[]; right: readonly number[]; up: readonly number[]; spread: readonly [number, number] }

export class Renderer {
  private gl: WebGL2RenderingContext
  private boxes: Program
  private mesh: Program
  private sky: Program
  private skyVao: WebGLVertexArrayObject
  private shapes: Shape[]
  private fixed: Batch
  private fixedSee: Batch
  private moving: Batch
  private land?: MeshBuffers

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    const lit = ['view', 'sun', 'sunColor', 'ambient', 'horizon', 'camera', 'fogNear', 'fogFar']
    this.boxes = link(gl, VERTEX, FRAGMENT, [...lit, 'time', 'cut', 'focus'])
    this.mesh = link(gl, MESH_VERTEX, MESH_FRAGMENT, lit)
    this.sky = link(gl, SKY_VERTEX, SKY_FRAGMENT, ['forward', 'right', 'up', 'spread', 'sun', 'zenith', 'horizon', 'time'])
    this.skyVao = gl.createVertexArray()!
    gl.bindVertexArray(this.skyVao)
    const quad = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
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
      for (const [name, floats] of [['position', 3], ['size', 3], ['rot', 1], ['tip', 1], ['lean', 1], ['color', 4], ['material', 1]] as const) {
        const location = at(name)
        if (location >= 0) {
          gl.enableVertexAttribArray(location)
          gl.vertexAttribPointer(location, floats, gl.FLOAT, false, STRIDE * 4, offset * 4)
          gl.vertexAttribDivisor(location, 1)
        }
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

  setFixed(land: Mesh, solid: Boxes, see: Boxes) {
    this.land = this.meshBuffers(land)
    this.upload(this.fixed, solid)
    this.upload(this.fixedSee, see)
  }

  /** One frame: the sky, the land, what stands, then what is see-through and what glows. What stands between [eye] and [focus] is cut away. */
  draw(matrix: Float32Array, frame: Frame, light: Light, time: number, eye: Eye, focus?: readonly [number, number, number]) {
    const gl = this.gl
    const canvas = gl.canvas as HTMLCanvasElement
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    // The sky, behind everything.
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(false)
    gl.useProgram(this.sky.program)
    const u = this.sky.uniforms
    gl.uniform3f(u.forward!, eye.forward[0]!, eye.forward[1]!, eye.forward[2]!)
    gl.uniform3f(u.right!, eye.right[0]!, eye.right[1]!, eye.right[2]!)
    gl.uniform3f(u.up!, eye.up[0]!, eye.up[1]!, eye.up[2]!)
    gl.uniform2f(u.spread!, eye.spread[0], eye.spread[1])
    gl.uniform3f(u.sun!, ...light.sun)
    gl.uniform3f(u.zenith!, ...light.zenith)
    gl.uniform3f(u.horizon!, ...light.horizon)
    gl.uniform1f(u.time!, time)
    gl.bindVertexArray(this.skyVao)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)

    const setLight = (program: Program) => {
      gl.useProgram(program.program)
      const v = program.uniforms
      gl.uniformMatrix4fv(v.view!, false, matrix)
      gl.uniform3f(v.sun!, ...light.sun)
      gl.uniform3f(v.sunColor!, ...light.sunColor)
      gl.uniform3f(v.ambient!, ...light.ambient)
      gl.uniform3f(v.horizon!, ...light.horizon)
      gl.uniform3f(v.camera!, eye.at[0], eye.at[1], eye.at[2])
      gl.uniform1f(v.fogNear!, light.fogNear)
      gl.uniform1f(v.fogFar!, light.fogFar)
    }
    gl.disable(gl.BLEND)
    setLight(this.mesh)
    if (this.land) {
      gl.bindVertexArray(this.land.vao)
      gl.drawElements(gl.TRIANGLES, this.land.count, gl.UNSIGNED_INT, 0)
    }
    setLight(this.boxes)
    gl.uniform1f(this.boxes.uniforms.time!, time)
    gl.uniform1f(this.boxes.uniforms.cut!, focus ? 1 : 0)
    if (focus) gl.uniform3f(this.boxes.uniforms.focus!, ...focus)
    this.drawBatch(this.fixed)
    gl.uniform1f(this.boxes.uniforms.cut!, 0)
    this.upload(this.moving, frame.solid)
    this.drawBatch(this.moving)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    this.drawBatch(this.fixedSee)
    if (frame.see.count) {
      this.upload(this.moving, frame.see)
      this.drawBatch(this.moving)
    }
    gl.blendFunc(gl.ONE, gl.ONE)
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
