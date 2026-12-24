/**
 * A small WebGL 2 renderer of low-poly shapes, for the 3D games that fly and walk (Comet Wing,
 * Ember Vale). Besides a ground mesh, everything is one of a few unit shapes (box, post, ball, cone,
 * pyramid, wedge; smooth sphere, capsule, cone and tube; a clump of grass blades), each placed by
 * its middle, sized, turned about all three axes (yaw, then pitch, then roll), coloured, given a
 * material, lit and fading into the fog with distance. What never moves is uploaded once; what
 * moves is sent each frame. See-through things are drawn last, blended.
 *
 * A look may ask for soft light: light from the sky above and the ground below, a shine, a rim of
 * light round edges, materials drawn into the surface (grass, stone, wood, flagstones, brick,
 * roof tiles), shadows of the sun, and lamps.
 */

/** Floats per shape: position 3, turn 3, size 3, colour 4, glow 1, material 1. */
const STRIDE = 15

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
/** A smooth sphere. */
export const SPHERE = 6
/** A pill, upright: its round ends keep round however long it is (its radius the smaller of width and depth). */
export const CAPSULE = 7
/** A clump of grass blades, seen through between them, swaying; for soft light only. */
export const BLADES = 8
/** A smooth cone, its point up. */
export const ROUND_CONE = 9
/** A smooth upright cylinder. */
export const TUBE = 10
const SHAPES = 11

/** What a surface is made of, drawn into it under soft light. */
export const MAT = { plain: 0, leaf: 1, stone: 2, wood: 3, flags: 4, grass: 5, brick: 6, ground: 7, cloth: 8, roof: 9, skin: 10, metal: 11, water: 12, bark: 13 } as const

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
  /** The material of what is added without one. */
  mat = 0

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
   * +z down), then [roll] (positive lowers +x). [glow] 1 is lit by itself, not by the sun; [mat]
   * is one of [MAT].
   */
  add(shape: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: Rgb, yaw = 0, pitch = 0, roll = 0, alpha = 1, glow = 0, mat = this.mat) {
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
    data[o + 14] = mat
    this.counts[shape] = n + 1
  }
}

/** The light and the air: a unit vector towards the sun, its colour, the light from everywhere, and the fog's colour (the sky's too) between [fogNear] and [fogFar]. */
export type Look = {
  sun: readonly [number, number, number]
  sunColor: Rgb
  ambient: Rgb
  fog: Rgb
  fogNear: number
  fogFar: number
  sky?: Rgb
  /** Clouds drifting across the sky, 0 (none) to 1 (overcast). */
  clouds?: number
  /** Seconds, to drift the clouds and sway the grass by. */
  time?: number
  /** Soft light: what comes from the sky above and bounces from the ground below, instead of [ambient] alone. */
  soft?: { sky: Rgb; ground: Rgb }
  /** The sun casts shadows over a square [radius] round [x], [y], [z]. */
  shadows?: { x: number; y: number; z: number; radius: number }
  /** Up to eight lamps: where, how far they reach, and their colour. */
  lamps?: { x: number; y: number; z: number; reach: number; color: Rgb }[]
}

/** How a shape's corner is placed: the same for drawing and for the sun's shadows. */
const PLACE = `
in vec3 corner;
in vec3 normal;
in vec2 uv;
in vec3 position;
in vec3 turn;
in vec3 size;
in vec4 color;
in float glow;
in float mat;
uniform mat4 view;
uniform int shape;
uniform float time;
mat3 turning(vec3 t) {
  float cy = cos(t.x), sy = sin(t.x), cp = cos(t.y), sp = sin(t.y), cr = cos(t.z), sr = sin(t.z);
  mat3 yaw = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  mat3 pitch = mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp);
  mat3 roll = mat3(cr, -sr, 0.0, sr, cr, 0.0, 0.0, 0.0, 1.0);
  return yaw * pitch * roll;
}
vec3 placed(out vec3 n) {
  mat3 r = turning(turn);
  vec3 local = corner * size;
  n = normal / max(size, vec3(0.0001));
  if (shape == ${CAPSULE}) {
    float radius = 0.5 * min(size.x, size.z);
    float stretch = max(size.y * 0.5 - radius, 0.0);
    local = vec3(corner.x * size.x, sign(corner.y) * stretch + corner.y * 2.0 * radius, corner.z * size.z);
    n = vec3(normal.x / size.x, normal.y / (2.0 * radius), normal.z / size.z);
  }
  vec3 world = position + r * local;
  if (shape == ${BLADES}) {
    float sway = uv.y * uv.y;
    world.x += sin(time * 1.7 + world.x * 0.35 + world.z * 0.21) * 0.22 * sway * size.y;
    world.z += cos(time * 1.3 + world.z * 0.31 - world.x * 0.17) * 0.14 * sway * size.y;
    n = vec3(0.0, 1.0, 0.0);
  }
  n = normalize(r * n);
  return world;
}`

const VERTEX = `#version 300 es
${PLACE}
out vec3 vNormal;
out vec4 vColor;
out float vGlow;
out vec3 vWorld;
out vec3 vLocal;
out vec2 vUv;
flat out int vMat;
flat out float vSeed;
void main() {
  vec3 n;
  vSeed = fract(position.x * 0.731 + position.z * 0.377);
  vec3 world = placed(n);
  vWorld = world;
  vNormal = n;
  vColor = color;
  vGlow = glow;
  vLocal = corner;
  vUv = uv;
  vMat = int(mat + 0.5);
  if (shape == ${BLADES}) vMat = ${MAT.grass};
  gl_Position = view * vec4(world, 1.0);
}`

/** The ground: one mesh of triangles, each corner with its own normal and colour. */
const GROUND_VERTEX = `#version 300 es
in vec3 corner;
in vec3 normal;
in vec3 tint;
uniform mat4 view;
uniform lowp int groundMat;
out vec3 vNormal;
out vec4 vColor;
out float vGlow;
out vec3 vWorld;
out vec3 vLocal;
out vec2 vUv;
flat out int vMat;
flat out float vSeed;
void main() {
  vSeed = 0.0;
  vWorld = corner;
  vNormal = normal;
  vColor = vec4(tint, 1.0);
  vGlow = 0.0;
  vLocal = corner;
  vUv = vec2(0.0);
  vMat = groundMat;
  gl_Position = view * vec4(corner, 1.0);
}`

const SHADOW_VERTEX = `#version 300 es
${PLACE}
void main() {
  vec3 n;
  gl_Position = view * vec4(placed(n), 1.0);
}`
const SHADOW_GROUND_VERTEX = `#version 300 es
in vec3 corner;
uniform mat4 view;
void main() {
  gl_Position = view * vec4(corner, 1.0);
}`
const SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
void main() {}`

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vNormal;
in vec4 vColor;
in float vGlow;
in vec3 vWorld;
in vec3 vLocal;
in vec2 vUv;
flat in int vMat;
flat in float vSeed;
uniform vec3 sun;
uniform vec3 sunColor;
uniform vec3 ambient;
uniform vec3 fog;
uniform vec2 fogRange;
uniform vec3 eye;
uniform int soft;
uniform vec3 skyLight;
uniform vec3 groundLight;
uniform int shadows;
uniform mat4 lightView;
uniform sampler2DShadow shadowMap;
uniform vec4 lamps[8];
uniform vec3 lampColors[8];
uniform int lampCount;
uniform float time;
out vec4 outColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03 + 3.1) * 0.3 + noise(p * 4.1 + 7.7) * 0.2; }

/** The surface drawn into the colour: grain, joints, blades. */
vec3 surface(vec3 c, vec3 n) {
  vec3 w = vWorld;
  // Which plane the surface lies most along, for patterns on walls and floors alike.
  vec2 wall = abs(n.x) > abs(n.z) ? vec2(w.z, w.y) : vec2(w.x, w.y);
  vec2 face = abs(n.y) > 0.7 ? w.xz : wall;
  if (vMat == ${MAT.leaf}) return c * (0.78 + 0.4 * fbm(face * 2.2 + w.y));
  if (vMat == ${MAT.stone}) {
    float k = fbm(face * 1.1);
    float crack = 1.0 - smoothstep(0.0, 0.03, abs(noise(face * 2.3) - 0.5));
    return c * (0.78 + 0.38 * k) * (1.0 - crack * 0.35);
  }
  if (vMat == ${MAT.wood} || vMat == ${MAT.bark}) {
    float along = vMat == ${MAT.bark} ? atan(vLocal.x, vLocal.z) * 3.0 : (vLocal.x + vLocal.z) * 1.5;
    float grain = sin(along * 9.0 + noise(vec2(along * 2.0, vLocal.y * 3.0)) * 5.0 + vLocal.y * (vMat == ${MAT.bark} ? 1.0 : 0.0));
    return c * (0.84 + 0.12 * grain + 0.1 * noise(face * 6.0));
  }
  if (vMat == ${MAT.flags}) {
    vec2 at = w.xz / 1.35;
    at.x += floor(at.y) * 0.5;
    vec2 cell = floor(at);
    vec2 inside = fract(at);
    float joint = smoothstep(0.0, 0.06, min(min(inside.x, 1.0 - inside.x), min(inside.y, 1.0 - inside.y)));
    return c * (0.8 + 0.3 * hash(cell)) * (0.6 + 0.4 * joint) * (0.9 + 0.15 * noise(w.xz * 5.0));
  }
  if (vMat == ${MAT.brick}) {
    vec2 at = vec2((abs(n.x) > abs(n.z) ? w.z : w.x) / 0.9, w.y / 0.42);
    at.x += floor(at.y) * 0.5;
    vec2 inside = fract(at);
    float joint = smoothstep(0.0, 0.07, min(min(inside.x, 1.0 - inside.x), min(inside.y, 1.0 - inside.y)));
    if (abs(n.y) > 0.7) joint = 1.0;
    return c * (0.82 + 0.25 * hash(floor(at))) * (0.55 + 0.45 * joint) * (0.9 + 0.15 * noise(face * 4.0));
  }
  if (vMat == ${MAT.roof}) {
    float row = fract(w.y * 2.4);
    float tile = fract((w.x + w.z) * 1.6 + floor(w.y * 2.4) * 0.5);
    return c * (0.75 + 0.3 * smoothstep(0.0, 0.25, row)) * (0.9 + 0.1 * smoothstep(0.0, 0.1, tile)) * (0.9 + 0.15 * noise(w.xz * 3.0));
  }
  if (vMat == ${MAT.ground}) {
    float big = fbm(w.xz * 0.12);
    float mid = fbm(w.xz * 0.9);
    float fine = noise(w.xz * 3.1) * 0.5 + noise(w.xz * 9.0) * 0.5;
    // Strokes of short grass where it is green, pebbles where it is not.
    float green = smoothstep(0.02, 0.12, c.g - max(c.r, c.b));
    float strokes = noise(vec2(w.x * 22.0 + noise(w.xz * 2.0) * 4.0, w.z * 5.0)) * noise(vec2(w.z * 21.0, w.x * 6.0 + 1.7));
    float pebbles = smoothstep(0.72, 0.8, noise(w.xz * 6.5));
    vec3 g = c * (0.78 + 0.34 * big) * (0.86 + 0.22 * mid) * (0.9 + 0.18 * fine);
    g *= mix(1.0 - pebbles * 0.25, 0.82 + 0.4 * strokes, green);
    g = mix(g, g * vec3(1.08, 1.04, 0.8), green * smoothstep(0.55, 0.8, mid) * 0.6);
    // Cliffs: layers of rock, worn.
    float rocky = 1.0 - smoothstep(0.62, 0.82, n.y);
    vec3 rock = vec3(0.56, 0.5, 0.44) * (0.75 + 0.3 * fbm(vec2(w.x + w.z, w.y * 3.0) * 0.8)) * (0.85 + 0.15 * sin(w.y * 5.0 + noise(w.xz) * 3.0));
    return mix(g, rock, rocky);
  }
  if (vMat == ${MAT.cloth}) return c * (0.92 + 0.08 * noise(face * 14.0));
  if (vMat == ${MAT.grass}) return c * mix(0.55, 1.15, vUv.y) * (0.9 + 0.2 * hash(floor(vec2(vUv.x * 7.0, w.x))));
  return c;
}

float sunShadow(vec3 n) {
  if (shadows == 0) return 1.0;
  vec4 at = lightView * vec4(vWorld + n * 0.05, 1.0);
  vec3 p = at.xyz / at.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = 0.0012 + 0.002 * (1.0 - max(dot(n, sun), 0.0));
  float sum = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(shadowMap, vec3(p.xy + vec2(x, y) * texel * 1.3, p.z - bias));
  float lit = sum / 9.0;
  // Fading out towards the edge of the square, so it ends unseen.
  float edge = smoothstep(0.42, 0.5, max(abs(p.x - 0.5), abs(p.y - 0.5)));
  return mix(lit, 1.0, edge);
}

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 color = vColor.rgb;
  float alpha = vColor.a;
  if (vMat == ${MAT.grass}) {
    // Blades: thin, tapering, leaning, of different heights; between them, nothing.
    float count = 13.0;
    float k = floor(vUv.x * count);
    float h = 0.55 + 0.45 * hash(vec2(k, vSeed));
    float v = vUv.y / h;
    float lean = (hash(vec2(k, vSeed + 3.0)) - 0.5) * 0.6 * v * v;
    float across = fract(vUv.x * count) - 0.5 - lean;
    if (v > 1.0 || abs(across) > (1.0 - v) * 0.3 + 0.015) discard;
    n = normalize(vec3(across * 0.6, 1.0, 0.3));
  }
  if (vMat == ${MAT.water}) {
    // Ripples: the surface's tilt wanders.
    vec2 q = vWorld.xz * 0.7;
    n = normalize(n + vec3(noise(q + vec2(time * 0.6, 0.0)) - 0.5, 0.0, noise(q.yx * 1.3 - vec2(0.0, time * 0.5)) - 0.5) * 0.35);
  }
  vec3 c;
  if (soft == 1) {
    color = surface(color, n);
    vec3 toEye = normalize(eye - vWorld);
    float s = sunShadow(n);
    float facing = dot(n, sun);
    float diffuse = vMat == ${MAT.grass} || vMat == ${MAT.leaf} ? clamp(facing * 0.6 + 0.4, 0.0, 1.0) : max(facing, 0.0);
    vec3 hemi = mix(groundLight, skyLight, n.y * 0.5 + 0.5);
    vec3 light = hemi + sunColor * diffuse * s;
    float shine = vMat == ${MAT.metal} ? 0.6 : vMat == ${MAT.water} ? 0.9 : vMat == ${MAT.skin} ? 0.12 : vMat == ${MAT.stone} || vMat == ${MAT.flags} ? 0.1 : vMat == ${MAT.grass} || vMat == ${MAT.ground} || vMat == ${MAT.cloth} ? 0.03 : 0.08;
    float power = vMat == ${MAT.water} ? 90.0 : vMat == ${MAT.metal} ? 40.0 : 18.0;
    vec3 spec = sunColor * pow(max(dot(n, normalize(sun + toEye)), 0.0), power) * shine * s;
    float rim = pow(1.0 - max(dot(n, toEye), 0.0), 3.0) * 0.18;
    for (int k = 0; k < 8; k++) {
      if (k >= lampCount) break;
      vec3 to = lamps[k].xyz - vWorld;
      float d = length(to);
      float fall = clamp(1.0 - d / lamps[k].w, 0.0, 1.0);
      fall *= fall;
      light += lampColors[k] * fall * (max(dot(n, to / max(d, 0.001)), 0.0) * 1.3 + 0.25);
    }
    c = color * light + spec + skyLight * rim * (0.5 + 0.5 * s);
    c = mix(c, vColor.rgb * (1.0 + vGlow * 0.2), vGlow);
    if (vMat == ${MAT.water}) alpha = mix(alpha, 1.0, pow(1.0 - max(dot(n, toEye), 0.0), 4.0) * 0.6);
  } else {
    vec3 lit = ambient * (0.85 + 0.15 * n.y) + sunColor * max(dot(n, sun), 0.0);
    c = mix(color * lit, color, vGlow);
  }
  float d = distance(vWorld, eye);
  float f = clamp((d - fogRange.x) / (fogRange.y - fogRange.x), 0.0, 1.0);
  outColor = vec4(mix(c, fog, f * (1.0 - 0.5 * vGlow)), alpha);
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
uniform vec2 clouds;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec4 far = unview * vec4(vAt, 1.0, 1.0);
  vec4 near = unview * vec4(vAt, -1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - near.xyz / near.w);
  float up = clamp(dir.y * 2.2, 0.0, 1.0);
  vec3 c = mix(fog, sky, up);
  float s = max(dot(dir, sun), 0.0);
  c += sunColor * 0.6 * pow(s, 400.0) + sunColor * 0.12 * pow(s, 12.0);
  if (clouds.x > 0.0 && dir.y > 0.0) {
    // A layer of clouds overhead, seen flatter towards the horizon.
    vec2 at = dir.xz / (dir.y + 0.12) * 1.6 + vec2(clouds.y * 0.02, clouds.y * 0.007);
    float n = noise(at) * 0.55 + noise(at * 2.1) * 0.3 + noise(at * 4.3) * 0.15;
    float cover = smoothstep(1.0 - clouds.x, 1.0 - clouds.x + 0.25, n) * smoothstep(0.0, 0.25, dir.y);
    vec3 cloud = mix(vec3(1.0), fog, 0.25) * (0.85 + 0.15 * noise(at * 3.0 + 7.0)) + sunColor * 0.08 * pow(s, 6.0);
    c = mix(c, cloud, cover * 0.9);
  }
  outColor = vec4(c, 1.0);
}`

type Vertices = { vertices: Float32Array; indices: Uint16Array }

/** Floats a corner of a unit shape: place 3, normal 3, a place on its surface 2. */
const CORNER = 8

/** The unit shapes. */
function shapes(): Vertices[] {
  const out: Vertices[] = []
  // Flat: each face with its own corners, so it is shaded flat.
  const build = (faces: number[][][]) => {
    const vertices: number[] = []
    const indices: number[] = []
    for (const face of faces) {
      const [a, b, c] = face as [number[], number[], number[]]
      const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!]
      const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!]
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1
      const base = vertices.length / CORNER
      for (const p of face) vertices.push(p[0]!, p[1]!, p[2]!, n[0]! / l, n[1]! / l, n[2]! / l, 0, 0)
      for (let k = 1; k < face.length - 1; k++) indices.push(base, base + k, base + k + 1)
    }
    out.push({ vertices: new Float32Array(vertices), indices: new Uint16Array(indices) })
  }
  // Smooth: corners shared, each with its own normal.
  const smooth = (vertices: number[], indices: number[]) => out.push({ vertices: new Float32Array(vertices), indices: new Uint16Array(indices) })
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
  // Sphere, smooth.
  {
    const v: number[] = []
    const ix: number[] = []
    const lat = 10
    const lon = 16
    for (let i = 0; i <= lat; i++) {
      for (let j = 0; j <= lon; j++) {
        const a = (i / lat) * Math.PI
        const b = (j / lon) * Math.PI * 2
        const n = [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)]
        v.push(n[0]! * h, n[1]! * h, n[2]! * h, n[0]!, n[1]!, n[2]!, j / lon, 1 - i / lat)
      }
    }
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
      const a = i * (lon + 1) + j
      const b = a + lon + 1
      ix.push(a, b, a + 1, a + 1, b, b + 1)
    }
    smooth(v, ix)
  }
  // Capsule: two half spheres, their middles drawn apart by the shader; the band between them stretches.
  {
    const v: number[] = []
    const ix: number[] = []
    const lat = 6
    const lon = 14
    const rows: number[] = []
    for (let i = 0; i <= lat * 2 + 1; i++) {
      const top = i <= lat
      const a = top ? (i / lat) * (Math.PI / 2) : Math.PI / 2 + ((i - lat - 1) / lat) * (Math.PI / 2)
      rows.push(v.length / CORNER)
      for (let j = 0; j <= lon; j++) {
        const b = (j / lon) * Math.PI * 2
        const n = [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)]
        const y = top ? Math.max(1e-4, n[1]! * h) : Math.min(-1e-4, n[1]! * h)
        v.push(n[0]! * h, y, n[2]! * h, n[0]!, n[1]!, n[2]!, j / lon, 1 - i / (lat * 2 + 1))
      }
    }
    for (let i = 0; i < lat * 2 + 1; i++) for (let j = 0; j < lon; j++) {
      const a = rows[i]! + j
      const b = rows[i + 1]! + j
      ix.push(a, b, a + 1, a + 1, b, b + 1)
    }
    smooth(v, ix)
  }
  // Blades: three upright cards crossed, each seen from both sides.
  {
    const v: number[] = []
    const ix: number[] = []
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI
      const dx = Math.cos(a) * h
      const dz = Math.sin(a) * h
      for (const side of [1, -1]) {
        const base = v.length / CORNER
        const nx = -Math.sin(a) * side
        const nz = Math.cos(a) * side
        v.push(-dx, -h, -dz, nx, 0, nz, 0, 0, dx, -h, dz, nx, 0, nz, 1, 0, dx, h, dz, nx, 0, nz, 1, 1, -dx, h, -dz, nx, 0, nz, 0, 1)
        if (side > 0) ix.push(base, base + 1, base + 2, base, base + 2, base + 3)
        else ix.push(base, base + 2, base + 1, base, base + 3, base + 2)
      }
    }
    smooth(v, ix)
  }
  // Cone, smooth.
  {
    const v: number[] = []
    const ix: number[] = []
    const sides = 16
    for (let k = 0; k <= sides; k++) {
      const [x, z] = ring(k, sides) as [number, number]
      const l = Math.hypot(2 * x, 0.5, 2 * z)
      v.push(x, -h, z, (2 * x) / l, 0.5 / l, (2 * z) / l, k / sides, 0)
      v.push(0, h, 0, (2 * x) / l, 0.5 / l, (2 * z) / l, k / sides, 1)
    }
    for (let k = 0; k < sides; k++) ix.push(k * 2, k * 2 + 2, k * 2 + 1)
    const centre = v.length / CORNER
    v.push(0, -h, 0, 0, -1, 0, 0, 0)
    for (let k = 0; k <= sides; k++) {
      const [x, z] = ring(k, sides) as [number, number]
      v.push(x, -h, z, 0, -1, 0, 0, 0)
    }
    for (let k = 0; k < sides; k++) ix.push(centre, centre + k + 2, centre + k + 1)
    smooth(v, ix)
  }
  // Tube, smooth sides, flat ends.
  {
    const v: number[] = []
    const ix: number[] = []
    const sides = 16
    for (let k = 0; k <= sides; k++) {
      const [x, z] = ring(k, sides) as [number, number]
      v.push(x, -h, z, x * 2, 0, z * 2, k / sides, 0, x, h, z, x * 2, 0, z * 2, k / sides, 1)
    }
    for (let k = 0; k < sides; k++) ix.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3)
    for (const y of [h, -h]) {
      const centre = v.length / CORNER
      v.push(0, y, 0, 0, Math.sign(y), 0, 0, 0)
      for (let k = 0; k <= sides; k++) {
        const [x, z] = ring(k, sides) as [number, number]
        v.push(x, y, z, 0, Math.sign(y), 0, 0, 0)
      }
      for (let k = 0; k < sides; k++) {
        if (y > 0) ix.push(centre, centre + k + 1, centre + k + 2)
        else ix.push(centre, centre + k + 2, centre + k + 1)
      }
    }
    smooth(v, ix)
  }
  return out
}

type Shape = { buffer: WebGLBuffer; index: WebGLBuffer; count: number }
type Batch = { vaos: WebGLVertexArrayObject[]; shadowVaos: WebGLVertexArrayObject[]; buffers: WebGLBuffer[]; sizes: number[]; counts: number[] }
type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }

/** What is drawn in a frame beside what never moves: the solid, and the see-through. */
export type Frame = { solid: Scene; see: Scene }

const LIGHT_UNIFORMS = ['groundMat', 'view', 'sun', 'sunColor', 'ambient', 'fog', 'fogRange', 'eye', 'soft', 'skyLight', 'groundLight', 'shadows', 'lightView', 'shadowMap', 'lamps', 'lampColors', 'lampCount', 'shape', 'time']
const SHADOW_SIZE = 2048

export class Renderer {
  private gl: WebGL2RenderingContext
  private program: Program
  private sky: Program
  private skyVao: WebGLVertexArrayObject
  private shapes: Shape[]
  private fixed: Batch
  private moving: Batch
  private groundProgram: Program
  private groundVao: WebGLVertexArrayObject
  private groundShadowVao: WebGLVertexArrayObject
  private groundBuffer: WebGLBuffer
  private groundCount = 0
  private shadowProgram: Program
  private shadowGroundProgram: Program
  private shadowMap: WebGLTexture
  private shadowFrame: WebGLFramebuffer
  private lightMatrix = new Float32Array(16)

  /** Throws when the browser has no WebGL 2. */
  constructor(canvas: HTMLCanvasElement, options: { antialias?: boolean } = {}) {
    const gl = canvas.getContext('webgl2', { antialias: options.antialias ?? false, alpha: false })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    this.program = link(gl, VERTEX, FRAGMENT, LIGHT_UNIFORMS)
    this.sky = link(gl, SKY_VERTEX, SKY_FRAGMENT, ['unview', 'sky', 'fog', 'sun', 'sunColor', 'clouds'])
    this.groundProgram = link(gl, GROUND_VERTEX, FRAGMENT, LIGHT_UNIFORMS)
    this.shadowProgram = link(gl, SHADOW_VERTEX, SHADOW_FRAGMENT, ['view', 'shape', 'time'])
    this.shadowGroundProgram = link(gl, SHADOW_GROUND_VERTEX, SHADOW_FRAGMENT, ['view'])
    this.skyVao = gl.createVertexArray()!
    gl.bindVertexArray(this.skyVao)
    const quad = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const corner = gl.getAttribLocation(this.sky.program, 'corner')
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
    this.groundBuffer = gl.createBuffer()!
    this.groundVao = gl.createVertexArray()!
    gl.bindVertexArray(this.groundVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundBuffer)
    let offset = 0
    for (const name of ['corner', 'normal', 'tint']) {
      const location = gl.getAttribLocation(this.groundProgram.program, name)
      if (location >= 0) {
        gl.enableVertexAttribArray(location)
        gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 36, offset)
      }
      offset += 12
    }
    this.groundShadowVao = gl.createVertexArray()!
    gl.bindVertexArray(this.groundShadowVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundBuffer)
    const shadowCorner = gl.getAttribLocation(this.shadowGroundProgram.program, 'corner')
    gl.enableVertexAttribArray(shadowCorner)
    gl.vertexAttribPointer(shadowCorner, 3, gl.FLOAT, false, 36, 0)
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
    // The sun's view of depth, for shadows.
    this.shadowMap = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
    this.shadowFrame = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowMap, 0)
    gl.drawBuffers([gl.NONE])
    gl.readBuffer(gl.NONE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
  }

  private batch(): Batch {
    const gl = this.gl
    const vaos: WebGLVertexArrayObject[] = []
    const shadowVaos: WebGLVertexArrayObject[] = []
    const buffers: WebGLBuffer[] = this.shapes.map(() => gl.createBuffer()!)
    const make = (program: WebGLProgram, k: number) => {
      const shape = this.shapes[k]!
      const at = (name: string) => gl.getAttribLocation(program, name)
      const vao = gl.createVertexArray()!
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, shape.buffer)
      for (const [name, floats, offset] of [['corner', 3, 0], ['normal', 3, 3], ['uv', 2, 6]] as const) {
        const location = at(name)
        if (location < 0) continue
        gl.enableVertexAttribArray(location)
        gl.vertexAttribPointer(location, floats, gl.FLOAT, false, CORNER * 4, offset * 4)
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shape.index)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[k]!)
      let offset = 0
      for (const [name, floats] of [['position', 3], ['turn', 3], ['size', 3], ['color', 4], ['glow', 1], ['mat', 1]] as const) {
        const location = at(name)
        if (location >= 0) {
          gl.enableVertexAttribArray(location)
          gl.vertexAttribPointer(location, floats, gl.FLOAT, false, STRIDE * 4, offset * 4)
          gl.vertexAttribDivisor(location, 1)
        }
        offset += floats
      }
      gl.bindVertexArray(null)
      return vao
    }
    for (let k = 0; k < this.shapes.length; k++) {
      vaos.push(make(this.program.program, k))
      shadowVaos.push(make(this.shadowProgram.program, k))
    }
    return { vaos, shadowVaos, buffers, sizes: this.shapes.map(() => 0), counts: this.shapes.map(() => 0) }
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

  private drawBatch(batch: Batch, program: Program, shadow = false) {
    const gl = this.gl
    ;(shadow ? batch.shadowVaos : batch.vaos).forEach((vao, k) => {
      if (!batch.counts[k]) return
      // Blades are see-through between them and cast no shadow; they are seen from both sides.
      if (shadow && k === BLADES) return
      gl.uniform1i(program.uniforms.shape!, k)
      gl.bindVertexArray(vao)
      gl.drawElementsInstanced(gl.TRIANGLES, this.shapes[k]!.count, gl.UNSIGNED_SHORT, 0, batch.counts[k]!)
    })
  }

  /** What never moves (until the next call). */
  setFixed(scene: Scene) {
    this.upload(this.fixed, scene)
  }

  /** The ground's triangles (until the next call): nine floats a corner, its place, normal and colour. */
  setGround(mesh: Float32Array) {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW)
    this.groundCount = mesh.length / 9
  }

  private lighting(p: Program, matrix: Float32Array, eye: readonly [number, number, number], look: Look) {
    const gl = this.gl
    gl.useProgram(p.program)
    gl.uniformMatrix4fv(p.uniforms.view!, false, matrix)
    gl.uniform3f(p.uniforms.sun!, ...look.sun)
    gl.uniform3f(p.uniforms.sunColor!, ...look.sunColor)
    gl.uniform3f(p.uniforms.ambient!, ...look.ambient)
    gl.uniform3f(p.uniforms.fog!, ...look.fog)
    gl.uniform2f(p.uniforms.fogRange!, look.fogNear, look.fogFar)
    gl.uniform3f(p.uniforms.eye!, ...eye)
    gl.uniform1i(p.uniforms.soft!, look.soft ? 1 : 0)
    gl.uniform1f(p.uniforms.time!, look.time ?? 0)
    if (look.soft) {
      gl.uniform3f(p.uniforms.skyLight!, ...look.soft.sky)
      gl.uniform3f(p.uniforms.groundLight!, ...look.soft.ground)
    }
    gl.uniform1i(p.uniforms.shadows!, look.shadows ? 1 : 0)
    gl.uniformMatrix4fv(p.uniforms.lightView!, false, this.lightMatrix)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap)
    gl.uniform1i(p.uniforms.shadowMap!, 0)
    const lamps = (look.lamps ?? []).slice(0, 8)
    gl.uniform1i(p.uniforms.lampCount!, lamps.length)
    if (lamps.length) {
      gl.uniform4fv(p.uniforms.lamps!, lamps.flatMap(lamp => [lamp.x, lamp.y, lamp.z, lamp.reach]))
      gl.uniform3fv(p.uniforms.lampColors!, lamps.flatMap(lamp => [...lamp.color]))
    }
  }

  /** The sun's view: looking along the sunlight at a square round the place asked for, steadied to whole texels. */
  private sunView(look: Look) {
    const { x, y, z, radius } = look.shadows!
    const s = look.sun
    const texel = (radius * 2) / SHADOW_SIZE
    // A frame: the sun's direction, and two across it.
    const f = [-s[0], -s[1], -s[2]]
    let r = [f[2]!, 0, -f[0]!]
    const rl = Math.hypot(r[0]!, r[2]!) || 1
    r = [r[0]! / rl, 0, r[2]! / rl]
    const u = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!]
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
    const at = [x, y, z]
    const cx = Math.round(dot(at, r) / texel) * texel
    const cy = Math.round(dot(at, u) / texel) * texel
    const cz = dot(at, f)
    const depth = 160
    const m = this.lightMatrix
    m.set([
      r[0]! / radius, u[0]! / radius, f[0]! / depth, 0,
      r[1]! / radius, u[1]! / radius, f[1]! / depth, 0,
      r[2]! / radius, u[2]! / radius, f[2]! / depth, 0,
      -cx / radius, -cy / radius, -cz / depth, 1,
    ])
  }

  /** One frame seen through [matrix] (projection times view) from [eye]. */
  draw(matrix: Float32Array, eye: readonly [number, number, number], frame: Frame, look: Look) {
    const gl = this.gl
    const canvas = gl.canvas as HTMLCanvasElement
    this.upload(this.moving, frame.solid)
    // The sun's shadows first: depth as the sun sees it.
    if (look.shadows) {
      this.sunView(look)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame)
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.disable(gl.BLEND)
      gl.depthMask(true)
      gl.disable(gl.CULL_FACE)
      if (this.groundCount) {
        gl.useProgram(this.shadowGroundProgram.program)
        gl.uniformMatrix4fv(this.shadowGroundProgram.uniforms.view!, false, this.lightMatrix)
        gl.bindVertexArray(this.groundShadowVao)
        gl.drawArrays(gl.TRIANGLES, 0, this.groundCount)
      }
      gl.useProgram(this.shadowProgram.program)
      gl.uniformMatrix4fv(this.shadowProgram.uniforms.view!, false, this.lightMatrix)
      gl.uniform1f(this.shadowProgram.uniforms.time!, look.time ?? 0)
      this.drawBatch(this.fixed, this.shadowProgram, true)
      this.drawBatch(this.moving, this.shadowProgram, true)
      gl.enable(gl.CULL_FACE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(look.fog[0], look.fog[1], look.fog[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    // The sky, at the far end of the depth.
    const unview = invert(matrix)
    if (unview) {
      gl.useProgram(this.sky.program)
      gl.uniformMatrix4fv(this.sky.uniforms.unview!, false, unview)
      gl.uniform3f(this.sky.uniforms.sky!, ...(look.sky ?? look.fog))
      gl.uniform3f(this.sky.uniforms.fog!, ...look.fog)
      gl.uniform3f(this.sky.uniforms.sun!, ...look.sun)
      gl.uniform3f(this.sky.uniforms.sunColor!, ...look.sunColor)
      gl.uniform2f(this.sky.uniforms.clouds!, look.clouds ?? 0, look.time ?? 0)
      gl.depthMask(false)
      gl.bindVertexArray(this.skyVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.depthMask(true)
    }
    if (this.groundCount) {
      this.lighting(this.groundProgram, matrix, eye, look)
      gl.uniform1i(this.groundProgram.uniforms.groundMat!, look.soft ? MAT.ground : 0)
      gl.bindVertexArray(this.groundVao)
      gl.drawArrays(gl.TRIANGLES, 0, this.groundCount)
    }
    this.lighting(this.program, matrix, eye, look)
    this.drawBatch(this.fixed, this.program)
    this.drawBatch(this.moving, this.program)
    if (frame.see.count) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(false)
      this.upload(this.moving, frame.see)
      this.drawBatch(this.moving, this.program)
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
